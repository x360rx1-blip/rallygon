// RALLYGON stage scenery: terrain, road ribbon, ice/puddles, guardrails, forests, sky and lighting.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, smoothstep, lerp } from './TrackData.js';
import { makeBannerTexture } from '../core/AssetLoader.js';

function seededRand(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const _c = new THREE.Color();

function ribbonGeometry(track, sStart, sEnd, halfW, lateralCenter, yOffset, vScale = 7, uvMode = 'road') {
  const step = 2.6;
  const rows = Math.max(2, Math.ceil((sEnd - sStart) / step) + 1);
  const positions = [], uvs = [], indices = [];
  for (let i = 0; i < rows; i++) {
    const s = Math.min(sEnd, sStart + i * step);
    const f = track.frameAtS(s);
    for (const sideSign of [-1, 1]) {
      const lat = lateralCenter + sideSign * halfW;
      const px = f.pos.x + f.side.x * lat;
      const pz = f.pos.z + f.side.z * lat;
      const py = f.pos.y + yOffset;
      positions.push(px, py, pz);
      if (uvMode === 'road') uvs.push(sideSign < 0 ? 0 : 1, s / vScale);
      else uvs.push(0, 0, 1, 0);
    }
    if (i > 0) {
      const a = (i - 1) * 2, b = a + 1, cIdx = i * 2, d = cIdx + 1;
      indices.push(a, b, cIdx, b, d, cIdx);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildTerrain(track, stage, textures) {
  const b = track.bounds;
  const segSize = 5;
  const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
  const segX = Math.min(320, Math.max(48, Math.round(w / segSize)));
  const segZ = Math.min(520, Math.max(48, Math.round(d / segSize)));
  const geo = new THREE.PlaneGeometry(w, d, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const centerX = (b.minX + b.maxX) / 2, centerZ = (b.minZ + b.maxZ) / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + centerX;
    const z = pos.getZ(i) + centerZ;
    pos.setY(i, track.heightAt(x, z));
    pos.setX(i, x);
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  const norm = geo.attributes.normal;

  const pal = stage.palette;
  const cGrass = new THREE.Color(pal.grass), cGrassDark = new THREE.Color(pal.grassDark);
  const cRock = new THREE.Color(pal.rock), cDirt = new THREE.Color(pal.dirt);
  const cSnow = new THREE.Color(0xeef2f5);
  const grassTex = (textures && textures.grass && textures.grass.map) ? textures.grass : null;
  const cWhite = new THREE.Color(0xffffff);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = fbm(x * 0.02, z * 0.02, track.seed + 31, 3);
    _c.lerpColors(cGrassDark, cGrass, n);
    _c.lerp(cDirt, smoothstep(0.55, 0.8, fbm(x * 0.05 + 9, z * 0.05 - 4, track.seed + 47, 2)) * 0.35);
    const slope = 1 - norm.getY(i);
    _c.lerp(cRock, smoothstep(0.22, 0.45, slope));
    if (pal.snowLine < 900) _c.lerp(cSnow, smoothstep(pal.snowLine, pal.snowLine + 45, y) * (1 - smoothstep(0.3, 0.55, slope)));
    if (grassTex) _c.lerp(cWhite, 0.6); // photo grass multiplies vertex colour: keep it bright
    colors[i * 3] = _c.r; colors[i * 3 + 1] = _c.g; colors[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.97, metalness: 0.0,
    ...(grassTex ? { map: grassTex.map, normalMap: grassTex.normalMap, normalScale: new THREE.Vector2(0.55, 0.55) } : {}),
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function buildRoad(track, stage, textures) {
  const group = new THREE.Group();
  const texKey = stage.surface === 'tarmac' ? 'asphalt' : stage.surface === 'mud' ? 'mud' : 'gravel';
  const tex = textures[texKey];

  // shoulder (visible gravel/dirt strip under the road edges)
  const shoulderGeo = ribbonGeometry(track, 0, track.length, track.halfWidth + 2.6, 0, 0.03);
  const shoulderPhoto =
    stage.surface === 'mud' && textures.dirt ? textures.dirt :
    stage.surface === 'tarmac' && textures.rockyGround && textures.rockyGround.map ? textures.rockyGround.map :
    textures.sand ? textures.sand : null;
  const shoulderMat = new THREE.MeshStandardMaterial({
    map: shoulderPhoto || textures.gravel.map,
    ...(shoulderPhoto && textures.rockyGround && shoulderPhoto === textures.rockyGround.map
      ? { normalMap: textures.rockyGround.normalMap, roughnessMap: textures.rockyGround.roughnessMap }
      : {}),
    ...(!shoulderPhoto ? { bumpMap: textures.gravel.bump, bumpScale: 0.4 } : {}),
    color: stage.surface === 'mud' ? 0x9a8468 : 0xb8a888, roughness: 1.0,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  const shoulder = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulder.receiveShadow = true;
  group.add(shoulder);

  // driving surface
  const roadGeo = ribbonGeometry(track, 0, track.length, track.halfWidth, 0, 0.07);
  const photoAsphalt = (stage.surface === 'tarmac' && textures.asphaltPhoto && textures.asphaltPhoto.map)
    ? textures.asphaltPhoto : null;
  const roadMat = new THREE.MeshStandardMaterial({
    map: photoAsphalt ? photoAsphalt.map : tex.map,
    bumpMap: tex.bump, bumpScale: photoAsphalt ? 0.08 : (stage.surface === 'tarmac' ? 0.15 : 0.5),
    ...(photoAsphalt && photoAsphalt.roughnessMap ? { roughnessMap: photoAsphalt.roughnessMap } : {}),
    roughness: stage.surface === 'tarmac' ? 0.82 : stage.surface === 'mud' ? 0.62 : 0.98,
    metalness: 0.0, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2,
  });
  if (stage.surface === 'mud') roadMat.envMapIntensity = 0.7;
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.receiveShadow = true;
  group.add(road);

  // ice patches (Monte Carlo)
  for (const r of stage.iceRanges || []) {
    const s0 = r.s0 * track.length, s1 = r.s1 * track.length;
    const iceGeo = ribbonGeometry(track, s0, s1, track.halfWidth * 0.82, 0, 0.105);
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0xc7e4ef, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.82,
      envMapIntensity: 1.6, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 3,
    });
    const ice = new THREE.Mesh(iceGeo, iceMat);
    ice.receiveShadow = true;
    group.add(ice);
  }

  // puddles (Wales)
  const rand = seededRand(track.seed + 900);
  for (const r of stage.puddleRanges || []) {
    for (let k = 0; k < 3; k++) {
      const f = lerp(r.s0, r.s1, rand());
      const s = f * track.length;
      const lat = (rand() - 0.5) * (track.halfWidth - 1.2) * 2;
      const frame = track.frameAtS(s, lat);
      const puddleMat = new THREE.MeshStandardMaterial({
        color: 0x39454c, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.94,
        envMapIntensity: 2.0, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4,
      });
      const pg = new THREE.CircleGeometry(1, 22);
      const puddle = new THREE.Mesh(pg, puddleMat);
      puddle.rotation.order = 'YXZ';
      puddle.rotation.x = -Math.PI / 2;
      puddle.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z);
      puddle.scale.set(1.3 + rand() * 1.4, 2.6 + rand() * 2.4, 1);
      puddle.position.set(frame.pos.x, frame.pos.y + 0.10, frame.pos.z);
      puddle.receiveShadow = true;
      group.add(puddle);
    }
  }
  return group;
}

function buildStartArea(track, stage, textures, colliders) {
  const group = new THREE.Group();
  const frame = track.frameAtS(6);
  const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);

  // checkered start line
  const lineMat = new THREE.MeshStandardMaterial({
    map: textures.checker, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: 5, polygonOffsetUnits: 5,
  });
  const line = new THREE.Mesh(new THREE.PlaneGeometry(track.halfWidth * 2, 3.2), lineMat);
  line.rotation.order = 'YXZ';
  line.rotation.x = -Math.PI / 2;
  line.rotation.y = yaw;
  line.position.copy(frame.pos).y += 0.12;
  line.receiveShadow = true;
  group.add(line);

  // gantry
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2e3238, roughness: 0.5, metalness: 0.7 });
  const bannerMat = new THREE.MeshStandardMaterial({ map: makeBannerTexture('RALLYGON'), roughness: 0.6, side: THREE.DoubleSide });
  const gantry = new THREE.Group();
  for (const sgn of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 5.4, 10), poleMat);
    pole.position.set(sgn * (track.halfWidth + 0.9), 2.7, 0);
    pole.castShadow = true;
    gantry.add(pole);
    colliders.push({ type: 'sphere', x: frame.pos.x + frame.side.x * sgn * (track.halfWidth + 0.9), y: frame.pos.y + 1.2, z: frame.pos.z + frame.side.z * sgn * (track.halfWidth + 0.9), r: 0.5 });
  }
  const banner = new THREE.Mesh(new THREE.BoxGeometry((track.halfWidth + 0.9) * 2, 0.95, 0.12), bannerMat);
  banner.position.y = 5.0;
  banner.castShadow = true;
  gantry.add(banner);
  gantry.position.copy(frame.pos);
  gantry.rotation.y = yaw + Math.PI / 2;
  group.add(gantry);

  // finish line near the end
  const fFrame = track.frameAtS(track.length - 8);
  const fLine = new THREE.Mesh(new THREE.PlaneGeometry(track.halfWidth * 2, 3.0), lineMat.clone());
  fLine.rotation.order = 'YXZ';
  fLine.rotation.x = -Math.PI / 2;
  fLine.rotation.y = Math.atan2(fFrame.tangent.x, fFrame.tangent.z);
  fLine.position.copy(fFrame.pos); fLine.position.y += 0.12;
  fLine.receiveShadow = true;
  group.add(fLine);
  return group;
}

function buildGuardrails(track, colliders) {
  const group = new THREE.Group();
  const step = 8;
  const railMat = new THREE.MeshStandardMaterial({ color: 0xb9c0c7, roughness: 0.35, metalness: 0.85 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x6d747c, roughness: 0.6, metalness: 0.6 });

  for (const sideSign of [-1, 1]) {
    const lat = sideSign * (track.halfWidth + 1.3);
    // continuous rail band
    const rows = Math.ceil(track.length / step) + 1;
    const positions = [], indices = [];
    const postMats = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < rows; i++) {
      const s = Math.min(track.length - 1, i * step);
      const f = track.frameAtS(s, lat);
      const gy = track.heightAt(f.pos.x, f.pos.z);
      positions.push(f.pos.x, gy + 0.52, f.pos.z, f.pos.x, gy + 0.92, f.pos.z);
      if (i > 0) {
        const a = (i - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      dummy.position.set(f.pos.x, gy + 0.35, f.pos.z);
      dummy.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
      dummy.updateMatrix();
      postMats.push(dummy.matrix.clone());
      colliders.push({ type: 'sphere', x: f.pos.x, y: gy + 0.7, z: f.pos.z, r: 0.6 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const rail = new THREE.Mesh(geo, railMat);
    rail.castShadow = false;
    rail.receiveShadow = true;
    group.add(rail);

    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.95, 0.12), postMat, postMats.length);
    postMats.forEach((m, i) => posts.setMatrixAt(i, m));
    group.add(posts);
  }
  return group;
}

function buildMarkerPosts(track) {
  const group = new THREE.Group();
  const step = 18;
  const count = Math.floor(track.length / step);
  const postGeo = new THREE.BoxGeometry(0.1, 0.95, 0.1);
  const capGeo = new THREE.BoxGeometry(0.16, 0.22, 0.16);
  const postMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e4, roughness: 0.7 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xc8101e, roughness: 0.6 });
  const posts = new THREE.InstancedMesh(postGeo, postMat, count);
  const caps = new THREE.InstancedMesh(capGeo, capMat, count);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let s = 12; s < track.length - 10 && idx < count; s += step) {
    const sideSign = idx % 2 === 0 ? -1 : 1;
    const f = track.frameAtS(s, sideSign * (track.halfWidth + 1.7));
    const gy = track.heightAt(f.pos.x, f.pos.z);
    dummy.position.set(f.pos.x, gy + 0.47, f.pos.z);
    dummy.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
    dummy.updateMatrix();
    posts.setMatrixAt(idx, dummy.matrix);
    dummy.position.y = gy + 0.92;
    dummy.updateMatrix();
    caps.setMatrixAt(idx, dummy.matrix);
    idx++;
  }
  posts.count = caps.count = idx;
  group.add(posts, caps);
  return group;
}

