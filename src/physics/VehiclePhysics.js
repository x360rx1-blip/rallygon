// RALLYGON vehicle physics: rigid-body chassis (Cannon-es) + raycast suspension per wheel,
// Pacejka-style slip tyres, turbocharger spool, sequential/manual gearbox, differential locks,
// brake bias, anti-roll bars, weight transfer, surface-dependent friction and aero downforce.
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { TIRE_COMPOUNDS, defaultSetupForCompound } from '../cars/carDefinitions.js';

const SURFACE_LAT = { gravel: 0.95, tarmac: 1.14, mud: 0.80, ice: 0.68, offroad: 0.85 };
const WHEEL_INERTIA = 1.15;

export function createWorld() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = false;
  world.solver.iterations = 14;
  const chassisMat = new CANNON.Material('chassis');
  const colliderMat = new CANNON.Material('collider');
  world.addContactMaterial(new CANNON.ContactMaterial(chassisMat, colliderMat, {
    friction: 0.25, restitution: 0.18, contactEquationStiffness: 1e7, contactEquationRelaxation: 3,
  }));
  world.defaultContactMaterial.friction = 0.3;
  world.userData = { chassisMat, colliderMat };
  return world;
}

function torqueAt(car, rpm) {
  const curve = car.torqueCurve;
  if (rpm <= curve[0][0]) {
    const [r0, t0] = curve[0], [r1, t1] = curve[1];
    return t0 + (t1 - t0) * ((rpm - r0) / (r1 - r0));
  }
  for (let i = 1; i < curve.length; i++) {
    if (rpm <= curve[i][0]) {
      const [r0, t0] = curve[i - 1], [r1, t1] = curve[i];
      const f = (rpm - r0) / Math.max(1, r1 - r0);
      return t0 + (t1 - t0) * f;
    }
  }
  const [rLast, tLast] = curve[curve.length - 1];
  const [rPrev, tPrev] = curve[curve.length - 2];
  const slope = (tLast - tPrev) / Math.max(1, rLast - rPrev);
  return Math.max(0, tLast + slope * (rpm - rLast));
}

const V = () => new CANNON.Vec3();

export class Vehicle {
  constructor(world, carDef, track) {
    this.world = world;
    this.car = carDef;
    this.track = track;
    this.setup = defaultSetupForCompound(track.stage.suggestedCompound);
    this.massTotal = carDef.weight;

    const hx = carDef.width / 2 - 0.04, hy = 0.33, hz = carDef.length / 2 - 0.12;
    this.body = new CANNON.Body({
      mass: carDef.weight,
      shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
      position: new CANNON.Vec3(0, 2, 0),
      angularDamping: 0.32,
      linearDamping: 0.012,
      material: world.userData.chassisMat,
    });
    this.body.allowSleep = false;
    world.addBody(this.body);

    const wb2 = carDef.wheelbase / 2, tw2 = carDef.trackWidth / 2;
    const mk = (x, z, front) => ({
      local: new CANNON.Vec3(x, -0.10, z),
      front,
      left: x < 0,
      omega: 0,
      spinAngle: 0,
      compression: 0,
      prevCompression: 0,
      centerDist: 0.5,
      contact: false,
      load: 0,
      vf: 0, vr: 0, slipVel: 0,
      contactWorld: { x: 0, y: -100, z: 0 },
      surfKey: track.stage.surface,
      surface: 'road',
      mu: 1,
      inPuddle: false,
      onIce: false,
      brakeTemp: 0,
      driven: front ? carDef.driveFrontShare > 0.001 : carDef.driveFrontShare < 0.999,
    });
    this.wheels = [
      mk(-tw2, -wb2, true),   // FL
      mk(tw2, -wb2, true),    // FR
      mk(-tw2, wb2, false),   // RL
      mk(tw2, wb2, false),    // RR
    ];
    this.restCenterDist = 0.55;
    this.maxRay = this.restCenterDist + carDef.wheelRadius + 0.22;

    this.gear = 1;
    this.rpm = carDef.idleRpm;
    this.boostNorm = 0;
    this.shiftCut = 0;
    this.limiterPhase = 0;
    this.prevThrottle = 0;
    this.steerAngle = 0;
    this.throttleSmooth = 0;
    this.brakeSmooth = 0;
    this.wasAirborne = false;
    this.prevVy = 0;
    this.contactCount = 0;
    this.shiftUpEdge = false;
    this.shiftDownEdge = false;
    this._airTime = 0;

    this.state = {
      rpm: carDef.idleRpm, gear: 1, boostBar: 0, boostNorm: 0,
      speedKmh: 0, forwardSpeedMs: 0, lateralSpeedMs: 0, speedMs: 0,
      steerAngle: 0, airborne: false, s: 0, d: 0, gLat: 0, gLong: 0,
      throttle: 0, brake: 0, handbrake: false, limiter: false, shifting: false,
      wheels: this.wheels,
    };
    this._prevVel = new THREE.Vector3();
    this._gLat = 0; this._gLong = 0;

    // temp vectors (avoid GC churn in the hot loop)
    this._aw = V(); this._dir = V(); this._pt = V(); this._vel = V();
    this._fwd = V(); this._right = V(); this._up = V();
    this._force = V(); this._rel = V(); this._cp = V();
    this._relP = V(); this._crossP = V();
  }

