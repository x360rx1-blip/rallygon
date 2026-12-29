#!/usr/bin/env node
// RALLYGON "HTML to EXE" converter.
//
// Turns this static web build (index.html + src/) into a single portable
// Windows executable (dist-exe/RALLYGON.exe):
//
//   node tools/html-to-exe.mjs [--target=portable|nsis|dir] [--stage-only]
//
// What it does:
//   1. Stages a self-contained copy of the game in build-app/.
//   2. Vendors Three.js + the three/addons files actually imported by the
//      game + cannon-es from node_modules, and rewrites the import map in
//      index.html from CDN URLs to those local files (fully offline exe).
//   3. Empties the optional remote HDRI/GLB URL lists in the staged copy so
//      startup never waits on the network (procedural fallbacks stay).
//   4. Packages everything with Electron (electron/main.cjs serves the
//      bundled files over http://127.0.0.1, which is why ES modules work
//      from double-click) via electron-builder.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : dflt;
};
const target = opt('target', 'portable');
const stageOnly = args.includes('--stage-only');
const stageDir = path.join(repoRoot, 'build-app');
const outDir = path.join(repoRoot, 'dist-exe');

const die = (msg) => {
  console.error(`\n[html-to-exe] ERROR: ${msg}\n`);
  process.exit(1);
};
const log = (msg) => console.log(`[html-to-exe] ${msg}`);

const threePkg = path.join(repoRoot, 'node_modules', 'three');
const cannonPkg = path.join(repoRoot, 'node_modules', 'cannon-es');
if (!fs.existsSync(path.join(threePkg, 'build', 'three.module.js'))) {
  die('node_modules/three not found. Run "npm install" first.');
}
if (!fs.existsSync(path.join(cannonPkg, 'dist', 'cannon-es.js'))) {
  die('node_modules/cannon-es not found. Run "npm install" first.');
}
if (!fs.existsSync(path.join(repoRoot, 'index.html'))) die('index.html not found at repo root.');

// ------------------------------------------------------------------ staging
log(`Staging offline build into ${path.relative(repoRoot, stageDir)}/ ...`);
fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(path.join(stageDir, 'vendor', 'addons'), { recursive: true });
fs.mkdirSync(path.join(stageDir, 'electron'), { recursive: true });

fs.copyFileSync(path.join(repoRoot, 'electron', 'main.cjs'), path.join(stageDir, 'electron', 'main.cjs'));
fs.cpSync(path.join(repoRoot, 'src'), path.join(stageDir, 'src'), { recursive: true });

// --- three/addons closure: every addon the game imports + transitive deps ---
const jsmRoot = path.join(threePkg, 'examples', 'jsm');
const seeds = new Set();
const importRe = /(?:from\s+|import\s+)['"]([^'"]+)['"]/g;
function scanImports(file, out) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(importRe)) out.push(m[1]);
}
for (const fileWalk of [path.join(repoRoot, 'src')]) {
  const stack = [fileWalk];
  while (stack.length) {
    const p = stack.pop();
    const st = fs.statSync(p);
    if (st.isDirectory()) for (const e of fs.readdirSync(p)) stack.push(path.join(p, e));
    else if (p.endsWith('.js')) {
      const specs = [];
      scanImports(p, specs);
      for (const s of specs) if (s.startsWith('three/addons/')) seeds.add(s.slice('three/addons/'.length));
    }
  }
}
const needed = new Set();
const queue = [...seeds];
while (queue.length) {
  let rel = queue.pop().split('?')[0];
  if (!rel.endsWith('.js')) rel += '.js';
  if (needed.has(rel)) continue;
  const abs = path.join(jsmRoot, rel);
  if (!fs.existsSync(abs)) die(`three/addon not found in node_modules: ${rel}`);
  needed.add(rel);
  const specs = [];
  scanImports(abs, specs);
  for (const s of specs) {
    if (s.startsWith('./') || s.startsWith('../')) {
      queue.push(path.normalize(path.join(path.dirname(rel), s)));
    }
  }
}
for (const rel of needed) {
  const dest = path.join(stageDir, 'vendor', 'addons', rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(jsmRoot, rel), dest);
}
log(`Vendored ${needed.size} three/addons modules.`);