function buildHayBales(track, colliders) {
  const group = new THREE.Group();
  const spots = [];
  for (const note of track.notes) {
    if (note.kind === 'corner' || note.kind === 'hairpin') {
      const outer = note.side === 'L' ? 1 : -1;
      spots.push({ s: note.peakS + 6, lat: outer * (track.halfWidth + 2.4) });
      spots.push({ s: note.peakS - 4, lat: outer * (track.halfWidth + 2.2) });
    }
  }
  if (spots.length === 0) return group;
  const geo = new THREE.CylinderGeometry(0.78, 0.78, 1.15, 14);
  geo.rotateZ(Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: 0xc2a35a, roughness: 1 });
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const dummy = new THREE.Object3D();
  const rand = seededRand(track.seed + 55);
  spots.forEach((sp, i) => {
    const f = track.frameAtS(Math.min(track.length - 5, Math.max(5, sp.s)), sp.lat);
    const gy = track.heightAt(f.pos.x, f.pos.z);
    dummy.position.set(f.pos.x, gy + 0.78, f.pos.z);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    colliders.push({ type: 'sphere', x: f.pos.x, y: gy + 0.8, z: f.pos.z, r: 0.9 });
  });
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

function treeGeometries(stage) {
  const trunk = new THREE.CylinderGeometry(0.13, 0.22, 3.2, 6);
  trunk.translate(0, 1.6, 0);
  const c1 = new THREE.ConeGeometry(1.7, 3.4, 8); c1.translate(0, 3.9, 0);
  const c2 = new THREE.ConeGeometry(1.25, 2.8, 8); c2.translate(0, 5.6, 0);
  const c3 = new THREE.ConeGeometry(0.75, 2.0, 8); c3.translate(0, 7.1, 0);
  const foliage = mergeGeometries([c1, c2, c3]);
  return { trunk, foliage };
}

