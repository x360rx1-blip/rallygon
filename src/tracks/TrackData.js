// RALLYGON track mathematics: spline sampling, spatial hashing, analytic terrain height,
// surface classification and automatic co-driver pace-note generation.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

function hash2(ix, iz, seed) {
  let h = Math.sin(ix * 127.1 + iz * 311.7 + seed * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

function valueNoise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

export function fbm(x, z, seed, octaves = 4) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq, seed + i * 17.3) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm; // 0..1
}

export function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function lerp(a, b, t) { return a + (b - a) * t; }

const SEV_WORDS = {
  ru: ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть'],
  en: ['', 'one', 'two', 'three', 'four', 'five', 'six'],
  de: ['', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs'],
  es: ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis'],
  fi: ['', 'yksi', 'kaksi', 'kolme', 'neljä', 'viisi', 'kuusi'],
};
const SIDE_WORDS = {
  ru: { L: 'Левый', R: 'Правый' },
  en: { L: 'Left', R: 'Right' },
  de: { L: 'Links', R: 'Rechts' },
  es: { L: 'Izquierda', R: 'Derecha' },
  fi: { L: 'Vasen', R: 'Oikea' },
};
const SIDE_LOWER = {
  en: { L: 'left', R: 'right' },
  de: { L: 'links', R: 'rechts' },
  es: { L: 'izquierda', R: 'derecha' },
};

function buildCornerText(side, severity, isHairpin, dontCut, tightens, caution) {
  const out = {};
  for (const lang of Object.keys(SEV_WORDS)) {
    let txt;
    if (isHairpin) {
      txt = {
        ru: `${SIDE_WORDS.ru[side]} шпилька`,
        en: `Hairpin ${SIDE_LOWER.en[side]}`,
        de: `Haarnadel ${SIDE_LOWER.de[side]}`,
        es: `Horquilla ${SIDE_LOWER.es[side]}`,
        fi: `${SIDE_WORDS.fi[side]} neulanen`,
      }[lang];
    } else if (lang === 'en') {
      txt = `${severity} ${SIDE_LOWER.en[side]}`;
    } else {
      txt = `${SIDE_WORDS[lang][side]} ${SEV_WORDS[lang][severity]}`;
    }
    if (tightens) txt += { ru: ', после уже', en: ', tightens', de: ', wird enger', es: ', se cierra', fi: ', kiristyy' }[lang];
    if (dontCut) txt += { ru: ', не резать', en: ", don't cut", de: ', nicht schneiden', es: ', no cortes', fi: ', älä oikaise' }[lang];
    if (caution) txt = { ru: `Осторожно! ${txt}`, en: `Caution! ${txt}`, de: `Achtung! ${txt}`, es: `¡Cuidado! ${txt}`, fi: `Varoitus! ${txt}` }[lang];
    if (!txt.endsWith('!')) txt += '!';
    out[lang] = txt;
  }
  return out;
}

function buildCrestText(isJump) {
  return {
    ru: isJump ? 'Трамплин! Прыжок!' : 'Вершина!',
    en: isJump ? 'Jump over crest!' : 'Over crest!',
    de: isJump ? 'Sprung! Kuppe!' : 'Kuppe!',
    es: isJump ? '¡Salto sobre la rasante!' : '¡Rasante!',
    fi: isJump ? 'Hyppy! Nyppy!' : 'Nyppy!',
  };
}

export class TrackData {
  constructor(stageDef) {
    this.stage = stageDef;
    this.halfWidth = stageDef.roadWidth / 2;
    this.seed = stageDef.terrain.seed;

    const pts = stageDef.controlPoints.map((p) => new THREE.Vector3(p[0], p[2], p[1]));
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    this.length = this.curve.getLength();

    const spacing = 3;
    const n = Math.max(120, Math.round(this.length / spacing));
    this.count = n + 1;
    this.positions = [];
    this.tangents = [];
    this.sides = [];
    this.arcDist = [];
    this.curvatures = new Array(this.count).fill(0);

    const spaced = this.curve.getSpacedPoints(n);
    let acc = 0;
    for (let i = 0; i <= n; i++) {
      const p = spaced[i];
      const tan = this.curve.getTangentAt(i / n).normalize();
      const right = new THREE.Vector3().crossVectors(tan, UP);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      right.normalize();
      if (i > 0) acc += p.distanceTo(spaced[i - 1]);
      this.positions.push(p.clone());
      this.tangents.push(tan);
      this.sides.push(right);
      this.arcDist.push(acc);
    }
    this.length = acc;

    // signed curvature per sample (rad per metre), smoothed over ~25 m
    const raw = new Array(this.count).fill(0);
    const tmpCross = new THREE.Vector3();
    for (let i = 1; i < this.count - 1; i++) {
      tmpCross.crossVectors(this.tangents[i], this.tangents[i + 1]);
      const ang = Math.atan2(tmpCross.y, this.tangents[i].dot(this.tangents[i + 1]));
      const ds = this.arcDist[i + 1] - this.arcDist[i] || 1;
      raw[i] = ang / ds;
    }
    const win = 4;
    for (let i = 0; i < this.count; i++) {
      let s = 0, c = 0;
      for (let k = -win; k <= win; k++) {
        const j = i + k;
        if (j >= 0 && j < this.count) { s += raw[j]; c++; }
      }
      this.curvatures[i] = s / c;
    }

    this._buildGrid();
    this.notes = this._generateNotes();

    // world bounds for terrain generation
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const p of this.positions) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    const m = 360;
    this.bounds = { minX: minX - m, maxX: maxX + m, minZ: minZ - m, maxZ: maxZ + m };
  }

  _buildGrid() {
    this.cellSize = 16;
    this.grid = new Map();
    for (let i = 0; i < this.count; i++) {
      const p = this.positions[i];
      const key = `${Math.floor(p.x / this.cellSize)},${Math.floor(p.z / this.cellSize)}`;
      if (!this.grid.has(key)) this.grid.set(key, []);
      this.grid.get(key).push(i);
    }
  }

  _candidates(x, z) {
    const cx = Math.floor(x / this.cellSize), cz = Math.floor(z / this.cellSize);
    const out = [];
    for (let r = 0; r <= 3 && out.length === 0; r++) {
      for (let ix = cx - r; ix <= cx + r; ix++) {
        for (let iz = cz - r; iz <= cz + r; iz++) {
          const arr = this.grid.get(`${ix},${iz}`);
          if (arr) out.push(...arr);
        }
      }
    }
    if (out.length === 0) {
      // far from track: coarse brute force fallback
      let best = 0, bd = Infinity;
      for (let i = 0; i < this.count; i += 4) {
        const p = this.positions[i];
        const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
        if (d < bd) { bd = d; best = i; }
      }
      for (let i = Math.max(0, best - 6); i <= Math.min(this.count - 1, best + 6); i++) out.push(i);
    }
    return out;
  }

  /** Project a world XZ point onto the nearest track segment. */
  project(x, z) {
    const cand = this._candidates(x, z);
    let bestDist2 = Infinity, best = null;
    for (const i of cand) {
      for (const seg of [i - 1, i]) {
        if (seg < 0 || seg + 1 >= this.count) continue;
        const a = this.positions[seg], b = this.positions[seg + 1];
        const abx = b.x - a.x, abz = b.z - a.z;
        const len2 = abx * abx + abz * abz || 1e-9;
        let t = ((x - a.x) * abx + (z - a.z) * abz) / len2;
        t = Math.min(1, Math.max(0, t));
        const px = a.x + abx * t, pz = a.z + abz * t;
        const dx = x - px, dz = z - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDist2) {
          const side = new THREE.Vector3().lerpVectors(this.sides[seg], this.sides[seg + 1], t).normalize();
          const tan = new THREE.Vector3().lerpVectors(this.tangents[seg], this.tangents[seg + 1], t).normalize();
          const roadY = lerp(a.y, b.y, t);
          const signed = dx * side.x + dz * side.z;
          const s = lerp(this.arcDist[seg], this.arcDist[seg + 1], t);
          bestDist2 = d2;
          best = { s, signedDist: signed, dist: Math.sqrt(d2), roadY, seg, t, tangent: tan, side, roadX: px, roadZ: pz };
        }
      }
    }
    if (!best) {
      const p = this.positions[0];
      best = { s: 0, signedDist: 0, dist: Math.hypot(x - p.x, z - p.z), roadY: p.y, seg: 0, t: 0, tangent: this.tangents[0], side: this.sides[0], roadX: p.x, roadZ: p.z };
    }
    return best;
  }

  /** Analytic terrain height — single source of truth for mesh and physics. */
  heightAt(x, z) {
    const t = this.stage.terrain;
    const p = this.project(x, z);
    // Corridor follows the road elevation; wilderness rises/falls away from it.
    const dCorr = smoothstep(this.halfWidth + 1.5, this.halfWidth + 95, p.dist);
    const rolling = (fbm(x * t.freq, z * t.freq, this.seed, 4) - 0.5) * 2 * t.amp;
    const rolling2 = (fbm(x * 0.045 + 31, z * 0.045 - 17, this.seed + 5, 2) - 0.5) * 2 * t.amp * 0.22;
    const farFactor = smoothstep(120, 540, p.dist);
    const mountains = t.mountainAmp * farFactor * Math.pow(fbm(x * 0.0016 + 77, z * 0.0016 - 33, this.seed + 11, 3), 1.35);
    return p.roadY + (rolling + rolling2) * dCorr + mountains * dCorr - farFactor * t.amp * 0.4;
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 1.3;
    const hl = this.heightAt(x - e, z), hr = this.heightAt(x + e, z);
    const hd = this.heightAt(x, z - e), hu = this.heightAt(x, z + e);
    out.set(hl - hr, 2 * e, hd - hu).normalize();
    return out;
  }

  frac(s) { return this.length > 0 ? s / this.length : 0; }

  surfaceInfoAt(x, z) {
    const p = this.project(x, z);
    const st = this.stage;
    let surface = 'offroad', surfKey = st.offroadSurface, mu = st.muOffroad;
    let inPuddle = false, onIce = false;
    const f = this.frac(p.s);
    if (p.dist <= this.halfWidth + 0.4) {
      surface = 'road'; surfKey = st.surface; mu = st.muRoad;
      for (const r of st.iceRanges || []) {
        if (f >= r.s0 && f <= r.s1) { onIce = true; surfKey = 'ice'; mu = 0.30; }
      }
      for (const r of st.puddleRanges || []) {
        if (f >= r.s0 && f <= r.s1) { inPuddle = true; mu *= 0.55; }
      }
    } else if (p.dist <= this.halfWidth + 3.0) {
      surface = 'shoulder'; surfKey = st.surface; mu = st.muRoad * 0.78;
    }
    return { s: p.s, d: p.signedDist, dist: p.dist, surface, surfKey, mu, inPuddle, onIce, frac: f };
  }

  sampleIndexAtS(s) {
    let lo = 0, hi = this.count - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.arcDist[mid] < s) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  frameAtS(s, lateral = 0) {
    const sc = Math.min(this.length - 0.01, Math.max(0, s));
    const i = this.sampleIndexAtS(sc);
    const i0 = Math.max(0, i - 1), i1 = Math.min(this.count - 1, i0 + 1);
    const segLen = (this.arcDist[i1] - this.arcDist[i0]) || 1;
    const t = Math.min(1, Math.max(0, (sc - this.arcDist[i0]) / segLen));
    const pos = new THREE.Vector3().lerpVectors(this.positions[i0], this.positions[i1], t);
    const tangent = new THREE.Vector3().lerpVectors(this.tangents[i0], this.tangents[i1], t).normalize();
    const side = new THREE.Vector3().lerpVectors(this.sides[i0], this.sides[i1], t).normalize();
    pos.addScaledVector(side, lateral);
    return { pos, tangent, side, roadY: pos.y };
  }

  curvatureAtS(s) {
    const i = this.sampleIndexAtS(Math.min(this.length, Math.max(0, s)));
    return this.curvatures[i] || 0;
  }

  _generateNotes() {
    const notes = [];
    const kappaThreshold = 1 / 260;
    let regionStart = -1, peakIdx = -1, peakAbs = 0;

    const flushCorner = (endIdx) => {
      if (regionStart < 0 || peakIdx < 0) return;
      const entryS = this.arcDist[regionStart];
      const peakS = this.arcDist[peakIdx];
      const R = 1 / Math.max(peakAbs, 1e-6);
      const sideSign = this.curvatures[peakIdx] > 0 ? 'L' : 'R';
      let severity, isHairpin = false;
      if (R > 170) severity = 6;
      else if (R > 95) severity = 5;
      else if (R > 58) severity = 4;
      else if (R > 36) severity = 3;
      else if (R > 24) severity = 2;
      else { severity = 1; isHairpin = true; }
      const endK = Math.abs(this.curvatures[Math.min(endIdx, this.count - 1)]);
      const startK = Math.abs(this.curvatures[regionStart]);
      const tightens = endK > startK * 1.45 && R < 70;
      const dontCut = R < 34;
      const caution = R < 20;
      if (entryS > 55 && entryS < this.length - 40) {
        const text = buildCornerText(sideSign, severity, isHairpin, dontCut, tightens, caution);
        notes.push({
          s: entryS, peakS, kind: isHairpin ? 'hairpin' : 'corner',
          severity, side: sideSign, radius: R, dontCut, caution, tightens,
          jump: false,
          icon: isHairpin ? `H${sideSign === 'L' ? '↰' : '↱'}` : `${severity}${sideSign === 'L' ? '↰' : '↱'}`,
          text,
        });
      }
      regionStart = -1; peakIdx = -1; peakAbs = 0;
    };

    for (let i = 8; i < this.count - 8; i++) {
      const k = Math.abs(this.curvatures[i]);
      if (k > kappaThreshold) {
        if (regionStart < 0) { regionStart = i; peakIdx = i; peakAbs = k; }
        else if (k > peakAbs) { peakAbs = k; peakIdx = i; }
      } else if (regionStart >= 0) {
        // close region only after curvature stayed low for a while handled by threshold crossing
        flushCorner(i);
      }
    }
    flushCorner(this.count - 1);

    // merge corners closer than 70 m (keep the tighter one, note the second verbally via 'tightens')
    notes.sort((a, b) => a.s - b.s);
    const merged = [];
    for (const n of notes) {
      const prev = merged[merged.length - 1];
      if (prev && n.s - prev.s < 70) {
        if (n.radius < prev.radius) {
          prev.severity = n.severity; prev.side = n.side; prev.kind = n.kind;
          prev.radius = n.radius; prev.dontCut = n.dontCut; prev.caution = n.caution;
          prev.peakS = n.peakS; prev.icon = n.icon;
        }
        prev.tightens = true;
        prev.text = buildCornerText(prev.side, prev.severity, prev.kind === 'hairpin', prev.dontCut, true, prev.caution);
      } else merged.push(n);
    }

    // crest / jump detection from the elevation profile
    const crests = [];
    for (let i = 12; i < this.count - 12; i++) {
      const y = this.positions[i].y;
      const s = this.arcDist[i];
      if (s < 80 || s > this.length - 110) continue;
      // local maximum over ±15 m
      let isMax = true;
      for (let k = -5; k <= 5; k++) {
        if (this.positions[i + k].y > y + 0.01) { isMax = false; break; }
      }
      if (!isMax) continue;
      const aheadIdx = Math.min(this.count - 1, i + 26); // ~78 m ahead
      const drop = y - this.positions[aheadIdx].y;
      const behindIdx = Math.max(0, i - 26);
      const rise = y - this.positions[behindIdx].y;
      const immediateIdx = Math.min(this.count - 1, i + 10); // ~30 m ahead — launch slope
      const immediateSlope = (y - this.positions[immediateIdx].y) / Math.max(1, this.arcDist[immediateIdx] - s);
      if (drop > 3.2 && rise > 2.0) {
        const isJump = drop > 6.0 || immediateSlope > 0.17;
        crests.push({ s, drop, isJump });
        i += 20; // skip ahead to avoid duplicates on the same crest
      }
    }

    for (const c of crests) {
      // attach to a nearby corner note if one sits within 45 m
      const near = merged.find((n) => Math.abs(n.s - c.s) < 45 || Math.abs(n.peakS - c.s) < 45);
      if (near) {
        near.jump = c.isJump;
        const prefixes = c.isJump
          ? { en: 'Jump! ', ru: 'Трамплин! ', de: 'Sprung! ', es: '¡Salto! ', fi: 'Hyppy! ' }
          : { en: 'Crest! ', ru: 'Вершина! ', de: 'Kuppe! ', es: '¡Rasante! ', fi: 'Nyppy! ' };
        const merged = {};
        for (const lang of Object.keys(prefixes)) {
          const orig = near.text[lang] || near.text.en;
          merged[lang] = prefixes[lang] + orig.charAt(0).toLowerCase() + orig.slice(1);
        }
        near.text = merged;
      } else {
        merged.push({
          s: c.s - 18, peakS: c.s, kind: c.isJump ? 'jump' : 'crest',
          severity: null, side: null, radius: Infinity, dontCut: false,
          caution: c.isJump, tightens: false, jump: c.isJump,
          icon: c.isJump ? '⤒ JUMP' : '△ CREST',
          text: buildCrestText(c.isJump),
        });
      }
    }

    merged.sort((a, b) => a.s - b.s);
    return merged;
  }
}