  setSetup(setup) {
    this.setup = { ...this.setup, ...setup };
  }

  addColliders(list) {
    const mat = this.world.userData.colliderMat;
    for (const c of list) {
      let body;
      if (c.type === 'sphere') {
        body = new CANNON.Body({ mass: 0, material: mat, shape: new CANNON.Sphere(c.r) });
      } else {
        body = new CANNON.Body({ mass: 0, material: mat, shape: new CANNON.Box(new CANNON.Vec3(c.hx, c.hy, c.hz)) });
        if (c.yaw) body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), c.yaw);
      }
      body.position.set(c.x, c.y, c.z);
      this.world.addBody(body);
    }
  }

  resetToS(s = 0) {
    const f = this.track.frameAtS(Math.min(s, this.track.length - 5));
    const pos = f.pos.clone(); pos.y += 1.2;
    this.body.position.set(pos.x, pos.y, pos.z);
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), f.tangent.clone(), new THREE.Vector3(0, 1, 0));
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    this.body.quaternion.set(q.x, q.y, q.z, q.w);
    this.body.velocity.setZero();
    this.body.angularVelocity.setZero();
    this.body.force?.setZero?.();
    for (const w of this.wheels) {
      w.omega = 0; w.compression = 0; w.prevCompression = 0; w.brakeTemp = 0; w.contact = false;
    }
    this.gear = 1;
    this.rpm = this.car.idleRpm;
    this.boostNorm = 0;
    this.shiftCut = 0;
    this.steerAngle = 0;
    this.wasAirborne = false;
    this._prevVel.set(0, 0, 0);
  }

  _gearRatio() {
    if (this.gear < 0) return this.car.gearRatios[0] * 0.85;
    const idx = Math.min(this.gear - 1, this.car.gearRatios.length - 1);
    return this.car.gearRatios[idx];
  }

  _raycastWheel(wheel) {
    const body = this.body;
    body.pointToWorldFrame(wheel.local, this._aw);
    body.quaternion.vmult(new CANNON.Vec3(0, -1, 0), this._dir);
    // Rolled / inverted chassis: blend the ray toward world-down so the car can
    // never fall through the terrain while tumbling (it rests on its roof instead).
    body.quaternion.vmult(new CANNON.Vec3(0, 1, 0), this._up);
    if (this._up.y < 0.45) {
      const f = Math.min(1, Math.max(0, (0.45 - this._up.y) / 0.8));
      this._dir.x += (0 - this._dir.x) * f;
      this._dir.y += (-1 - this._dir.y) * f;
      this._dir.z += (0 - this._dir.z) * f;
      const len = this._dir.length() || 1;
      this._dir.scale(1 / len, this._dir);
    }
    let hit = -1, prevD = 0;
    const step = 0.14;
    for (let d = step; d <= this.maxRay; d += step) {
      const px = this._aw.x + this._dir.x * d;
      const py = this._aw.y + this._dir.y * d;
      const pz = this._aw.z + this._dir.z * d;
      if (py < this.track.heightAt(px, pz)) {
        // binary refine between prevD..d
        let lo = prevD, hi = d;
        for (let it = 0; it < 4; it++) {
          const mid = (lo + hi) / 2;
          const mx = this._aw.x + this._dir.x * mid;
          const my = this._aw.y + this._dir.y * mid;
          const mz = this._aw.z + this._dir.z * mid;
          if (my < this.track.heightAt(mx, mz)) hi = mid; else lo = mid;
        }
        hit = hi;
        break;
      }
      prevD = d;
    }
    wheel.contact = hit > 0;
    if (wheel.contact) {
      wheel.centerDist = Math.max(0.05, hit - this.car.wheelRadius);
      wheel.contactWorld.x = this._aw.x + this._dir.x * hit;
      wheel.contactWorld.y = this._aw.y + this._dir.y * hit;
      wheel.contactWorld.z = this._aw.z + this._dir.z * hit;
    } else {
      wheel.centerDist = this.restCenterDist + 0.12;
      wheel.contactWorld.x = this._aw.x + this._dir.x * this.maxRay;
      wheel.contactWorld.y = this._aw.y + this._dir.y * this.maxRay;
      wheel.contactWorld.z = this._aw.z + this._dir.z * this.maxRay;
    }
    const comp = wheel.contact
      ? Math.min(0.5, Math.max(0, this.restCenterDist - wheel.centerDist))
      : 0;
    wheel.compVel = (comp - wheel.prevCompression) / Math.max(1e-4, 1 / 120);
    wheel.prevCompression = comp;
    wheel.compression = comp;
    return hit;
  }

  step(dt, input) {
    const events = { shifted: false, backfire: false, liftOff: 0, landed: 0, scrape: false };
    const car = this.car;
    const body = this.body;
    const compound = TIRE_COMPOUNDS[this.setup.compound] || TIRE_COMPOUNDS.gravel;
    const stiffMul = this.setup.stiffness ?? 1;

    // --- input smoothing (throttle/brake ramps like real pedals) ---
    const thrTarget = input.throttle || 0;
    const brkTarget = input.brake || 0;
    this.throttleSmooth += (thrTarget - this.throttleSmooth) * Math.min(1, dt * (thrTarget > this.throttleSmooth ? 9 : 14));
    this.brakeSmooth += (brkTarget - this.brakeSmooth) * Math.min(1, dt * 14);
    const throttle = this.throttleSmooth;
    const brake = this.brakeSmooth;
    const handbrake = !!input.handbrake;

    // --- car frame ---
    body.quaternion.vmult(new CANNON.Vec3(0, 0, -1), this._fwd);
    body.quaternion.vmult(new CANNON.Vec3(1, 0, 0), this._right);
    body.quaternion.vmult(new CANNON.Vec3(0, 1, 0), this._up);
    const fwdSpeed = body.velocity.dot(this._fwd);

    // --- steering (speed-sensitive) ---
    const speedFactor = Math.max(0.16, 1 / (1 + Math.abs(fwdSpeed) * 0.030));
    const steerTarget = (input.steer || 0) * 0.52 * speedFactor;
    const steerRate = 3.2 * dt;
    if (this.steerAngle < steerTarget) this.steerAngle = Math.min(steerTarget, this.steerAngle + steerRate);
    else this.steerAngle = Math.max(steerTarget, this.steerAngle - steerRate);

    // --- suspension rays first (loads needed by tyre model) ---
    for (const w of this.wheels) this._raycastWheel(w);

    // anti-roll bars: transfer load across each axle pair
    const arbK = car.suspension.antiRoll;
    const arb = [0, 0, 0, 0];
    const dFront = (this.wheels[1].compression - this.wheels[0].compression) * arbK;
    const dRear = (this.wheels[3].compression - this.wheels[2].compression) * arbK;
    arb[0] = -dFront * 0.5; arb[1] = dFront * 0.5;
    arb[2] = -dRear * 0.5; arb[3] = dRear * 0.5;

    let contactCount = 0;
    this.wheels.forEach((w, i) => {
      if (!w.contact) { w.load = 0; return; }
      contactCount++;
      // damper resists motion: compressing (compVel>0) adds upward force, extending reduces it
      const dampCoef = w.compVel > 0 ? car.suspension.bump : car.suspension.rebound;
      let F = car.suspension.stiffness * stiffMul * w.compression + dampCoef * (1 / Math.sqrt(stiffMul)) * w.compVel + arb[i];
      w.load = Math.max(0, F);
    });

    // --- engine / gearbox state ---
    const driven = this.wheels.filter((w) => w.driven);
    const avgOmega = driven.reduce((a, w) => a + Math.abs(w.omega), 0) / Math.max(1, driven.length);
    const ratio = this._gearRatio();
    const derivedRpm = avgOmega * ratio * car.finalDrive * (60 / (2 * Math.PI));
    let rpm = Math.max(car.idleRpm, derivedRpm);
    // launch flare: revs climb while the clutch slips at low speed
    const launchFactor = 1 - Math.min(1, Math.abs(fwdSpeed) / 8);
    if (throttle > 0.03 && this.gear > 0) {
      const flare = car.idleRpm + throttle * (car.redline * 0.55 - car.idleRpm) * launchFactor;
      rpm = Math.max(rpm, Math.min(flare, car.redline * 0.98));
    }
    if (this.gear < 0 && brake > 0.03) {
      rpm = Math.max(rpm, car.idleRpm + brake * 1400 * launchFactor);
    }
    this.rpm = rpm;

    const manual = this.setup.gearboxMode === 'manual';
    const maxGear = car.gearRatios.length;
    const startShift = (g) => {
      if (g === this.gear) return;
      this.gear = g;
      this.shiftCut = car.shiftTime;
      events.shifted = true;
    };
    if (this.shiftCut <= 0) {
      if (manual) {
        if (this.shiftUpEdge) {
          if (this.gear < 0) startShift(1);
          else if (this.gear < maxGear) startShift(this.gear + 1);
          this.shiftUpEdge = false;
        }
        if (this.shiftDownEdge) {
          if (this.gear > 1) startShift(this.gear - 1);
          else if (this.gear === 1) startShift(-1);
          this.shiftDownEdge = false;
        }
      } else {
        // shift decisions use GROUND speed (not wheelspin-inflated rpm) so ice/wheelspin
        // can never trick the box into top gear at a crawl
        const groundRpm = (Math.abs(fwdSpeed) / car.wheelRadius) * ratio * car.finalDrive * (60 / (2 * Math.PI));
        if (this.gear > 0 && throttle > 0.12 && this.gear < maxGear && groundRpm > car.redline * 0.86 && rpm > car.redline * 0.78) {
          startShift(this.gear + 1);
        } else if (this.gear > 1 && groundRpm < car.idleRpm + (car.redline - car.idleRpm) * 0.30) {
          startShift(this.gear - 1);
        } else if (this.gear === 1 && brake > 0.05 && throttle < 0.05 && input.autoReverseOK !== false && Math.abs(fwdSpeed) < 0.9 && Math.abs(avgOmega * car.wheelRadius) < 1.2) {
          // brake to a standstill in D engages reverse, ready to back up
          this.gear = -1;
          this._reverseIdleT = 0;
        } else if (this.gear < 0) {
          // throttle in R drives backwards; release everything at a standstill to re-engage D
          if (Math.abs(fwdSpeed) < 0.4 && throttle < 0.05 && brake < 0.05) {
            this._reverseIdleT = (this._reverseIdleT || 0) + dt;
            if (this._reverseIdleT > 0.35) { this.gear = 1; this._reverseIdleT = 0; }
          } else {
            this._reverseIdleT = 0;
          }
        }
      }
    }
    if (this.shiftCut > 0) this.shiftCut -= dt;
    const shifting = this.shiftCut > 0;

    // turbocharger spool with lag
    const spoolRpmFactor = Math.min(1, Math.max(0, (rpm - 1400) / 2600));
    const boostTarget = throttle * spoolRpmFactor * (this.gear !== 0 ? 1 : 0);
    const tau = boostTarget > this.boostNorm
      ? car.turboLag * (1.6 - 0.9 * Math.min(1, rpm / car.redline))
      : car.turboDecay;
    this.boostNorm += (boostTarget - this.boostNorm) * (1 - Math.exp(-dt / Math.max(0.05, tau)));
    this.boostNorm = Math.min(1, Math.max(0, this.boostNorm));

    // lift-off event for blow-off valve audio
    if (this.prevThrottle > 0.3 && throttle < 0.06 && this.boostNorm > 0.22) {
      events.liftOff = this.boostNorm;
    }
    this.prevThrottle = throttle;

    // rev limiter bounce (~11 Hz fuel cut)
    let limiterFactor = 1;
    const atLimiter = rpm >= car.redline - 60 && throttle > 0.05;
    if (atLimiter) {
      this.limiterPhase += dt * 11;
      limiterFactor = (this.limiterPhase % 1) < 0.55 ? 0.12 : 1.0;
      if (rpm > car.redline + 350) limiterFactor = 0;
    } else {
      this.limiterPhase = 0;
    }

    // clutch engagement during launch slip
    let engagement = 1;
    if (Math.abs(fwdSpeed) < 9 && this.gear > 0) {
      const slipRpm = Math.max(0, rpm - derivedRpm);
      engagement = Math.min(1, Math.max(0.16, 1 - slipRpm / 4200));
    }

    let crankTorque = 0;
    if (!shifting) {
      const base = torqueAt(car, rpm);
      const boostFactor = car.minTorqueFactor + (1 - car.minTorqueFactor) * this.boostNorm;
      crankTorque = base * boostFactor * throttle * limiterFactor * engagement;
      if (this.gear < 0) crankTorque = -crankTorque * 0.65;
      // engine braking
      if (throttle < 0.03 && !atLimiter) crankTorque = -(30 + rpm * 0.006) * ratio * 0.18;
    } else if (events.shifted && throttle > 0.4) {
      events.backfire = true;
    }
    const wheelTorqueTotal = crankTorque * ratio * car.finalDrive;

    // base torque shares per driven wheel + differential-lock redistribution away from spinners
    const share = [0, 0, 0, 0];
    this.wheels.forEach((w, i) => {
      if (!w.driven) return;
      const axleShare = w.front ? car.driveFrontShare : 1 - car.driveFrontShare;
      const wheelsInAxle = this.wheels.filter((x) => x.driven && x.front === w.front).length;
      share[i] = axleShare / Math.max(1, wheelsInAxle);
    });
    const slipping = this.wheels.map((w) => w.driven && (w.slipVel > 4 || (w.contact && w.omega * car.wheelRadius - w.vf > 4)));
    let shareSum = 0;
    const adj = share.map((s, i) => {
      const v = s * (slipping[i] ? (1 - car.diffLock * 0.82) : 1);
      shareSum += v;
      return v;
    });
    const torqueAtWheel = [0, 0, 0, 0];
    if (shareSum > 1e-6) {
      for (let i = 0; i < 4; i++) torqueAtWheel[i] = wheelTorqueTotal * (adj[i] / shareSum);
    }

    // brake bias (front share adjustable in setup)
    const totalBrakeRef = car.brakeWheelTorque * 4;
    const bias = this.setup.brakeBias ?? 0.62;
    const brakeTorqueWheel = [
      totalBrakeRef * bias / 2, totalBrakeRef * bias / 2,
      totalBrakeRef * (1 - bias) / 2, totalBrakeRef * (1 - bias) / 2,
    ];

    // --- per-wheel tyre forces ---
    const cosS = Math.cos(this.steerAngle), sinS = Math.sin(this.steerAngle);
    const quarterWeight = (this.massTotal * 9.82) / 4;

    this.wheels.forEach((w, i) => {
      // wheel frame
      let fx, fy2, fz, rx, ry2, rz;
      if (w.front) {
        fx = this._fwd.x * cosS + this._right.x * sinS;
        fy2 = this._fwd.y * cosS + this._right.y * sinS;
        fz = this._fwd.z * cosS + this._right.z * sinS;
        rx = this._right.x * cosS - this._fwd.x * sinS;
        ry2 = this._right.y * cosS - this._fwd.y * sinS;
        rz = this._right.z * cosS - this._fwd.z * sinS;
      } else {
        fx = this._fwd.x; fy2 = this._fwd.y; fz = this._fwd.z;
        rx = this._right.x; ry2 = this._right.y; rz = this._right.z;
      }

      body.pointToWorldFrame(w.local, this._aw);
      // velocity at the contact patch: v + ω × r (cannon-es has no getVelocityAtPoint helper)
      this._relP.set(this._aw.x - body.position.x, this._aw.y - body.position.y, this._aw.z - body.position.z);
      body.angularVelocity.cross(this._relP, this._crossP);
      this._vel.set(
        body.velocity.x + this._crossP.x,
        body.velocity.y + this._crossP.y,
        body.velocity.z + this._crossP.z,
      );
      w.vf = this._vel.x * fx + this._vel.y * fy2 + this._vel.z * fz;
      w.vr = this._vel.x * rx + this._vel.y * ry2 + this._vel.z * rz;

      if (w.contact) {
        const info = this.track.surfaceInfoAt(w.contactWorld.x, w.contactWorld.z);
        w.surface = info.surface;
        w.surfKey = info.surfKey;
        w.inPuddle = info.inPuddle;
        w.onIce = info.onIce;
        const grip = (compound.grip[info.surfKey] ?? compound.grip[info.surface] ?? 1);
        w.mu = info.mu * grip;
      } else {
        w.mu = 0; w.inPuddle = false; w.onIce = false;
      }

      // suspension spring force along the ray (upwards)
      if (w.contact && w.load > 0) {
        body.quaternion.vmult(new CANNON.Vec3(0, 1, 0), this._cp);
        this._force.set(this._cp.x * w.load, this._cp.y * w.load, this._cp.z * w.load);
        this._rel.set(w.contactWorld.x - body.position.x, w.contactWorld.y - body.position.y, w.contactWorld.z - body.position.z);
        body.applyForce(this._force, this._rel);
      }

      let Fx = 0, Flat = 0;
      if (w.contact && w.load > 1) {
        const muLatBase = SURFACE_LAT[w.surfKey] ?? SURFACE_LAT[w.surface] ?? 0.9;
        const FmaxLong = w.mu * w.load;
        let FmaxLat = w.mu * compound.lateral * muLatBase * w.load;
        let latRate = 9.5 * (0.55 + 0.45 * Math.min(1, w.load / Math.max(1, quarterWeight)));
        if (handbrake && !w.front) { FmaxLat *= 0.28; latRate *= 0.25; }
        Flat = -w.vr * quarterWeight * latRate * 0.14;
        Flat = Math.max(-FmaxLat, Math.min(FmaxLat, Flat));

        // longitudinal slip tyre model
        w.slipVel = w.omega * car.wheelRadius - w.vf;
        const remain = Math.sqrt(Math.max(0, FmaxLong * FmaxLong - Flat * Flat * 0.55));
        const Cs = quarterWeight * 1.7 * (0.5 + 0.5 * Math.min(1, w.load / Math.max(1, quarterWeight)));
        Fx = Math.max(-remain, Math.min(remain, w.slipVel * Cs));
        // rolling resistance
        const surfRR = (w.surfKey === 'mud' || w.surface === 'offroad') ? 0.045 : 0.014;
        Fx += -Math.sign(w.vf) * w.load * surfRR * compound.rollingResistance * Math.min(1, Math.abs(w.vf));

        // apply tyre forces at the contact patch
        this._force.set(fx * Fx + rx * Flat, fy2 * Fx + ry2 * Flat, fz * Fx + rz * Flat);
        this._rel.set(w.contactWorld.x - body.position.x, w.contactWorld.y - body.position.y, w.contactWorld.z - body.position.z);
        body.applyForce(this._force, this._rel);
      } else {
        w.slipVel = w.omega * car.wheelRadius - w.vf;
      }

      // wheel spin dynamics: drive/tyre torques integrate freely, brake friction is
      // Coulomb-style — it removes speed up to its capacity but can never reverse the wheel
      let Tb = brake * brakeTorqueWheel[i];
      if (handbrake && !w.front) Tb = Math.max(Tb, 2700);
      const engT = torqueAtWheel[i];
      let dOmega = ((engT - Fx * car.wheelRadius) / WHEEL_INERTIA) * dt;
      if (!w.contact) dOmega -= w.omega * 0.55 * dt; // air drag on free-spinning wheel
      let newOmega = w.omega + dOmega;
      const brakeCapacity = (Tb / WHEEL_INERTIA) * dt;
      if (newOmega > 0) newOmega = Math.max(0, newOmega - brakeCapacity);
      else if (newOmega < 0) newOmega = Math.min(0, newOmega + brakeCapacity);
      w.omega = newOmega;
      // safety: wheel speed can never exceed ~135% of redline in the current gear
      const maxOmega = ((car.redline * 1.35) * (2 * Math.PI / 60)) / Math.max(0.1, ratio * car.finalDrive);
      if (w.omega > maxOmega) w.omega = maxOmega;
      else if (w.omega < -maxOmega) w.omega = -maxOmega;
      w.spinAngle += w.omega * dt;

      // brake temperature (visual glow)
      const heating = Math.min(1, Math.abs(Fx * w.vf) / 60000) * dt * 0.55;
      const cooling = dt * (0.05 + Math.abs(w.vf) * 0.012);
      w.brakeTemp = Math.min(1, Math.max(0, w.brakeTemp + heating - cooling));
      w.Fx = Fx; w.Flat = Flat;
    });

    // --- chassis ground scrape protection (belly / bumpers riding crests) ---
    let scrape = false;
    const corners = [
      [-car.trackWidth / 2 + 0.06, -0.30, -car.length / 2 + 0.3],
      [car.trackWidth / 2 - 0.06, -0.30, -car.length / 2 + 0.3],
      [-car.trackWidth / 2 + 0.06, -0.30, car.length / 2 - 0.3],
      [car.trackWidth / 2 - 0.06, -0.30, car.length / 2 - 0.3],
      [0, -0.32, 0],
      // roof / side points so an inverted car rests on the ground instead of sinking
      [-car.trackWidth / 2 + 0.06, 0.30, -car.length / 2 + 0.3],
      [car.trackWidth / 2 - 0.06, 0.30, -car.length / 2 + 0.3],
      [-car.trackWidth / 2 + 0.06, 0.30, car.length / 2 - 0.3],
      [car.trackWidth / 2 - 0.06, 0.30, car.length / 2 - 0.3],
      [0, 0.32, 0],
    ];
    for (const c of corners) {
      this._pt.set(c[0], c[1], c[2]);
      body.pointToWorldFrame(this._pt, this._cp);
      const h = this.track.heightAt(this._cp.x, this._cp.z);
      const pen = h + 0.15 - this._cp.y;
      if (pen > 0) {
        const F = Math.min(pen * 90000, 60000);
        body.quaternion.vmult(new CANNON.Vec3(0, 1, 0), this._aw);
        this._force.set(this._aw.x * F, this._aw.y * F, this._aw.z * F);
        this._rel.set(this._cp.x - body.position.x, this._cp.y - body.position.y, this._cp.z - body.position.z);
        body.applyForce(this._force, this._rel);
        if (pen > 0.05 && Math.abs(fwdSpeed) > 4) scrape = true;
      }
    }
    events.scrape = scrape;

    // --- aerodynamic drag + downforce ---
    const vel = body.velocity;
    const vLen = vel.length();
    if (vLen > 0.5) {
      const kDrag = car.aero.drag * 0.62;
      this._force.set(-vel.x * vLen * kDrag, -vel.y * vLen * kDrag, -vel.z * vLen * kDrag);
      body.applyForce(this._force, this._rel.set(0, 0, 0));
    }
    const downF = car.aero.downforce * fwdSpeed * fwdSpeed;
    if (downF > 1) {
      // applied slightly behind the COM for cornering stability
      this._pt.set(0, 0, 0.55);
      body.pointToWorldFrame(this._pt, this._cp);
      this._rel.set(this._cp.x - body.position.x, this._cp.y - body.position.y, this._cp.z - body.position.z);
      this._force.set(0, -downF, 0);
      body.applyForce(this._force, this._rel);
    }

    // --- safety nets: cap absurd velocities (solver pops) and never fall through the world ---
    const spdNow = body.velocity.length();
    if (spdNow > 110) body.velocity.scale(110 / spdNow, body.velocity);
    const angNow = body.angularVelocity.length();
    if (angNow > 26) body.angularVelocity.scale(26 / angNow, body.angularVelocity);
    const groundBelow = this.track.heightAt(body.position.x, body.position.z);
    if (body.position.y < groundBelow - 1.6) {
      body.position.y = groundBelow + 1.1;
      if (body.velocity.y < 0) body.velocity.y = 0;
    }

    // --- landing detection ---
    const airborne = contactCount === 0;
    if (this.wasAirborne && !airborne) {
      const impact = -body.velocity.y;
      if (impact > 3.2) events.landed = impact;
    }
    if (airborne) this._airTime += dt; else this._airTime = 0;
    this.wasAirborne = airborne;
    this.contactCount = contactCount;

    // --- G estimates for HUD ---
    const vx = body.velocity.x, vy = body.velocity.y, vz = body.velocity.z;
    const curVel = new THREE.Vector3(vx, vy, vz);
    if (dt > 0) {
      const ax = (curVel.x - this._prevVel.x) / dt;
      const ay = (curVel.y - this._prevVel.y) / dt;
      const az = (curVel.z - this._prevVel.z) / dt;
      const gLong = (ax * this._fwd.x + ay * this._fwd.y + az * this._fwd.z) / 9.82;
      const gLat = (ax * this._right.x + ay * this._right.y + az * this._right.z) / 9.82;
      this._gLong += (gLong - this._gLong) * 0.12;
      this._gLat += (gLat - this._gLat) * 0.12;
    }
    this._prevVel.copy(curVel);

    const centerInfo = this.track.surfaceInfoAt(body.position.x, body.position.z);
    const st = this.state;
    st.rpm = this.rpm;
    st.gear = this.gear;
    st.boostBar = this.boostNorm * car.maxBoost;
    st.boostNorm = this.boostNorm;
    st.speedKmh = Math.abs(fwdSpeed) * 3.6;
    st.forwardSpeedMs = fwdSpeed;
    st.lateralSpeedMs = body.velocity.dot(this._right);
    st.speedMs = vLen;
    st.steerAngle = this.steerAngle;
    st.airborne = airborne;
    st.airTime = this._airTime;
    st.s = centerInfo.s;
    st.d = centerInfo.d;
    st.surface = centerInfo.surface;
    st.surfKey = centerInfo.surfKey;
    st.mu = centerInfo.mu;
    st.inPuddle = centerInfo.inPuddle;
    st.onIce = centerInfo.onIce;
    st.gLat = this._gLat;
    st.gLong = this._gLong;
    st.throttle = throttle;
    st.brake = brake;
    st.handbrake = handbrake;
    st.limiter = atLimiter;
    st.shifting = shifting;
    st.contactCount = contactCount;
    return events;
  }
}