function scatterPositions(track, count, rand, minDistFromRoad) {
  const b = track.bounds;
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 14) {
    const x = lerp(b.minX, b.maxX, rand());
    const z = lerp(b.minZ, b.maxZ, rand());
    const proj = track.project(x, z);
    if (proj.dist < minDistFromRoad) continue;
    out.push({ x, z, dist: proj.dist, y: track.heightAt(x, z) });
  }
  return out;
}

function buildVegetation(track, stage, colliders, textures) {
  const group = new THREE.Group();
  const rand = seededRand(track.seed + 777);
  const pal = stage.palette;
  const { trunk, foliage } = treeGeometries(stage);
  const spots = scatterPositions(track, stage.vegetation.count, rand, track.halfWidth + 7);
  const treeTex = textures && textures.tree;

  const trunkMat = new THREE.MeshStandardMaterial({ color: pal.trunk, roughness: 1 });
  const trunks = new THREE.InstancedMesh(trunk, trunkMat, spots.length);
  const dummy = new THREE.Object3D();
  const cA = new THREE.Color(pal.foliage), cB = new THREE.Color(pal.foliage2);
  const transforms = [];
  spots.forEach((sp, i) => {
    const sc = 0.8 + rand() * 0.9;
    const rotY = rand() * Math.PI * 2;
    const tint = rand();
    dummy.position.set(sp.x, sp.y - 0.15, sp.z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    transforms.push({ matrix: dummy.matrix.clone(), sc, tint, near: sp.dist < 75 });
    if (sp.dist < 42) {
      colliders.push({ type: 'box', x: sp.x, y: sp.y + 1.6, z: sp.z, hx: 0.42 * sc, hy: 1.9 * sc, hz: 0.42 * sc, yaw: rotY });
    }
  });
  trunks.castShadow = true;
  group.add(trunks);

  // Far forest: instanced cone pines (cheap at distance).
  const coneIdx = [];
  transforms.forEach((t, i) => { if (!treeTex || !t.near) coneIdx.push(i); });
  if (coneIdx.length) {
    const folMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    const crowns = new THREE.InstancedMesh(foliage, folMat, coneIdx.length);
    coneIdx.forEach((srcIdx, k) => {
      crowns.setMatrixAt(k, transforms[srcIdx].matrix);
      _c.lerpColors(cA, cB, transforms[srcIdx].tint);
      crowns.setColorAt(k, _c);
    });
    crowns.castShadow = crowns.receiveShadow = true;
    group.add(crowns);
  }

  // Near/mid trees: crossed planes with the photographic tree texture
  // (assets/textures/tree.png, BabylonJS/Assets CC BY — see ASSETS.md).
  if (treeTex) {
    const photoIdx = [];
    transforms.forEach((t, i) => { if (t.near) photoIdx.push(i); });
    if (photoIdx.length) {
      const p1 = new THREE.PlaneGeometry(6.6, 8.6);
      p1.translate(0, 5.0, 0);
      const p2 = p1.clone();
      p2.rotateY(Math.PI / 2);
      const photoGeo = mergeGeometries([p1, p2]);
      const photoMat = new THREE.MeshStandardMaterial({
        map: treeTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, metalness: 0,
      });
      const photos = new THREE.InstancedMesh(photoGeo, photoMat, photoIdx.length);
      photos.customDepthMaterial = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking, map: treeTex, alphaTest: 0.42,
      });
      const cWhite = new THREE.Color(0xffffff);
      photoIdx.forEach((srcIdx, k) => {
        photos.setMatrixAt(k, transforms[srcIdx].matrix);
        _c.copy(cWhite).multiplyScalar(0.82 + transforms[srcIdx].tint * 0.18).lerp(cB, 0.15);
        photos.setColorAt(k, _c);
      });
      photos.castShadow = photos.receiveShadow = true;
      group.add(photos);
    }
  }

  // bushes
  const bushSpots = scatterPositions(track, stage.vegetation.bushCount, rand, track.halfWidth + 3.5);
  const bushGeo = new THREE.SphereGeometry(1, 7, 5);
  bushGeo.scale(1, 0.62, 1);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushSpots.length);
  bushSpots.forEach((sp, i) => {
    const sc = 0.6 + rand() * 1.3;
    dummy.position.set(sp.x, sp.y + 0.35 * sc, sp.z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.7 + rand() * 0.4), sc);
    dummy.updateMatrix();
    bushes.setMatrixAt(i, dummy.matrix);
    _c.lerpColors(cA, cB, rand()).multiplyScalar(0.8);
    bushes.setColorAt(i, _c);
  });
  bushes.castShadow = true;
  group.add(bushes);

  // rocks
  const rockCount = stage.id === 'monte' ? 130 : 70;
  const rockSpots = scatterPositions(track, rockCount, rand, track.halfWidth + 3);
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockTex = textures && textures.rock && textures.rock.map ? textures.rock : null;
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.95, flatShading: true,
    ...(rockTex ? { map: rockTex.map, normalMap: rockTex.normalMap } : {}),
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockSpots.length);
  const cRockA = new THREE.Color(pal.rock), cRockB = new THREE.Color(0x5d574c);
  rockSpots.forEach((sp, i) => {
    const sc = 0.5 + rand() * 2.4;
    dummy.position.set(sp.x, sp.y + sc * 0.3, sp.z);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.set(sc, sc * (0.6 + rand() * 0.5), sc);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    _c.lerpColors(cRockA, cRockB, rand());
    rocks.setColorAt(i, _c);
    if (sc > 1.1 && sp.dist < 34) colliders.push({ type: 'sphere', x: sp.x, y: sp.y + sc * 0.5, z: sp.z, r: sc * 0.85 });
  });
  rocks.castShadow = rocks.receiveShadow = true;
  group.add(rocks);
  return group;
}

