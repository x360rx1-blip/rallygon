// RALLYGON — entry point. Renderer + post-processing, stage/car management,
// fixed-step physics loop, cameras, particles, co-driver, HUD data and game states.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { loadAssets } from './core/AssetLoader.js';
import { Input } from './core/Input.js';
import { UI } from './ui/UI.js';
import { getCar, getStageSafe } from './core/GameData.js';
import { TrackData } from './tracks/TrackData.js';
import { buildStage, disposeObject } from './tracks/TrackBuilder.js';
import { buildCar } from './cars/CarFactory.js';
import { createWorld, Vehicle } from './physics/VehiclePhysics.js';
import { SpraySystem, RainSystem, SnowSystem, SPRAY } from './effects/Particles.js';
import { SkidmarkSystem } from './effects/Skidmarks.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { Codriver } from './audio/Codriver.js';
import { tt, formatDelta, formatTime } from './i18n/translations.js';
import { STAGES } from './tracks/stageDefinitions.js';

const container = document.getElementById('scene-container');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5dd);
const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.1, 7000);
camera.position.set(0, 6, 14);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.32, 0.55, 0.82);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

const input = new Input();
if ('ontouchstart' in window) document.getElementById('touch-controls').classList.remove('hidden');
input.bindTouch();

const audio = new AudioEngine();

// first user gesture unlocks Web Audio (browser policy) and starts menu music in menus
function unlockAudio() {
  const first = !audioUnlocked;
  audioUnlocked = true;
  audio.init();
  if (first) {
    audio.setVolumes(ui.settings.volumes);
    audio.setMuted(muted);
    input.sensitivity = ui.settings.steeringSens ?? 1;
  }
  if (mode === 'menu' && ui.settings.musicOn !== false) audio.startMenuMusic();
}
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

// ---------------- mutable game state ----------------
let mode = 'loading';            // loading | menu | countdown | racing | paused | finished
let pausedFrom = 'racing';
let assets = null;
let trackCache = new Map();
let track = null, stageDef = null, carDef = null;
let stageBuilt = null;
let world = null, vehicle = null, carMesh = null;
let codriver = null;
let spray = null, rain = null, snowSys = null, skidmarks = null;

let cameraMode = 0;              // 0 chase, 1 hood, 2 cockpit
let snapCamera = true;
const chaseDir = new THREE.Vector3(0, 0, 1);
const lookSmooth = new THREE.Vector3(0, 1, -6);
const fovCurrent = { v: 64 };

let raceTime = 0;
let splits = [];
let nextSplitIdx = 0;
const SPLIT_FRACS = [0.25, 0.5, 0.75];
let lastSplit = null;            // {time, delta}
let finishData = null;

let countT = 0, countIdx = -1, goHideT = 0;
let flameT = 0;
let dirtiness = 0;
let snowAmount = 0;
let currentWeather = { rain: 0, snow: 0 };
let audioUnlocked = false;
let flippedTimer = 0;
let landShake = 0;
let lightsOn = false;
let muted = false;
let physicsAcc = 0;
const PHYS_H = 1 / 120;
let tNow = 0;

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const dirtColor = new THREE.Color(0x6b5636);

function getTrackData(stageId) {
  if (!trackCache.has(stageId)) {
    trackCache.set(stageId, new TrackData(getStageSafe(stageId)));
  }
  return trackCache.get(stageId);
}

function disposeVehicleAndWorld() {
  if (carMesh) {
    scene.remove(carMesh.group);
    disposeObject(carMesh.group);
    carMesh = null;
  }
  vehicle = null;
  world = null;
}

function rebuildCarOnly(carId) {
  if (!track) return;
  carDef = getCar(carId);
  disposeVehicleAndWorld();
  world = createWorld();
  vehicle = new Vehicle(world, carDef, track);
  vehicle.setSetup(ui.getSetup());
  if (stageBuilt) vehicle.addColliders(stageBuilt.colliders);
  vehicle.resetToS(splits.length ? (vehicle.state.s || 0) : 0);
  carMesh = buildCar(carDef);
  scene.add(carMesh.group);
  codriver = new Codriver(track.notes, (note, text) => { if (ui.settings.showNotes !== false) ui.showNote(note, text); });
  codriver.setLanguage(ui.lang);
  codriver.volume = ui.settings.volumes.voice;
  codriver.voiceEnabled = ui.settings.voiceOn;
  codriver.rate = ui.settings.voiceRate || 1.18;
  codriver.resetFrom(vehicle.state.s || 0);
  applyDirt(0, true);
  snapCamera = true;
  syncCarVisual(0);
}