// --- core libraries ---
const threeMin = path.join(threePkg, 'build', 'three.module.min.js');
fs.copyFileSync(fs.existsSync(threeMin) ? threeMin : path.join(threePkg, 'build', 'three.module.js'),
  path.join(stageDir, 'vendor', 'three.module.js'));
fs.copyFileSync(path.join(cannonPkg, 'dist', 'cannon-es.js'), path.join(stageDir, 'vendor', 'cannon-es.js'));

// --- index.html: CDN import map -> local vendor files ---
let html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const before = html;
html = html
  .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@[^"']*?\/build\/three\.module\.js/g, './vendor/three.module.js')
  .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@[^"']*?\/examples\/jsm\//g, './vendor/addons/')
  .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/cannon-es@[^"']*?\/dist\/cannon-es\.js/g, './vendor/cannon-es.js');
fs.writeFileSync(path.join(stageDir, 'index.html'), html);
log(html === before ? 'index.html import map: no CDN URLs matched (already local?).' : 'index.html import map rewritten to local vendor/.');

// --- AssetLoader: drop optional remote HDRI/GLB in the exe build (instant offline start) ---
const loaderPath = path.join(stageDir, 'src', 'core', 'AssetLoader.js');
let loader = fs.readFileSync(loaderPath, 'utf8');
loader = loader
  .replace(/const HDRI_URLS = \[[\s\S]*?\];/, 'const HDRI_URLS = []; // exe build: procedural env (offline)')
  .replace(/const GLB_URLS = \[[\s\S]*?\];/, 'const GLB_URLS = []; // exe build: no remote models (offline)');
fs.writeFileSync(loaderPath, loader);
log('AssetLoader staged in offline mode (no remote HDRI/GLB fetches).');

// --- staging package.json with electron-builder config ---
let electronVersion = '45.0.0';
try {
  electronVersion = JSON.parse(fs.readFileSync(path.join(repoRoot, 'node_modules', 'electron', 'package.json'), 'utf8')).version;
} catch { /* builder will resolve/download */ }
const stagePkg = {
  name: 'rallygon-desktop',
  version: '1.0.0',
  description: 'RALLYGON — 3D rally simulator (desktop HTML-to-EXE build)',
  author: 'RALLYGON',
  main: 'electron/main.cjs',
  build: {
    electronVersion,
    appId: 'com.rallygon.game',
    productName: 'RALLYGON',
    directories: { output: '../dist-exe' },
    files: ['index.html', 'src/**', 'vendor/**', 'electron/main.cjs', 'package.json'],
    win: { target, artifactName: 'RALLYGON.exe' },
    portable: { artifactName: 'RALLYGON.exe' },
    asar: true,
  },
};
fs.writeFileSync(path.join(stageDir, 'package.json'), JSON.stringify(stagePkg, null, 2));
log('Staging package.json written.');

if (stageOnly) {
  log(`Stage-only mode: staged app is ready in ${stageDir} (run without --stage-only to build the .exe).`);
  process.exit(0);
}

// ------------------------------------------------------------------- build
const builderCli = path.join(repoRoot, 'node_modules', 'electron-builder', 'cli.js');
if (!fs.existsSync(builderCli)) die('electron-builder is not installed. Run "npm install" first.');

log(`Building Windows ${target} executable (this downloads Electron on first run)...`);
const res = spawnSync(process.execPath, [builderCli, '--projectDir', stageDir, '--win', target, '--x64'], {
  cwd: repoRoot,
  stdio: 'inherit',
  env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' },
});
if (res.status !== 0) die(`electron-builder exited with code ${res.status}.`);

function findExe(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const f = findExe(p); if (f) return f; }
    else if (e.name.toLowerCase().endsWith('.exe')) return p;
  }
  return null;
}
const exe = findExe(outDir);
if (exe) {
  const mb = (fs.statSync(exe).size / 1024 / 1024).toFixed(1);
  log(`\nDone: ${path.relative(repoRoot, exe)} (${mb} MB) — double-click to play, no server needed.\n`);
} else {
  log(`Build finished. Artifacts are in ${path.relative(repoRoot, outDir)}/`);
}
