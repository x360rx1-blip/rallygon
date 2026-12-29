// RALLYGON asset pipeline: procedural PBR canvas textures (guaranteed offline fallback),
// optional real HDRI environment + optional parked GLB car fetched from CDN with timeouts.
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function canvasTexture(draw, size = 512, repeat = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function speckle(ctx, size, rand, colors, count, minR, maxR) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    const r = minR + rand() * (maxR - minR);
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function tireLines(ctx, size, alpha) {
  const grad = (x) => {
    const g = ctx.createLinearGradient(x - 34, 0, x + 34, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, `rgba(20,14,8,${alpha})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 34, 0, 68, size);
  };
  grad(size * 0.30);
  grad(size * 0.70);
}

export function makeGravelTexture() {
  const rand = rng(101);
  return canvasTexture((ctx, s) => {
    ctx.fillStyle = '#8a6f4d'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = ['#7a5f40', '#9a7f58', '#6f5638', '#a68d63', '#5f4a30'][Math.floor(rand() * 5)];
      ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 6, 1 + rand() * 4);
    }
    speckle(ctx, s, rand, ['#b09a72', '#4e3d27', '#c2ab80', '#6b543a'], 1400, 1, 3.4);
    tireLines(ctx, s, 0.16);
    // small stones
    speckle(ctx, s, rand, ['#9c9284', '#7d7568', '#b5ac9c'], 320, 1.5, 4);
  });
}

export function makeAsphaltTexture() {
  const rand = rng(202);
  return canvasTexture((ctx, s) => {
    ctx.fillStyle = '#33363b'; ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, rand, ['#3d4148', '#2c2f34', '#454a51', '#26282c'], 5200, 0.6, 2.2);
    for (let i = 0; i < 40; i++) { // cracks / patches
      ctx.strokeStyle = 'rgba(15,16,18,0.35)';
      ctx.lineWidth = 1 + rand() * 1.5;
      ctx.beginPath();
      let x = rand() * s, y = rand() * s;
      ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (rand() - 0.5) * 70; y += (rand() - 0.5) * 70; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    tireLines(ctx, s, 0.10);
    // worn white edge lines
    ctx.fillStyle = 'rgba(235,235,225,0.85)';
    ctx.fillRect(6, 0, 7, s);
    ctx.fillRect(s - 13, 0, 7, s);
    // centre dashes
    ctx.fillStyle = 'rgba(240,240,230,0.55)';
    ctx.fillRect(s / 2 - 4, 0, 8, s * 0.42);
    // wear speckle over paint
    speckle(ctx, s, rand, ['#33363b', '#3d4148'], 700, 1, 3);
  });
}

export function makeMudTexture() {
  const rand = rng(303);
  return canvasTexture((ctx, s) => {
    ctx.fillStyle = '#5d4830'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 220; i++) { // wet blotches
      ctx.fillStyle = ['#4e3b26', '#6b563a', '#54402a', '#46341f'][Math.floor(rand() * 4)];
      ctx.beginPath();
      ctx.ellipse(rand() * s, rand() * s, 12 + rand() * 55, 8 + rand() * 30, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    speckle(ctx, s, rand, ['#77603f', '#3c2c1a', '#86704c'], 2400, 0.8, 3);
    tireLines(ctx, s, 0.22);
    // ruts highlights
    speckle(ctx, s, rand, ['#2e2114'], 500, 2, 6);
  });
}

export function makeCheckerTexture() {
  return canvasTexture((ctx, s) => {
    const n = 8, cell = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#141414' : '#f2f2f2';
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }, 256, false);
}

export function makeBannerTexture(text, bg = '#c8101e', fg = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(0, 0, 1024, 18);
  ctx.font = 'italic 900 74px Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = fg;
  ctx.fillText(text, 512, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('asset timeout')), ms)),
  ]);
}

// Real bundled assets (assets/, from the three.js r160 examples — see ASSETS.md).
// Local files load instantly and work offline/in the exe; CDN copies remain
// as fallbacks for the web build if the bundle is ever incomplete.
const HDRI_URLS = [
  './assets/hdri/blouberg_sunrise_2_1k.hdr',
  './assets/hdri/venice_sunset_1k.hdr',
  'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/equirectangular/venice_sunset_1k.hdr',
  'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/equirectangular/kloppenheim_06_puresky_1k.hdr',
];

const GLB_URLS = [
  './assets/models/ferrari.glb',
  'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/models/gltf/ferrari.glb',
];

export async function loadAssets(onProgress) {
  const messages = [];
  const report = (f, key) => { if (onProgress) onProgress(Math.min(1, f), key); };
  const tick = () => new Promise((r) => requestAnimationFrame(r));

  report(0.05, 'loading.textures');
  await tick();
  const gravel = makeGravelTexture();
  const asphalt = makeAsphaltTexture();
  const mud = makeMudTexture();
  const textures = {
    gravel: { map: gravel, bump: gravel },
    asphalt: { map: asphalt, bump: asphalt },
    mud: { map: mud, bump: mud },
    checker: makeCheckerTexture(),
  };

  // Real grass PBR (diffuse + normal map) bundled in assets/textures/.
  // Applied to the terrain in TrackBuilder; procedural vertex colours remain
  // as the large-scale tint, this adds photographic detail up close.
  try {
    const tl = new THREE.TextureLoader();
    const [gMap, gNm] = await Promise.all([
      withTimeout(tl.loadAsync('./assets/textures/grasslight-big.jpg'), 8000),
      withTimeout(tl.loadAsync('./assets/textures/grasslight-big-nm.jpg'), 8000),
    ]);
    for (const t of [gMap, gNm]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(140, 140);
      t.anisotropy = 8;
    }
    gMap.colorSpace = THREE.SRGBColorSpace;
    textures.grass = { map: gMap, normalMap: gNm };
  } catch (e) {
    textures.grass = null;
  }
  report(0.35, 'loading.hdri');
  await tick();

  // --- Real HDRI from CDN, with graceful procedural fallback (handled by caller via envTexture=null) ---
  let envTexture = null;
  const rgbe = new RGBELoader();
  for (const url of HDRI_URLS) {
    try {
      const tex = await withTimeout(rgbe.loadAsync(url), 6000);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      envTexture = tex;
      messages.push('loading.hdriOk');
      break;
    } catch (e) {
      // try next source, then fall back
    }
  }
  if (!envTexture) messages.push('loading.hdriFallback');

  report(0.62, 'loading.world');
  await tick();

  // --- Optional decorative GLB parked car (spectator/showroom flavour), fully optional ---
  let parkedCar = null;
  for (const url of GLB_URLS) {
    try {
      const gltf = new GLTFLoader();
      const model = await withTimeout(gltf.loadAsync(url), 8000);
      parkedCar = model.scene;
      break;
    } catch (e) { /* try next source */ }
  }

  report(0.85, 'loading.car');
  await tick();
  report(1.0, 'loading.world');

  return { textures, envTexture, parkedCar, messages };
}