let pmremGen = null;
const _stageEnvCache = new Map();

// Per-stage real HDRI environment reflections (assets.envTextures):
// Finland = sunrise, Monte Carlo = sunset, Wales = forest.
function applyStageEnvironment(stageId) {
  if (!assets || !pmremGen) return;
  const key = stageId === 'monte' ? 'sunset' : stageId === 'wales' ? 'forest' : 'sunrise';
  const tex = (assets.envTextures && assets.envTextures[key]) || assets.envTexture;
  try {
    if (!_stageEnvCache.has(key)) {
      _stageEnvCache.set(key, tex ? pmremGen.fromEquirectangular(tex).texture : makeOutdoorEnvTexture(pmremGen));
    }
    scene.environment = _stageEnvCache.get(key);
  } catch (e) { /* keep previous environment */ }
}

function rebuildAll(stageId, carId) {
  stageDef = getStageSafe(stageId);
  track = getTrackData(stageId);
  carDef = getCar(carId);

  if (stageBuilt) {
    scene.remove(stageBuilt.group);
    disposeObject(stageBuilt.group);
    stageBuilt = null;
  }
  if (spray) { spray.dispose(scene); spray = null; }
  if (rain) { rain.dispose(scene); rain = null; }
  if (snowSys) { snowSys.dispose(scene); snowSys = null; }
  if (skidmarks) { skidmarks.dispose(scene); skidmarks = null; }
  disposeVehicleAndWorld();

  stageBuilt = buildStage(track, assets);
  scene.add(stageBuilt.group);
  scene.fog = new THREE.FogExp2(stageDef.palette.fogColor, stageDef.palette.fogDensity);
  renderer.toneMappingExposure = stageDef.palette.exposure;
  applyStageEnvironment(stageId);

  world = createWorld();
  vehicle = new Vehicle(world, carDef, track);
  vehicle.setSetup(ui.getSetup());
  vehicle.addColliders(stageBuilt.colliders);
  vehicle.resetToS(0);

  carMesh = buildCar(carDef);
  scene.add(carMesh.group);

  codriver = new Codriver(track.notes, (note, text) => { if (ui.settings.showNotes !== false) ui.showNote(note, text); });
  codriver.setLanguage(ui.lang);
  codriver.volume = ui.settings.volumes.voice;
  codriver.voiceEnabled = ui.settings.voiceOn;
  codriver.rate = ui.settings.voiceRate || 1.18;
  codriver.resetFrom(0);

  spray = new SpraySystem(scene);
  rain = new RainSystem(scene);
  snowSys = new SnowSystem(scene);
  applyWeather();
  skidmarks = new SkidmarkSystem(scene);

  lightsOn = stageDef.headlightsDefault;
  dirtiness = 0;
  applyDirt(0, true);
  ui.setMinimap(track);
  chaseDir.set(0, 0, 1);
  snapCamera = true;
  syncCarVisual(0);
}

function applyDirt(amount, force = false) {
  if (!carMesh) return;
  dirtiness = Math.min(1, amount);
  for (const m of carMesh.paintMats) {
    m.color.lerpColors(carMesh.basePaint, dirtColor, dirtiness * 0.55);
    m.roughness = 0.34 + dirtiness * 0.42;
  }
}

function syncCarVisual(dt) {
  if (!vehicle || !carMesh) return;
  carMesh.group.position.copy(vehicle.body.position);
  carMesh.group.quaternion.copy(vehicle.body.quaternion);
  carMesh.group.updateMatrixWorld(true);
}

// ---------------- UI callbacks ----------------
const ui = new UI({
  onLanguageChanged(lang) {
    if (codriver) codriver.setLanguage(lang);
  },
  onSelectStage(stageId) {
    rebuildAll(stageId, ui.settings.selectedCarId);
  },
  onSelectCar(carId) {
    rebuildCarOnly(carId);
  },
  onSetupChanged(setup) {
    if (vehicle) vehicle.setSetup(setup);
  },
  onStartRace() {
    startRace();
  },
  onResume() {
    if (mode === 'paused') { mode = pausedFrom; ui.hidePause(); }
  },
  onRestart() {
    ui.hidePause();
    ui.hideFinish();
    ui.showScreen(null);
    ui.showHUD(true);
    resetRace();
    mode = 'countdown';
  },
  onQuitToMenu() {
    quitToMenu();
  },
  onSettingsChanged(s) {
    audio.setVolumes(s.volumes);
    if (codriver) {
      codriver.volume = s.volumes.voice;
      codriver.voiceEnabled = s.voiceOn;
      codriver.rate = s.voiceRate || 1.18;
    }
    input.sensitivity = s.steeringSens ?? 1;
    applyQuality();
    applyWeather();
    if (audioUnlocked) {
      if (s.musicOn !== false && mode === 'menu') audio.startMenuMusic();
      else if (s.musicOn === false) audio.stopMenuMusic();
    }
  },
  onResetDefaults() {
    applyQuality();
    audio.setVolumes(ui.settings.volumes);
    rebuildAll(ui.settings.selectedStageId, ui.settings.selectedCarId);
    quitToMenu();
  },
});

