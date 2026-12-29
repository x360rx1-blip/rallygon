// RALLYGON persistent skidmarks: ring-buffer of instanced quads laid down by slipping tyres.
import * as THREE from 'three';

export class SkidmarkSystem {
  constructor(scene, capacity = 1800) {
    this.capacity = capacity;
    this.index = 0;
    this.filled = 0;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x141210, roughness: 1, transparent: true, opacity: 0.62,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this.lastByWheel = [null, null, null, null];
  }

  addMark(wheelIndex, x, y, z, yaw, width, length) {
    const last = this.lastByWheel[wheelIndex];
    if (last) {
      const dx = x - last.x, dz = z - last.z;
      if (dx * dx + dz * dz < 0.55 * 0.55) return;
    }
    this.lastByWheel[wheelIndex] = { x, z };
    this._e.set(0, yaw, 0);
    this._q.setFromEuler(this._e);
    this._p.set(x, y + 0.045, z);
    this._s.set(width, 1, length);
    this._m.compose(this._p, this._q, this._s);
    const slot = this.index;
    this.mesh.setMatrixAt(slot, this._m);
    this.index = (this.index + 1) % this.capacity;
    this.filled = Math.min(this.capacity, this.filled + 1);
    this.mesh.count = this.filled;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  reset() {
    this.index = 0;
    this.filled = 0;
    this.mesh.count = 0;
    this.lastByWheel = [null, null, null, null];
  }

  dispose(scene) {
    scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
