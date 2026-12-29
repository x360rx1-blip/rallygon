// RALLYGON particle systems: pooled dust/gravel/snow/mud spray behind tyres + Wales rain volume.
import * as THREE from 'three';

const VERT = `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (240.0 / max(1.0, -mv.z));
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  float a = smoothstep(0.5, 0.08, d) * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor, a);
}`;

export class SpraySystem {
  constructor(scene, capacity = 2600) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.alphas = new Float32Array(capacity);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);      // remaining seconds
    this.maxLife = new Float32Array(capacity);
    this.grow = new Float32Array(capacity);
    this.baseAlpha = new Float32Array(capacity);
    this.head = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    for (let i = 0; i < capacity; i++) { this.positions[i * 3 + 1] = -999; this.alphas[i] = 0; }
  }

  spawn(x, y, z, vx, vy, vz, life, size, grow, r, g, b, alpha) {
    const i = this.head;
    this.head = (this.head + 1) % this.capacity;
    const i3 = i * 3;
    this.positions[i3] = x; this.positions[i3 + 1] = y; this.positions[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.colors[i3] = r; this.colors[i3 + 1] = g; this.colors[i3 + 2] = b;
    this.life[i] = this.maxLife[i] = life;
    this.sizes[i] = size;
    this.grow[i] = grow;
    this.baseAlpha[i] = alpha;
    this.alphas[i] = alpha;
  }

  update(dt) {
    const cap = this.capacity;
    for (let i = 0; i < cap; i++) {
      if (this.life[i] <= 0) { this.alphas[i] = 0; continue; }
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0) { this.alphas[i] = 0; this.positions[i3 + 1] = -999; continue; }
      // gentle gravity, stronger drag so plumes billow instead of raining down
      this.vel[i3 + 1] -= 2.2 * dt;
      const drag = Math.max(0, 1 - 1.6 * dt);
      this.vel[i3] *= drag; this.vel[i3 + 2] *= drag;
      this.vel[i3 + 1] *= Math.max(0, 1 - 0.9 * dt);
      this.positions[i3] += this.vel[i3] * dt;
      this.positions[i3 + 1] += this.vel[i3 + 1] * dt;
      this.positions[i3 + 2] += this.vel[i3 + 2] * dt;
      this.sizes[i] += this.grow[i] * dt;
      const f = this.life[i] / this.maxLife[i];
      this.alphas[i] = this.baseAlpha[i] * Math.min(1, f * 2.2) * Math.min(1, (1 - f) * 8 + 0.25);
    }
    const geo = this.points.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }

  dispose(scene) {
    scene.remove(this.points);
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

// Surface spray parameters keyed by tyre surface
export const SPRAY = {
  gravel: { color: [0.62, 0.52, 0.38], alpha: 0.32, size: 14, grow: 55, up: 2.4, back: 5.5, life: 1.1 },
  tarmac: { color: [0.42, 0.42, 0.44], alpha: 0.20, size: 10, grow: 40, up: 1.2, back: 3.0, life: 0.8 },
  mud: { color: [0.36, 0.27, 0.17], alpha: 0.5, size: 16, grow: 42, up: 3.2, back: 6.5, life: 1.3 },
  ice: { color: [0.85, 0.92, 0.97], alpha: 0.3, size: 10, grow: 34, up: 1.6, back: 3.5, life: 0.9 },
  offroad: { color: [0.5, 0.48, 0.36], alpha: 0.3, size: 13, grow: 48, up: 2.2, back: 5.0, life: 1.0 },
  puddle: { color: [0.75, 0.82, 0.88], alpha: 0.55, size: 12, grow: 30, up: 4.2, back: 7.0, life: 0.7 },
  snow: { color: [0.94, 0.96, 1.0], alpha: 0.45, size: 15, grow: 60, up: 3.0, back: 6.0, life: 1.1 },
};

export class RainSystem {
  constructor(scene, count = 1600) {
    this.count = count;
    this.positions = new Float32Array(count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xc6d4de, size: 0.14, transparent: true, opacity: 0.55,
      depthWrite: false, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.box = 46;
    this.height = 26;
    for (let i = 0; i < count; i++) this._reset(i, Math.random() * this.height, true);
    scene.add(this.points);
    this.enabled = true;
  }

  _reset(i, y, anywhere = false) {
    const i3 = i * 3;
    this.positions[i3] = (Math.random() - 0.5) * this.box;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = (Math.random() - 0.5) * this.box;
    if (!anywhere) { /* local coords re-centred each frame anyway */ }
  }

  setEnabled(on) {
    this.enabled = on;
    this.points.visible = on;
  }

  update(dt, focusPos) {
    if (!this.enabled) return;
    const fall = 26;
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      this.positions[i3 + 1] -= fall * dt;
      this.positions[i3] += 2.5 * dt; // light wind slant
      if (this.positions[i3 + 1] < 0) {
        this.positions[i3 + 1] = this.height;
        this.positions[i3] = (Math.random() - 0.5) * this.box;
        this.positions[i3 + 2] = (Math.random() - 0.5) * this.box;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.position.set(focusPos.x, focusPos.y, focusPos.z);
  }

  dispose(scene) {
    scene.remove(this.points);
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

/** Gentle snowfall volume around the camera (Monte Carlo heights / forced snow weather). */
export class SnowSystem {
  constructor(scene, count = 1300) {
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.vel = new Float32Array(count);       // fall speed per flake
    this.phase = new Float32Array(count);     // sway phase
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffffff, size: 0.32, transparent: true, opacity: 0.85,
      depthWrite: false, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.box = 52;
    this.height = 30;
    for (let i = 0; i < count; i++) {
      this._reset(i, Math.random() * this.height);
      this.vel[i] = 1.1 + Math.random() * 1.3;
      this.phase[i] = Math.random() * Math.PI * 2;
    }
    scene.add(this.points);
    this.enabled = true;
    this.intensity = 1;
  }

  _reset(i, y) {
    const i3 = i * 3;
    this.positions[i3] = (Math.random() - 0.5) * this.box;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = (Math.random() - 0.5) * this.box;
  }

  setEnabled(on, intensity = 1) {
    this.enabled = on;
    this.intensity = intensity;
    this.points.visible = on;
    // thin the visible fall by parking extra flakes far underground
    const keep = Math.floor(this.count * (on ? intensity : 0));
    this.keep = keep;
  }

  update(dt, focusPos, tNow) {
    if (!this.enabled) return;
    const keep = this.keep ?? this.count;
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      if (i >= keep) { this.positions[i3 + 1] = -999; continue; }
      this.positions[i3 + 1] -= this.vel[i] * dt;
      this.positions[i3] += Math.sin(tNow * 0.9 + this.phase[i]) * dt * 0.9 + dt * 0.6;
      this.positions[i3 + 2] += Math.cos(tNow * 0.7 + this.phase[i]) * dt * 0.7;
      if (this.positions[i3 + 1] < 0) {
        this.positions[i3 + 1] = this.height;
        this.positions[i3] = (Math.random() - 0.5) * this.box;
        this.positions[i3 + 2] = (Math.random() - 0.5) * this.box;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.position.set(focusPos.x, focusPos.y, focusPos.z);
  }

  dispose(scene) {
    scene.remove(this.points);
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