function applyQuality() {
  const s = ui.settings;
  const q = s.quality || 'high';
  if (stageBuilt) {
    stageBuilt.sun.castShadow = s.shadows;
    const sz = q === 'ultra' || q === 'high' ? 2048 : q === 'medium' ? 1024 : 512;
    if (stageBuilt.sun.shadow.mapSize.x !== sz) {
      stageBuilt.sun.shadow.mapSize.set(sz, sz);
      if (stageBuilt.sun.shadow.map) { stageBuilt.sun.shadow.map.dispose(); stageBuilt.sun.shadow.map = null; }
    }
  }
  renderer.shadowMap.enabled = s.shadows;
  const prCap = q === 'ultra' ? 2 : q === 'high' ? 1.75 : q === 'medium' ? 1.35 : 1;
  const pr = Math.min(window.devicePixelRatio || 1, prCap) * (s.resolutionScale || 1);
  renderer.setPixelRatio(pr);
  composer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
}

function effectiveWeather() {
  const modeSetting = ui.settings.weather || 'auto';
  const f = stageDef ? stageDef.features3d : {};
  if (modeSetting === 'rain') return { rain: 1, snow: 0 };
  if (modeSetting === 'snow') return { rain: 0, snow: 1 };
  if (modeSetting === 'clear') return { rain: 0, snow: 0 };
  return { rain: f.rain ? 1 : 0, snow: f.snow || 0 };
}

function applyWeather() {
  currentWeather = effectiveWeather();
  if (rain) rain.setEnabled(currentWeather.rain > 0);
  if (snowSys) snowSys.setEnabled(currentWeather.snow > 0, Math.max(0.25, currentWeather.snow));
}

function startRace() {
  audio.init();
  audio.setVolumes(ui.settings.volumes);
  audio.setMuted(muted);
  audio.stopMenuMusic();
  input.sensitivity = ui.settings.steeringSens ?? 1;
  ui.hideFinish();
  ui.hidePause();
  ui.showScreen(null);
  ui.showHUD(true);
  resetRace();
  mode = 'countdown';
}

function resetRace() {
  if (!vehicle) return;
  vehicle.resetToS(0);
  if (codriver) codriver.resetFrom(0);
  if (skidmarks) skidmarks.reset();
  raceTime = 0;
  splits = [];
  nextSplitIdx = 0;
  lastSplit = null;
  finishData = null;
  countT = 0;
  countIdx = -1;
  goHideT = 0;
  flameT = 0;
  snowAmount = 0;
  flippedTimer = 0;
  landShake = 0;
  lightsOn = stageDef.headlightsDefault;
  cameraMode = ui.settings.defaultCamera || 0;
  applyDirt(0);
  snapCamera = true;
  ui.hideNote();
  try { window.speechSynthesis?.cancel(); } catch (e) {}
}

function quitToMenu() {
  mode = 'menu';
  ui.showHUD(false);
  ui.hidePause();
  ui.hideFinish();
  ui.showScreen('main');
  if (vehicle) vehicle.resetToS(0);
  if (codriver) codriver.resetFrom(0);
  if (skidmarks) skidmarks.reset();
  applyDirt(0);
  snowAmount = 0;
  snapCamera = true;
  if (audioUnlocked && ui.settings.musicOn !== false) audio.startMenuMusic();
}

function finishRace() {
  mode = 'finished';
  const total = raceTime;
  const bestInfo = ui.setBestTime(stageDef.id, total);
  const allSplits = [...splits, { time: total, delta: bestInfo.previous ? total - bestInfo.previous : null }];
  finishData = { total, best: bestInfo.best, isRecord: bestInfo.isRecord, splits: allSplits };
  const where = `${carDef.name[ui.lang]} · ${stageDef.name[ui.lang]}`;
  ui.showFinish({ ...finishData, where });
  audio.blip(880, 0.22, 0.2);
  setTimeout(() => audio.blip(1174, 0.3, 0.18), 160);
  ui.renderTracks();
}

