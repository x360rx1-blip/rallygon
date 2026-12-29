// RALLYGON procedural car factory: detailed Group B / JDM / WRC bodies, interiors,
// spinning wheels with brake discs, working lights, exhaust flame, wipers and steering wheel.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function treadTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#5a5a5a';
  for (let x = 0; x < 128; x += 16) {
    ctx.save(); ctx.translate(x + 8, 0); ctx.rotate(0.5);
    ctx.fillRect(-4, -20, 8, 170); ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(10, 1);
  return t;
}
let _tread = null;

function liveryTexture(carDef, number) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 160);
  const accent = `#${new THREE.Color(carDef.colors.accent).getHexString()}`;
  const paint = `#${new THREE.Color(carDef.colors.paint).getHexString()}`;
  // swoosh stripes
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(0, 60); ctx.lineTo(512, 30); ctx.lineTo(512, 64); ctx.lineTo(0, 104); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(0, 118); ctx.lineTo(512, 84); ctx.lineTo(512, 104); ctx.lineTo(0, 142); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  // number roundel
  ctx.fillStyle = '#f5f5f2';
  ctx.beginPath(); ctx.arc(150, 80, 52, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#14161a';
  ctx.font = 'italic 900 72px Arial';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(number, 150, 84);
  // branding text
  ctx.fillStyle = paint === accent ? '#14161a' : accent;
  ctx.font = 'italic 900 44px Arial';
  ctx.textAlign = 'left';
  ctx.fillText('RALLYGON', 230, 66);
  ctx.font = '700 22px Arial';
  ctx.globalAlpha = 0.9;
  ctx.fillText(carDef.liveryStyle === 'groupb' ? 'TURBO QUATTRO' : carDef.liveryStyle === 'jdm' ? 'BOXER-4 AWD' : 'HYBRID WRC', 232, 104);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function hoodTexture(carDef) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  const accent = `#${new THREE.Color(carDef.colors.accent).getHexString()}`;
  ctx.fillStyle = accent;
  ctx.fillRect(108, 0, 10, 256);
  ctx.fillRect(138, 0, 10, 256);
  ctx.font = 'italic 900 30px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('RALLYGON', 128, 240);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildCar(carDef) {
  const L = carDef.length, W = carDef.width;
  const group = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({
    color: carDef.colors.paint, metalness: 0.22, roughness: 0.34,
    clearcoat: 0.85, clearcoatRoughness: 0.22, envMapIntensity: 1.45,
  });
  const accentMat = new THREE.MeshStandardMaterial({ color: carDef.colors.accent, roughness: 0.45, metalness: 0.15 });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.55, metalness: 0.35 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x1d1f23, roughness: 0.8, metalness: 0.1 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: carDef.colors.glass, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.42, envMapIntensity: 2.1,
  });
  const headLensMat = new THREE.MeshStandardMaterial({ color: 0xf5efdb, emissive: 0xfff3cf, emissiveIntensity: 0.35, roughness: 0.25 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x5a0d0d, emissive: 0xff1a1a, emissiveIntensity: 0.55, roughness: 0.35 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.22, metalness: 0.95, envMapIntensity: 1.5 });

  const M = (geo, mat, x = 0, y = 0, z = 0, parent = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const RB = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, r);

  const style = carDef.liveryStyle;
  const boxRadius = style === 'groupb' ? 0.035 : 0.09;

  // --- main body shell ---
  M(RB(W, 0.54, L, boxRadius), paint, 0, -0.16, 0);
  // nose wedge
  const nose = M(RB(W * 0.95, 0.34, L * 0.30, boxRadius), paint, 0, -0.28, -L / 2 + L * 0.17);
  nose.rotation.x = style === 'wrc' ? 0.10 : style === 'groupb' ? 0.02 : 0.06;
  // rear deck
  M(RB(W * 0.97, 0.30, L * 0.26, boxRadius), paint, 0, -0.10, L / 2 - L * 0.15);
  // greenhouse (glass) + roof
  const cabinLen = style === 'wrc' ? L * 0.36 : L * 0.42;
  const cabin = M(RB(W * 0.80, 0.42, cabinLen, boxRadius + 0.03), glassMat, 0, 0.28, style === 'groupb' ? 0.05 : 0.14);
  cabin.castShadow = false;
  M(RB(W * 0.74, 0.08, cabinLen * 0.72, 0.04), paint, 0, 0.51, style === 'groupb' ? 0.10 : 0.20);
  // front/rear bumpers
  M(RB(W * 0.99, 0.30, 0.28, 0.05), style === 'groupb' ? paint : carbon, 0, -0.42, -L / 2 + 0.10);
  M(RB(W * 0.99, 0.32, 0.26, 0.05), carbon, 0, -0.40, L / 2 - 0.08);
  // splitter (WRC) / deep front skirt
  if (style === 'wrc') {
    M(new THREE.BoxGeometry(W + 0.08, 0.05, 0.55), carbon, 0, -0.56, -L / 2 + 0.16);
    // canards
    for (const s of [-1, 1]) {
      const can = M(new THREE.BoxGeometry(0.30, 0.03, 0.22), carbon, s * (W / 2 + 0.08), -0.30, -L / 2 + 0.55);
      can.rotation.y = s * 0.35;
    }
  }
  // rear diffuser
  const diffuser = M(new THREE.BoxGeometry(W * 0.8, 0.22, 0.3), carbon, 0, -0.50, L / 2 - 0.05);
  diffuser.rotation.x = 0.25;

  // --- aero / identity details per car ---
  if (style === 'groupb') {
    // hood bulge + scoop
    M(RB(0.62, 0.13, 0.9, 0.04), paint, 0, -0.08, -L * 0.28);
    M(new THREE.BoxGeometry(0.5, 0.07, 0.3), trim, 0, -0.01, -L * 0.30);
    // boxy rear wing on struts
    const wing = M(new THREE.BoxGeometry(W * 0.94, 0.06, 0.46), paint, 0, 0.66, L / 2 - 0.22);
    wing.rotation.x = -0.14;
    for (const s of [-1, 1]) {
      M(new THREE.BoxGeometry(0.07, 0.55, 0.07), trim, s * 0.45, 0.36, L / 2 - 0.18);
      M(new THREE.BoxGeometry(0.04, 0.30, 0.48), accentMat, s * (W * 0.47), 0.66, L / 2 - 0.22);
    }
    // mudflaps big
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      M(new THREE.BoxGeometry(0.34, 0.4, 0.04), trim, sx * (carDef.trackWidth / 2), -0.62, sz * carDef.wheelbase / 2 + (sz > 0 ? 0.42 : -0.42));
    }
  } else if (style === 'jdm') {
    // hood vents
    for (const s of [-1, 1]) M(new THREE.BoxGeometry(0.34, 0.05, 0.55), trim, s * 0.34, -0.06, -L * 0.30);
    // GT wing
    const wing = M(new THREE.BoxGeometry(W * 0.96, 0.05, 0.40), carbon, 0, 0.72, L / 2 - 0.20);
    wing.rotation.x = -0.20;
    for (const s of [-1, 1]) {
      M(new THREE.BoxGeometry(0.06, 0.52, 0.10), carbon, s * 0.5, 0.42, L / 2 - 0.16);
      const ep = M(new THREE.BoxGeometry(0.04, 0.26, 0.44), accentMat, s * (W * 0.48), 0.72, L / 2 - 0.20);
      ep.rotation.x = -0.20;
    }
  } else {
    // WRC swan-neck wing + roof scoop
    const wing = M(new THREE.BoxGeometry(W * 0.98, 0.06, 0.48), carbon, 0, 0.82, L / 2 - 0.26);
    wing.rotation.x = -0.28;
    for (const s of [-1, 1]) {
      const strut = M(new THREE.BoxGeometry(0.07, 0.62, 0.09), carbon, s * 0.38, 0.52, L / 2 - 0.20);
      strut.rotation.x = 0.35;
      const ep = M(new THREE.BoxGeometry(0.04, 0.34, 0.52), accentMat, s * (W * 0.49), 0.82, L / 2 - 0.26);
      ep.rotation.x = -0.28;
    }
    M(RB(0.44, 0.16, 0.55, 0.05), paint, 0, 0.62, -0.55);
    M(new THREE.BoxGeometry(0.34, 0.08, 0.06), trim, 0, 0.60, -0.84);
    // roof antenna fin
    const fin = M(new THREE.ConeGeometry(0.09, 0.3, 4), accentMat, 0, 0.66, 0.55);
    fin.scale.z = 2.2;
  }

  // wheel arch flares (body-colour) + dark inner wells
  const wb2 = carDef.wheelbase / 2, tw2 = carDef.trackWidth / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const flareH = style === 'groupb' ? 0.62 : 0.5;
    M(RB(0.36, flareH, 1.12, 0.05), paint, sx * (W / 2 - 0.10), -0.38, sz * wb2);
    const well = M(new THREE.CylinderGeometry(carDef.wheelRadius + 0.10, carDef.wheelRadius + 0.10, 0.1, 18), trim, sx * (tw2 - 0.05), -0.55, sz * wb2);
    well.rotation.z = Math.PI / 2;
    well.castShadow = false;
  }
  // sills
  for (const sx of [-1, 1]) M(new THREE.BoxGeometry(0.14, 0.18, carDef.wheelbase - 0.7), carbon, sx * (W / 2 - 0.04), -0.48, 0);

  // --- lights ---
  const headlampPositions = [];
  const lampZ = -L / 2 - 0.02;
  if (carDef.lampStyle === 'quad') {
    M(new THREE.BoxGeometry(W * 0.8, 0.30, 0.10), trim, 0, -0.22, lampZ + 0.06);
    for (const x of [-0.52, -0.26, 0.26, 0.52]) {
      const lamp = M(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 16), headLensMat, x, -0.22, lampZ - 0.01);
      lamp.rotation.x = Math.PI / 2;
      headlampPositions.push([x, -0.22]);
    }
  } else if (carDef.lampStyle === 'quad-round') {
    for (const s of [-1, 1]) {
      for (const dx of [0, 0.24]) {
        const lamp = M(new THREE.CylinderGeometry(0.088, 0.088, 0.08, 16), headLensMat, s * (0.34 + dx), -0.24, lampZ + 0.02);
        lamp.rotation.x = Math.PI / 2;
        headlampPositions.push([s * (0.34 + dx), -0.24]);
      }
      const fog = M(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 14), headLensMat, s * 0.62, -0.44, lampZ + 0.06);
      fog.rotation.x = Math.PI / 2;
    }
  } else {
    for (const s of [-1, 1]) {
      const strip = M(new THREE.BoxGeometry(0.52, 0.09, 0.06), headLensMat, s * 0.46, -0.18, lampZ + 0.03);
      strip.rotation.y = -s * 0.18;
      headlampPositions.push([s * 0.46, -0.18]);
    }
    // auxiliary lamp pod on the bumper (WRC night stages)
    M(new THREE.BoxGeometry(1.15, 0.20, 0.14), carbon, 0, -0.42, lampZ - 0.06);
    for (const x of [-0.42, -0.14, 0.14, 0.42]) {
      const lamp = M(new THREE.CylinderGeometry(0.08, 0.08, 0.07, 14), headLensMat, x, -0.42, lampZ - 0.13);
      lamp.rotation.x = Math.PI / 2;
      headlampPositions.push([x, -0.42]);
    }
  }
  // tail lights
  const tailLights = [];
  for (const s of [-1, 1]) {
    const t = M(new THREE.BoxGeometry(0.48, 0.11, 0.06), tailMat, s * 0.48, -0.10, L / 2 + 0.03);
    t.castShadow = false;
    tailLights.push(t);
  }

  // headlight spotlights (2 main beams)
  const spots = [];
  for (const s of [-1, 1]) {
    const spot = new THREE.SpotLight(0xfff0c8, 0, 75, 0.46, 0.55, 1.1);
    spot.position.set(s * 0.45, -0.22, lampZ);
    const tgt = new THREE.Object3D();
    tgt.position.set(s * 0.9, -1.1, lampZ - 22);
    group.add(tgt);
    spot.target = tgt;
    group.add(spot);
    spots.push(spot);
  }

  // --- exhaust + backfire flame ---
  const exhaustX = style === 'wrc' ? 0.55 : 0.48;
  const pipe = M(new THREE.CylinderGeometry(0.055, 0.06, 0.34, 12), chrome, exhaustX, -0.46, L / 2 + 0.08);
  pipe.rotation.x = Math.PI / 2;
  pipe.castShadow = false;
  const flame = new THREE.Group();
  const flameOuter = new THREE.Mesh(
    new THREE.ConeGeometry(0.10, 0.62, 12),
    new THREE.MeshBasicMaterial({ color: 0xff7a26, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  flameOuter.rotation.x = Math.PI / 2; // cone tip (default +Y) -> +Z backwards... rotate so wide base at pipe
  flameOuter.position.z = 0.30;
  const flameInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.05, 0.34, 10),
    new THREE.MeshBasicMaterial({ color: 0x7ab8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  flameInner.rotation.x = Math.PI / 2;
  flameInner.position.z = 0.16;
  flame.add(flameOuter, flameInner);
  flame.position.set(exhaustX, -0.46, L / 2 + 0.22);
  flame.visible = false;
  group.add(flame);
  const flameLight = new THREE.PointLight(0xff8c3a, 0, 9);
  flameLight.position.set(exhaustX, -0.45, L / 2 + 0.45);
  group.add(flameLight);

  // --- mirrors, antenna, tow hooks ---
  for (const s of [-1, 1]) {
    M(new THREE.BoxGeometry(0.16, 0.09, 0.05), paint, s * (W / 2 + 0.06), 0.22, -0.72);
    M(new THREE.BoxGeometry(0.03, 0.03, 0.16), trim, s * (W / 2 - 0.02), 0.18, -0.66);
  }
  M(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 6), trim, 0.3, 0.72, 0.7);
  const towF = M(new THREE.TorusGeometry(0.07, 0.02, 8, 14), new THREE.MeshStandardMaterial({ color: 0xd21f26, roughness: 0.5 }), 0.4, -0.52, -L / 2 - 0.06);
  towF.rotation.y = Math.PI / 2;

  // --- livery decals ---
  const number = style === 'groupb' ? '5' : style === 'jdm' ? '22' : '7';
  const livTex = liveryTexture(carDef, number);
  const livMat = new THREE.MeshStandardMaterial({ map: livTex, transparent: true, roughness: 0.4, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const s of [-1, 1]) {
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.62, 0.42), livMat);
    decal.position.set(s * (W / 2 + 0.012), -0.20, 0.05);
    decal.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    if (s < 0) decal.scale.x = -1;
    decal.castShadow = false;
    group.add(decal);
  }
  const hoodDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.8, 1.15),
    new THREE.MeshStandardMaterial({ map: hoodTexture(carDef), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  hoodDecal.rotation.x = -Math.PI / 2;
  hoodDecal.rotation.z = Math.PI;
  hoodDecal.position.set(0, -0.095, -L * 0.28);
  hoodDecal.castShadow = false;
  group.add(hoodDecal);

  // --- accumulated snow on roof / hood / rear deck (visible in snowfall) ---
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.92, metalness: 0, transparent: true, opacity: 0 });
  const snowMeshes = [];
  const addSnowPatch = (w, h, d, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), snowMat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.castShadow = false;
    m.visible = false;
    group.add(m);
    snowMeshes.push(m);
    return m;
  };
  addSnowPatch(W * 0.72, 0.05, cabinLen * 0.70, 0, 0.575, style === 'groupb' ? 0.10 : 0.20);
  addSnowPatch(0.88, 0.04, 1.15, 0, -0.065, -L * 0.28, 0.05);
  addSnowPatch(W * 0.80, 0.04, 0.95, 0, 0.075, L / 2 - L * 0.15);
  // snow also cakes onto the wheel-arch tops a touch
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addSnowPatch(0.30, 0.035, 1.05, sx * (W / 2 - 0.10), -0.10, sz * wb2);
  }

  // --- interior (cockpit cam) ---
  const interior = new THREE.Group();
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1c2129, roughness: 0.85 });
  const cageMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.4, metalness: 0.5 });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.22, 0.4), dashMat);
  dash.position.set(0, 0.06, -0.78);
  interior.add(dash);
  const dashTop = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 0.3), dashMat);
  dashTop.position.set(0, 0.19, -0.80);
  interior.add(dashTop);
  // light pod on dash (shift lights visible from cockpit)
  const dashLights = [];
  for (let i = 0; i < 5; i++) {
    const lm = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0x22ff44, emissiveIntensity: 0 });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.02), lm);
    led.position.set(-0.2 + i * 0.1, 0.23, -0.66);
    led.rotation.x = -0.5;
    interior.add(led);
    dashLights.push(lm);
  }

  const driverSide = style === 'jdm' ? 1 : -1; // JDM is right-hand drive
  const steeringAssembly = new THREE.Group();
  steeringAssembly.position.set(driverSide * 0.36, 0.16, -0.62);
  steeringAssembly.rotation.x = -0.55;
  const steeringWheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.024, 10, 28), dashMat);
  steeringWheel.add(rim);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.17, 0.02), trim);
    spoke.position.y = 0.09;
    const holder = new THREE.Group();
    holder.rotation.z = (i * Math.PI * 2) / 3 + Math.PI / 2;
    holder.add(spoke);
    steeringWheel.add(holder);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12), accentMat);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);
  steeringAssembly.add(steeringWheel);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.35, 8), trim);
  column.rotation.x = Math.PI / 2 - 0.55;
  column.position.set(0, -0.06, 0.16);
  steeringAssembly.add(column);
  interior.add(steeringAssembly);

  // seats with harnesses
  for (const s of [-1, 1]) {
    const seat = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.5), seatMat);
    base.position.y = -0.32;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.78, 0.14), seatMat);
    back.position.set(0, 0.02, 0.28);
    back.rotation.x = 0.18;
    seat.add(base, back);
    const harnessMat = new THREE.MeshStandardMaterial({ color: 0xc8101e, roughness: 0.8 });
    for (const hx of [-0.12, 0.12]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.6, 0.02), harnessMat);
      strap.position.set(hx, 0.06, 0.20);
      strap.rotation.x = 0.18;
      seat.add(strap);
    }
    seat.position.set(s * 0.36, 0, 0.05);
    interior.add(seat);
  }
  // roll cage hoops + door bars
  const cageBar = (x, y, z, len, rx, ry, rz) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, len, 8), cageMat);
    b.position.set(x, y, z); b.rotation.set(rx, ry, rz);
    interior.add(b);
  };
  cageBar(driverSide * 0.36, 0.18, 0.52, 1.15, 0, 0, 0); // main hoop upright (approx)
  cageBar(0, 0.48, 0.52, 1.45, 0, 0, Math.PI / 2);
  cageBar(-0.72, 0.05, 0.1, 1.5, Math.PI / 2, 0, 0);
  cageBar(0.72, 0.05, 0.1, 1.5, Math.PI / 2, 0, 0);
  cageBar(0, 0.44, -0.55, 1.45, 0, 0, Math.PI / 2);
  // centre console, gear lever, handbrake lever
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.9), dashMat);
  consoleBox.position.set(0, -0.28, -0.15);
  interior.add(consoleBox);
  const gearLever = new THREE.Group();
  gearLever.position.set(0, -0.16, -0.35);
  const leverRod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 8), chrome);
  leverRod.position.y = 0.12;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), dashMat);
  knob.position.y = 0.26;
  gearLever.add(leverRod, knob);
  interior.add(gearLever);
  const hbLever = new THREE.Group();
  hbLever.position.set(driverSide * -0.22, -0.30, 0.05);
  const hbRod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8), dashMat);
  hbRod.rotation.x = Math.PI / 2.4;
  hbRod.position.set(0, 0.05, 0.1);
  hbLever.add(hbRod);
  interior.add(hbLever);
  // rear-view mirror
  const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.09, 0.02), chrome);
  mirror.position.set(0, 0.42, -0.62);
  interior.add(mirror);
  group.add(interior);

  // wipers on the windshield
  const wipers = [];
  const wiperMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.7 });
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.38, 0.18, -0.95);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.52, 0.02), wiperMat);
    arm.position.y = 0.24;
    pivot.add(arm);
    pivot.rotation.x = -0.62;
    pivot.rotation.z = s * 0.5;
    group.add(pivot);
    wipers.push({ pivot, side: s });
  }

  // --- wheels ---
  if (!_tread) _tread = treadTexture();
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x171717, roughness: 0.96, metalness: 0, bumpMap: _tread, bumpScale: 0.6,
  });
  const rimMat = new THREE.MeshStandardMaterial({ color: carDef.colors.rim, roughness: 0.26, metalness: 0.9, envMapIntensity: 1.35 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: carDef.colors.caliper, roughness: 0.45, metalness: 0.3 });
  const R = carDef.wheelRadius, WW = carDef.wheelWidth;
  const wheels = [];
  const wheelLocals = [
    { x: -tw2, z: -wb2, front: true },
    { x: tw2, z: -wb2, front: true },
    { x: -tw2, z: wb2, front: false },
    { x: tw2, z: wb2, front: false },
  ];
  for (const wl of wheelLocals) {
    const side = wl.x < 0 ? -1 : 1;
    const steerGroup = new THREE.Group();
    steerGroup.position.set(wl.x, -0.60, wl.z);
    const spinGroup = new THREE.Group();
    steerGroup.add(spinGroup);
    const tireGeo = new THREE.CylinderGeometry(R, R, WW, 30);
    tireGeo.rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spinGroup.add(tire);
    // rim barrel + spokes
    const rimGeo = new THREE.CylinderGeometry(R * 0.60, R * 0.60, WW * 0.72, 20);
    rimGeo.rotateZ(Math.PI / 2);
    spinGroup.add(new THREE.Mesh(rimGeo, rimMat));
    for (let k = 0; k < 5; k++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, R * 1.02, 0.075), rimMat);
      spoke.position.x = side * WW * 0.30;
      spoke.rotation.x = (k * Math.PI * 2) / 5;
      spinGroup.add(spoke);
    }
    const nutGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.07, 6);
    nutGeo.rotateZ(Math.PI / 2);
    const nut = new THREE.Mesh(nutGeo, caliperMat);
    nut.position.x = side * WW * 0.38;
    spinGroup.add(nut);
    // brake disc (spins) with emissive heat glow
    const discMat = new THREE.MeshStandardMaterial({
      color: 0x9aa0a6, roughness: 0.35, metalness: 0.9, emissive: 0xff4400, emissiveIntensity: 0,
    });
    const discGeo = new THREE.CylinderGeometry(R * 0.56, R * 0.56, 0.04, 22);
    discGeo.rotateZ(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.x = -side * WW * 0.18;
    spinGroup.add(disc);
    // caliper (does not spin)
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.17, 0.13), caliperMat);
    caliper.position.set(-side * WW * 0.18, R * 0.28, R * 0.38);
    steerGroup.add(caliper);
    group.add(steerGroup);
    wheels.push({ steerGroup, spinGroup, discMat, front: wl.front, side, attachLocal: { x: wl.x, y: -0.10, z: wl.z } });
  }

  group.traverse((o) => { if (o.isMesh && o.castShadow === undefined) o.castShadow = true; });

  const api = {
    group, wheels, steeringWheel, gearLever, hbLever, flame, flameLight,
    wipers, spots, headLensMat, tailMat, dashLights,
    paintMats: [paint], basePaint: new THREE.Color(carDef.colors.paint), snowMat, snowMeshes,
    shiftPulse: 0,
    update(dt, state, opts = {}) {
      const t = opts.time || 0;
      for (let i = 0; i < wheels.length; i++) {
        const w = wheels[i];
        const ws = state.wheels[i];
        if (ws) {
          w.steerGroup.position.set(
            w.attachLocal.x,
            w.attachLocal.y - (ws.centerDist || 0.5),
            w.attachLocal.z,
          );
          w.spinGroup.rotation.x = -ws.spinAngle;
          const glow = Math.max(0, (ws.brakeTemp || 0) - 0.22) * 4.5;
          w.discMat.emissiveIntensity = glow;
        }
        if (w.front) w.steerGroup.rotation.y = -state.steerAngle;
      }
      steeringWheel.rotation.z = -state.steerAngle * 2.4;
      // gear lever flick on shifts
      api.shiftPulse = Math.max(0, api.shiftPulse - dt * 3.2);
      gearLever.rotation.x = -0.55 * Math.sin(api.shiftPulse * Math.PI);
      hbLever.rotation.x = state.handbrake ? -0.5 : 0;
      // dash shift lights
      const rpmFrac = (state.rpm - carDef.idleRpm) / (carDef.redline - carDef.idleRpm);
      const lightCols = [0x22ff44, 0x22ff44, 0xffcc00, 0xff2200, 0x2255ff];
      dashLights.forEach((lm, i) => {
        const on = rpmFrac > 0.62 + i * 0.075;
        lm.emissive.setHex(lightCols[i]);
        lm.emissiveIntensity = on ? (state.limiter && i === 4 ? (Math.sin(t * 30) > 0 ? 4 : 0.4) : 2.6) : 0;
      });
      // exhaust flame
      const flameVal = opts.flame || 0;
      if (flameVal > 0.02) {
        flame.visible = true;
        const flick = 0.75 + Math.random() * 0.5;
        flame.scale.set(1, 1, flameVal * flick * 1.6);
        flame.rotation.x = (Math.random() - 0.5) * 0.25;
        flameLight.intensity = 14 * flameVal;
      } else {
        flame.visible = false;
        flameLight.intensity = 0;
      }
      // lights
      const lightsOn = !!opts.lightsOn;
      const targetI = lightsOn ? 300 : 0;
      for (const s of spots) s.intensity += (targetI - s.intensity) * Math.min(1, dt * 8);
      headLensMat.emissiveIntensity = lightsOn ? 3.2 : 0.35;
      tailMat.emissiveIntensity = state.brake > 0.05 || state.handbrake ? 3.4 : 0.55;
      // accumulated snow (builds up while snowing & slow, blows off at speed)
      const snowAmt = Math.min(1, Math.max(0, opts.snowAmount || 0));
      snowMat.opacity = snowAmt * 0.96;
      for (const m of snowMeshes) {
        m.visible = snowAmt > 0.03;
        m.scale.y = 0.35 + snowAmt * 1.3;
      }
      // wipers
      for (const w of wipers) {
        if (opts.wipersOn) {
          w.pivot.rotation.z = w.side * 0.5 + Math.sin(t * 3.4) * 0.85 * w.side;
        } else {
          w.pivot.rotation.z = w.side * 0.5;
        }
      }
    },
  };
  return api;
}