function buildBuildings(track, colliders) {
  const group = new THREE.Group();
  const rand = seededRand(track.seed + 1212);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe6d9c3, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x7a4a38, roughness: 0.9 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9a9184, roughness: 0.95 });
  const placements = [0.02, 0.05, 0.09, 0.30, 0.55, 0.8];
  placements.forEach((f, i) => {
    const lat = (i % 2 === 0 ? -1 : 1) * (track.halfWidth + 10 + rand() * 9);
    const frame = track.frameAtS(f * track.length, lat);
    const gy = track.heightAt(frame.pos.x, frame.pos.z);
    const house = new THREE.Group();
    const w = 6 + rand() * 3, hgt = 3.4 + rand() * 1.6, dep = 5 + rand() * 2;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, dep), i % 2 ? stoneMat : wallMat);
    walls.position.y = hgt / 2;
    walls.castShadow = walls.receiveShadow = true;
    house.add(walls);
    for (const sgn of [-1, 1]) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.16, dep + 0.7), roofMat);
      slab.position.set(sgn * w * 0.24, hgt + 0.85, 0);
      slab.rotation.z = -sgn * 0.72;
      slab.castShadow = true;
      house.add(slab);
    }
    house.position.set(frame.pos.x, gy - 0.2, frame.pos.z);
    house.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z) + (rand() - 0.5) * 0.6;
    group.add(house);
    colliders.push({ type: 'box', x: frame.pos.x, y: gy + hgt / 2, z: frame.pos.z, hx: w / 2, hy: hgt / 2 + 0.6, hz: dep / 2, yaw: house.rotation.y });
  });
  return group;
}