// ---------------- cameras ----------------
function updateCamera(dt, state) {
  const car = carMesh;
  if (!vehicle || !car) return;
  const pos = vehicle.body.position;
  _q.copy(vehicle.body.quaternion);
  const fwd = _v1.set(0, 0, -1).applyQuaternion(_q);
  const right = _v2.set(1, 0, 0).applyQuaternion(_q);
  const up = _v3.set(0, 1, 0).applyQuaternion(_q);
  const speedKmh = state ? state.speedKmh : 0;
  const shakeAmt = ui.settings.shakeAmount ?? (ui.settings.shake === false ? 0 : 1);
  const shakeOn = shakeAmt > 0.02;
  const rough = state && state.surface === 'offroad' ? 0.5 : 0.18;
  landShake = Math.max(0, landShake - dt * 1.4);

  if (mode === 'menu' || mode === 'loading') {
    const a = tNow * 0.11;
    _v1.set(pos.x + Math.sin(a) * 10.5, pos.y + 1.7, pos.z + Math.cos(a) * 10.5);
    if (snapCamera) { camera.position.copy(_v1); snapCamera = false; }
    else camera.position.lerp(_v1, Math.min(1, dt * 2.2));
    camera.up.set(0, 1, 0);
    _v2.set(1, 0, 0).applyQuaternion(vehicle.body.quaternion);
    _v2.y = 0;
    if (_v2.lengthSq() < 1e-4) _v2.set(1, 0, 0); else _v2.normalize();
    camera.lookAt(pos.x + _v2.x * 1.8, pos.y + 0.45, pos.z + _v2.z * 1.8);
    if (Math.abs(camera.fov - 55) > 0.1) { camera.fov = 55; camera.updateProjectionMatrix(); }
    return;
  }

  if (cameraMode === 0) {
    // chase cam with velocity-aligned smoothing & inertia
    const fwdFlat = new THREE.Vector3(fwd.x, 0, fwd.z);
    if (fwdFlat.lengthSq() < 1e-4) fwdFlat.set(0, 0, -1);
    fwdFlat.normalize();
    const desiredDir = fwdFlat.clone().multiplyScalar(-1);
    chaseDir.lerp(desiredDir, 1 - Math.exp(-dt * 3.6)).normalize();
    const dist = 7.4 + speedKmh * 0.016;
    const height = 2.5 + speedKmh * 0.004;
    _v1.copy(vehicle.body.position).addScaledVector(chaseDir, dist);
    _v1.y += height;
    // keep camera out of the ground
    const groundY = track.heightAt(_v1.x, _v1.z) + 0.7;
    if (_v1.y < groundY) _v1.y = groundY;
    if (snapCamera || camera.position.distanceTo(_v1) > 38) camera.position.copy(_v1);
    else camera.position.lerp(_v1, 1 - Math.exp(-dt * 7.5));
    lookSmooth.lerp(_v2.copy(vehicle.body.position).addScaledVector(fwd, 5).add(_v3.set(0, 1.15, 0)), snapCamera ? 1 : 1 - Math.exp(-dt * 9));
    camera.up.set(0, 1, 0);
    camera.lookAt(lookSmooth);
    const targetFov = (ui.settings.fov || 62) + Math.min(1, speedKmh / 210) * 17;
    fovCurrent.v += (targetFov - fovCurrent.v) * Math.min(1, dt * 3);
    if (Math.abs(camera.fov - fovCurrent.v) > 0.05) { camera.fov = fovCurrent.v; camera.updateProjectionMatrix(); }
  } else if (cameraMode === 1) {
    // hood cam
    const p = car.group.localToWorld(new THREE.Vector3(0, 0.30, -1.55));
    camera.position.copy(p);
    const look = p.clone().addScaledVector(fwd, 18).addScaledVector(right, state.steerAngle * 4);
    look.y -= 1.1;
    camera.up.copy(up);
    camera.lookAt(look);
    { const hf = (ui.settings.fov || 64) + 8; if (Math.abs(camera.fov - hf) > 0.1) { camera.fov = hf; camera.updateProjectionMatrix(); } }
  } else {
    // cockpit cam
    const driverSide = carDef.liveryStyle === 'jdm' ? 0.36 : -0.36;
    const p = car.group.localToWorld(new THREE.Vector3(driverSide, 0.40, -0.28));
    camera.position.copy(p);
    const look = p.clone().addScaledVector(fwd, 16).addScaledVector(right, state.steerAngle * 7);
    look.y -= 0.35;
    camera.up.copy(up);
    camera.lookAt(look);
    { const cf = (ui.settings.fov || 64) + 16; if (Math.abs(camera.fov - cf) > 0.1) { camera.fov = cf; camera.updateProjectionMatrix(); } }
  }

  // camera shake (speed, surface roughness, landing impacts, engine vibe at idle)
  if (shakeOn && (cameraMode === 0 || mode !== 'menu')) {
    const amp = ((Math.min(1, speedKmh / 190) * 0.05 + rough * 0.05 * Math.min(1, speedKmh / 70)) * shakeAmt) + landShake;
    const t = tNow * 31;
    camera.position.x += (Math.sin(t * 1.31) + Math.sin(t * 2.17)) * amp * 0.5;
    camera.position.y += (Math.sin(t * 1.71) + Math.cos(t * 2.63)) * amp * 0.42;
    camera.rotation.z += Math.sin(t * 1.13) * amp * 0.12;
  }
  snapCamera = false;
}

// ---------------- particles & skidmarks emission ----------------
function emitWheelEffects(dt, state) {
  if (!spray || !state) return;
  const compound = ui.getSetup().compound;
  const carVel = vehicle.body.velocity;
  _q.copy(vehicle.body.quaternion);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(_q);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(_q);
  const speed = state.speedMs;

  state.wheels.forEach((w, i) => {
    if (!w.contact) return;
    let sprayKey = w.surfKey === 'ice' ? 'ice' : (w.surface === 'offroad' ? 'offroad' : (SPRAY[w.surfKey] ? w.surfKey : 'gravel'));
    if (w.inPuddle && speed > 4) sprayKey = 'puddle';
    else if (compound === 'snow' && (sprayKey === 'gravel' || sprayKey === 'mud' || sprayKey === 'offroad')) sprayKey = 'snow';
    const P = SPRAY[sprayKey] || SPRAY.gravel;

    const wheelspin = Math.max(0, w.slipVel - 1.2);
    const slide = Math.max(0, Math.abs(w.vr) - 1.6);
    let amount = Math.min(1.4, wheelspin * 0.22 + slide * 0.30);
    if (speed > 9 && w.surface !== 'road') amount += 0.35;
    if (w.inPuddle && speed > 6) amount += 0.8;
    if (amount <= 0.02) return;

    w._emitAcc = (w._emitAcc || 0) + amount * dt * 110;
    const n = Math.floor(w._emitAcc);
    w._emitAcc -= n;
    for (let k = 0; k < n; k++) {
      const jx = (Math.random() - 0.5) * 0.3, jz = (Math.random() - 0.5) * 0.3;
      const back = P.back * (0.4 + Math.random() * 0.8) + speed * 0.16;
      const vx = carVel.x * 0.22 - fwd.x * back + right.x * (Math.random() - 0.5) * 2.4 + jx;
      const vy = P.up * (0.35 + Math.random() * 0.9) + Math.max(0, wheelspin) * 0.22;
      const vz = carVel.z * 0.22 - fwd.z * back + right.z * (Math.random() - 0.5) * 2.4 + jz;
      const colJ = 0.88 + Math.random() * 0.24;
      spray.spawn(
        w.contactWorld.x + jx, w.contactWorld.y + 0.12, w.contactWorld.z + jz,
        vx, vy, vz,
        P.life * (0.7 + Math.random() * 0.6),
        P.size * (0.7 + Math.random() * 0.7),
        P.grow * (0.7 + Math.random() * 0.6),
        P.color[0] * colJ, P.color[1] * colJ, P.color[2] * colJ,
        P.alpha * (0.7 + Math.random() * 0.5),
      );
    }

    // persistent tyre marks while sliding / spinning on any surface
    if ((Math.abs(w.slipVel) > 3.4 || Math.abs(w.vr) > 3.6) && speed > 2.5) {
      const yaw = Math.atan2(fwd.x, fwd.z);
      skidmarks.addMark(i, w.contactWorld.x, w.contactWorld.y, w.contactWorld.z, yaw, carDef.wheelWidth * 0.92, 1.0);
    }
  });
}