function buildSunShafts(track) {
  const group = new THREE.Group();
  const rand = seededRand(track.seed + 3131);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfff0b8, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  const shafts = [];
  for (let i = 0; i < 16; i++) {
    const s = rand() * track.length * 0.95 + 20;
    const lat = (rand() - 0.5) * 60;
    const f = track.frameAtS(s, lat);
    const shaft = new THREE.Group();
    const w = 2 + rand() * 3.5;
    for (const ry of [0, Math.PI / 2]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, 34), mat);
      plane.rotation.y = ry;
      shaft.add(plane);
    }
    shaft.position.set(f.pos.x, f.pos.y + 13, f.pos.z);
    shaft.rotation.z = 0.42;
    shaft.rotation.y = rand() * Math.PI;
    group.add(shaft);
    shafts.push(shaft);
  }
  group.userData.shafts = shafts;
  group.userData.mat = mat;
  return group;
}

export function buildSky(track, stage) {
  const pal = stage.palette;
  const sunDir = new THREE.Vector3(
    Math.cos(pal.sunAzimuth) * Math.cos(pal.sunElevation),
    Math.sin(pal.sunElevation),
    Math.sin(pal.sunAzimuth) * Math.cos(pal.sunElevation),
  ).normalize();
  const uniforms = {
    topColor: { value: new THREE.Color(pal.skyTop) },
    horizonColor: { value: new THREE.Color(pal.skyHorizon) },
    sunColor: { value: new THREE.Color(pal.sunColor) },
    sunDirection: { value: sunDir },
    groundColor: { value: new THREE.Color(pal.fogColor).multiplyScalar(0.8) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 sunColor;
      uniform vec3 sunDirection; uniform vec3 groundColor;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -1.0, 1.0);
        vec3 col = h >= 0.0
          ? mix(horizonColor, topColor, pow(h, 0.55))
          : mix(horizonColor, groundColor, pow(-h, 0.6));
        float sunAmt = max(dot(d, sunDirection), 0.0);
        col += sunColor * (pow(sunAmt, 220.0) * 1.4 + pow(sunAmt, 8.0) * 0.22);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3200, 28, 14), mat);
  const c = track.bounds;
  dome.position.set((c.minX + c.maxX) / 2, 0, (c.minZ + c.maxZ) / 2);
  dome.frustumCulled = false;
  return { dome, sunDir };
}