// ---------------- main loop ----------------
let lastTime = performance.now();
function animate() {
  requestAnimationFrame(animate);
  const nowMs = performance.now();
  let dt = (nowMs - lastTime) / 1000;
  lastTime = nowMs;
  dt = Math.min(0.05, Math.max(0.0001, dt));
  tNow += dt;

  const state = vehicle ? vehicle.state : null;
  let frameEvents = { shifted: false, backfire: false, liftOff: 0, landed: 0, scrape: false };

  if ((mode === 'racing' || mode === 'countdown' || mode === 'finished') && vehicle) {
    // gather input once per frame
    const rawInput = input.getState(dt);
    const physInput = { ...rawInput };
    if (mode === 'countdown') { physInput.brake = 1; physInput.autoReverseOK = false; } // hold on the line, revs allowed
    if (mode === 'finished') { physInput.throttle = 0; physInput.brake = Math.max(rawInput.brake, 0.25); physInput.steer *= 0.4; }

    if (vehicle && physInput.shiftUp) vehicle.shiftUpEdge = true;
    if (vehicle && physInput.shiftDown) vehicle.shiftDownEdge = true;

    physicsAcc += dt;
    let steps = 0;
    while (physicsAcc >= PHYS_H && steps < 10) {
      const ev = vehicle.step(PHYS_H, physInput);
      world.step(PHYS_H);
      if (ev.shifted) frameEvents.shifted = true;
      if (ev.backfire) frameEvents.backfire = true;
      if (ev.liftOff > 0) frameEvents.liftOff = Math.max(frameEvents.liftOff, ev.liftOff);
      if (ev.landed > 0) frameEvents.landed = Math.max(frameEvents.landed, ev.landed);
      if (ev.scrape) frameEvents.scrape = true;
      physicsAcc -= PHYS_H;
      steps++;
    }
    if (steps >= 10) physicsAcc = 0;

    if (frameEvents.shifted && carMesh) carMesh.shiftPulse = 1;
    if (frameEvents.backfire || frameEvents.liftOff > 0) flameT = Math.max(flameT, frameEvents.backfire ? 1 : 0.65);
    if (frameEvents.landed > 0) landShake = Math.min(0.35, frameEvents.landed * 0.028);

    if (codriver && mode === 'racing') {
      codriver.update(state.s, state.forwardSpeedMs, tNow);
    }
    if (mode === 'racing') {
      raceTime += dt;
      // split times at 25/50/75%
      if (nextSplitIdx < SPLIT_FRACS.length && state.s >= SPLIT_FRACS[nextSplitIdx] * track.length) {
        const frac = SPLIT_FRACS[nextSplitIdx];
        const best = ui.getBestTime(stageDef.id);
        const expected = best ? best * frac : null;
        lastSplit = { time: raceTime, delta: expected !== null ? raceTime - expected : null };
        splits.push({ time: raceTime, delta: lastSplit.delta, frac });
        nextSplitIdx++;
        ui.flashCenter(`${tt(ui.lang, 'hud.split')} ${Math.round(frac * 100)}% · ${formatTime(raceTime)}`);
      }
      if (state.s >= track.length - 14) finishRace();
      // flipped car auto-recovery
      _q.copy(vehicle.body.quaternion);
      const upY = new THREE.Vector3(0, 1, 0).applyQuaternion(_q).y;
      if (upY < 0.2 && state.speedMs < 2.5) {
        flippedTimer += dt;
        if (flippedTimer > 1.6) {
          flippedTimer = 0;
          vehicle.resetToS(Math.min(state.s, track.length - 5));
          if (codriver) codriver.resetFrom(state.s);
        }
      } else flippedTimer = 0;
    }

    // dirt accumulation + snow settling on the car (blows off at speed)
    if (mode === 'racing') {
      const loose = state.surface === 'offroad' ? 0.045 : state.surfKey === 'mud' ? 0.03 : 0.007;
      const speedFactor = Math.min(1, state.speedMs / 35);
      if (dirtiness < 1) applyDirt(Math.min(1, dirtiness + loose * speedFactor * dt));
      if (currentWeather.snow > 0 && state.speedMs < 16) snowAmount = Math.min(1, snowAmount + dt * 0.055 * currentWeather.snow);
      else if (state.speedMs > 18) snowAmount = Math.max(0, snowAmount - dt * 0.09);
      else snowAmount = Math.max(0, snowAmount - dt * 0.006);
    }

    emitWheelEffects(dt, state);
  } else {
    physicsAcc = 0;
    if (currentWeather.snow > 0) snowAmount = Math.min(1, snowAmount + dt * 0.02 * currentWeather.snow);
  }

  // countdown sequence
  if (mode === 'countdown') {
    countT += dt;
    const seq = [
      { at: 0.0, text: '3', freq: 440 },
      { at: 0.9, text: '2', freq: 440 },
      { at: 1.8, text: '1', freq: 440 },
      { at: 2.7, text: tt(ui.lang, 'countdown.go'), freq: 880 },
    ];
    if (countIdx + 1 < seq.length && countT >= seq[countIdx + 1].at) {
      countIdx++;
      const step = seq[countIdx];
      ui.setCountdown(step.text, countIdx === seq.length - 1);
      audio.blip(step.freq, countIdx === seq.length - 1 ? 0.3 : 0.14, 0.2);
      if (countIdx === seq.length - 1) {
        mode = 'racing';
        raceTime = 0;
        goHideT = 0.85;
        if (codriver) codriver.resetFrom(0);
      }
    }
  }
  if (goHideT > 0) {
    goHideT -= dt;
    if (goHideT <= 0) ui.hideCountdown();
  }

  // sync visuals
  syncCarVisual(dt);
  if (carMesh && vehicle) {
    flameT = Math.max(0, flameT - dt * 3.2);
    // random limiter pops
    if (state?.limiter && Math.random() < 0.25) flameT = Math.max(flameT, 0.5);
    carMesh.update(dt, state || vehicle.state, {
      time: tNow,
      flame: flameT,
      lightsOn,
      wipersOn: stageDef ? (stageDef.wipersDefault || currentWeather.rain > 0) : false,
      snowAmount,
    });
  }

  // particles / rain / scenery animation
  if (spray) spray.update(dt);
  if (rain && vehicle) rain.update(dt, vehicle.body.position);
  if (snowSys && vehicle) snowSys.update(dt, vehicle.body.position, tNow);
  if (stageBuilt) {
    stageBuilt.update(tNow);
    // shadow camera follows the car for crisp shadows everywhere
    const sun = stageBuilt.sun;
    if (vehicle) {
      const p = vehicle.body.position;
      sun.position.set(p.x + stageBuilt.sunDir.x * 190, p.y + stageBuilt.sunDir.y * 190 + 40, p.z + stageBuilt.sunDir.z * 190);
      sun.target.position.set(p.x, p.y, p.z);
      sun.target.updateMatrixWorld();
    }
  }

  // audio
  if (vehicle && carDef) {
    if (mode === 'racing' || mode === 'countdown' || mode === 'finished') {
      audio.update(state, carDef, frameEvents, { rainLevel: currentWeather.rain });
    } else if (mode === 'menu') {
      audio.update({ rpm: carDef.idleRpm + Math.sin(tNow * 9) * 25, throttle: 0, boostNorm: 0, speedMs: 0, wheels: [] }, carDef, null, { rainLevel: 0 });
    }
  }

  updateCamera(dt, state);

  // HUD
  if (mode === 'racing' || mode === 'countdown' || mode === 'finished') {
    const car = carDef;
    const setup = ui.getSetup();
    const info = {
      timeSec: raceTime,
      rpmFrac: (state.rpm - car.idleRpm) / (car.redline - car.idleRpm),
      boostFrac: state.boostNorm,
      length: track.length,
      stageName: stageDef.name[ui.lang],
      cameraName: tt(ui.lang, ['hud.cameraChase', 'hud.cameraHood', 'hud.cameraCockpit'][cameraMode]),
      cameraWord: tt(ui.lang, 'hud.cameraLabel'),
      gearboxModeText: `${tt(ui.lang, setup.gearboxMode === 'manual' ? 'gearbox.manual' : 'gearbox.auto')}`,
      bestSec: ui.getBestTime(stageDef.id),
      carPos: { x: vehicle.body.position.x, z: vehicle.body.position.z },
      splitText: lastSplit ? `${tt(ui.lang, 'hud.split')} ${formatTime(lastSplit.time)} ${lastSplit.delta !== null ? formatDelta(lastSplit.delta) : ''}` : '',
      splitBad: lastSplit ? (lastSplit.delta !== null && lastSplit.delta > 0) : false,
    };
    ui.updateHUD(state, info);
  }

  // global keys (edge-triggered)
  handleGlobalKeys(state);

  input.consumePressed();
  if (ui.settings.bloom) composer.render();
  else renderer.render(scene, camera);
}

function handleGlobalKeys(state) {
  if (input.pressed.has('KeyC') && (mode === 'racing' || mode === 'countdown' || mode === 'finished')) {
    cameraMode = (cameraMode + 1) % 3;
    snapCamera = true;
    ui.flashCenter(tt(ui.lang, ['cam.chase', 'cam.hood', 'cam.cockpit'][cameraMode]), 1200);
  }
  if (input.pressed.has('KeyR') && mode === 'racing' && vehicle) {
    vehicle.resetToS(Math.min(state.s, track.length - 5));
    if (codriver) codriver.resetFrom(state.s);
    snapCamera = true;
    ui.toast(tt(ui.lang, 'hud.resetDone'));
  }
  if (input.pressed.has('KeyL')) {
    lightsOn = !lightsOn;
    ui.toast(lightsOn ? '💡' : '🌑');
  }
  if (input.pressed.has('KeyM')) {
    muted = !muted;
    audio.setMuted(muted);
    ui.toast(muted ? '🔇' : '🔊');
  }
  if (input.pressed.has('Escape') || input.pressed.has('KeyP')) {
    if (mode === 'racing' || mode === 'countdown') {
      pausedFrom = mode;
      mode = 'paused';
      ui.showPause(`${carDef?.name[ui.lang] || ''} · ${stageDef?.name[ui.lang] || ''}`);
      try { window.speechSynthesis?.cancel(); } catch (e) {}
    } else if (mode === 'paused') {
      mode = pausedFrom;
      ui.hidePause();
    }
  }
  if (input.pressed.has('Enter') && mode === 'menu') {
    ui.showScreen('tracks');
  }
}