export function buildStage(track, assets) {
  const stage = track.stage;
  const group = new THREE.Group();
  const colliders = [];
  const updaters = [];

  group.add(buildTerrain(track, stage, assets.textures));
  group.add(buildRoad(track, stage, assets.textures));
  group.add(buildStartArea(track, stage, assets.textures, colliders));
  if (stage.features3d.guardrail) group.add(buildGuardrails(track, colliders));
  if (stage.features3d.markerPosts) group.add(buildMarkerPosts(track));
  if (stage.features3d.hayBales && stage.id !== 'monte') group.add(buildHayBales(track, colliders));
  group.add(buildVegetation(track, stage, colliders, assets.textures));
  if (stage.features3d.buildings) group.add(buildBuildings(track, colliders));

  let shaftsGroup = null;
  if (stage.features3d.sunShafts) {
    shaftsGroup = buildSunShafts(track);
    group.add(shaftsGroup);
    updaters.push((t) => {
      if (shaftsGroup.userData.mat) {
        shaftsGroup.userData.mat.opacity = 0.05 + Math.sin(t * 0.4) * 0.015;
      }
    });
  }

  const { dome, sunDir } = buildSky(track, stage);
  group.add(dome);

  const sun = new THREE.DirectionalLight(stage.palette.sunColor, stage.palette.sunIntensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -75; sun.shadow.camera.right = 75;
  sun.shadow.camera.top = 75; sun.shadow.camera.bottom = -75;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 420;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 1.2;
  sun.userData.dir = sunDir;
  group.add(sun);
  group.add(sun.target);

  const hemi = new THREE.HemisphereLight(stage.palette.hemiSky, stage.palette.hemiGround, stage.surface === 'mud' ? 0.85 : 0.65);
  group.add(hemi);

  // Real GLB showcase vehicles parked by the start arch (assets/models/, see ASSETS.md):
  // Ferrari, Babylon demo car, Cesium milk truck.
  const parkedList = (assets.parkedCars && assets.parkedCars.length)
    ? assets.parkedCars
    : (assets.parkedCar ? [assets.parkedCar] : []);
  const slots = [
    { s: 16, side: 1, len: 4.5 },
    { s: 25, side: -1, len: 4.5 },
    { s: 34, side: 1, len: 6.2 },
  ];
  parkedList.slice(0, slots.length).forEach((model, idx) => {
    try {
      const car = model.clone(true);
      const box = new THREE.Box3().setFromObject(car);
      const size = new THREE.Vector3(); box.getSize(size);
      const longest = Math.max(size.x, size.z) || 1;
      const scale = slots[idx].len / longest;
      car.scale.setScalar(scale);
      car.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      const lat = (track.halfWidth + 6.5) * slots[idx].side;
      const f = track.frameAtS(slots[idx].s, lat);
      const gy = track.heightAt(f.pos.x, f.pos.z);
      const center = new THREE.Vector3(); box.getCenter(center);
      car.position.set(f.pos.x - center.x * scale, gy - box.min.y * scale, f.pos.z - center.z * scale);
      // align the model's long axis with the road tangent, nose toward the road
      car.rotation.y = size.x > size.z
        ? Math.atan2(-f.tangent.z, f.tangent.x)
        : Math.atan2(f.tangent.x, f.tangent.z);
      if (slots[idx].side < 0) car.rotation.y += Math.PI;
      group.add(car);
    } catch (e) { /* decorative only */ }
  });

  return {
    group, colliders, sun, sunDir, hemi, updaters,
    update(t) { for (const u of updaters) u(t); },
  };
}

export function disposeObject(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m.dispose();
    }
  });
}