// ---------------- resize ----------------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});


/** Procedural outdoor environment for glossy PBR reflections (sky gradient + sun + ground). */
function makeOutdoorEnvTexture(pmrem) {
  const envScene = new THREE.Scene();
  const sunDir = new THREE.Vector3(0.45, 0.5, -0.65).normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x3f74b8) },
      horizonColor: { value: new THREE.Color(0xf6b878) },
      groundColor: { value: new THREE.Color(0x6d7c5c) },
      sunColor: { value: new THREE.Color(0xffdf9e) },
      sunDirection: { value: sunDir },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 groundColor;
      uniform vec3 sunColor; uniform vec3 sunDirection; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = d.y >= 0.0 ? mix(horizonColor, topColor, pow(d.y, 0.55)) : mix(horizonColor, groundColor, pow(-d.y, 0.6));
        float s = max(dot(d, sunDirection), 0.0);
        col += sunColor * (pow(s, 240.0) * 2.2 + pow(s, 10.0) * 0.35);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
  const sunBall = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff3d0 }));
  sunBall.position.copy(sunDir).multiplyScalar(38);
  envScene.add(sunBall);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(48, 24), new THREE.MeshBasicMaterial({ color: 0x5c6b4a }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2.5;
  envScene.add(ground);
  return pmrem.fromScene(envScene, 0.05).texture;
}

// ---------------- boot ----------------
async function boot() {
  ui.setLoading(0.05, 'loading.textures');
  await new Promise((r) => requestAnimationFrame(r));

  assets = await loadAssets((frac, key) => ui.setLoading(frac, key));
  for (const m of assets.messages) ui.logLoad(m);

  // environment reflections: real HDRI if it loaded, polished procedural room otherwise
  pmremGen = new THREE.PMREMGenerator(renderer);
  const pmrem = pmremGen;
  try {
    if (assets.envTexture) {
      scene.environment = pmrem.fromEquirectangular(assets.envTexture).texture;
    } else {
      scene.environment = makeOutdoorEnvTexture(pmrem);
    }
  } catch (e) {
    try { scene.environment = makeOutdoorEnvTexture(pmrem); } catch (e2) {}
  }

  ui.setLoading(0.88, 'loading.car');
  await new Promise((r) => requestAnimationFrame(r));

  // pre-build every stage's mathematics (lengths for cards + notes)
  const lengths = {};
  for (const st of STAGES) lengths[st.id] = getTrackData(st.id).length;

  rebuildAll(ui.settings.selectedStageId, ui.settings.selectedCarId);
  ui.setStageLengths(lengths);
  applyQuality();

  ui.setLoading(1, 'loading.world');
  await new Promise((r) => setTimeout(r, 220));
  ui.setLoadingVisible(false);
  ui.showScreen('main');
  mode = 'menu';
}

animate();
boot().catch((err) => {
  console.error('RALLYGON boot error', err);
  ui.setLoading(1, 'loading.textures');
  const log = document.getElementById('load-log');
  if (log) log.textContent = String(err?.message || err);
});
