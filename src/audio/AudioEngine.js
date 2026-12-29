// RALLYGON synthesized audio engine (Web Audio API — no external samples required):
// RPM-tracked engine + exhaust, turbo whistle & blow-off valve, gravel pinging the underbody,
// tyre screech, wind, suspension thuds, backfires and rain. External samples are unnecessary
// because every sound is generated live from the vehicle telemetry.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volumes = { master: 0.9, engine: 0.9, effects: 0.9, music: 0.7 };
    this.musicOn = false;
    this._musicTimer = null;
    this._musicSources = [];
    this._musicStep = 0;
    this.muted = false;
    this.nodes = null;
    this._pingTimer = 0;
  }

  init() {
    if (this.ctx) { this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volumes.master;
    master.connect(ctx.destination);

    const engineGain = ctx.createGain(); engineGain.gain.value = this.volumes.engine * 0.9;
    engineGain.connect(master);
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 700; engineFilter.Q.value = 1.1;
    engineFilter.connect(engineGain);

    const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth'; osc1.frequency.value = 60;
    const osc2 = ctx.createOscillator(); osc2.type = 'square'; osc2.frequency.value = 30;
    const osc3 = ctx.createOscillator(); osc3.type = 'triangle'; osc3.frequency.value = 120;
    const g2 = ctx.createGain(); g2.gain.value = 0.55;
    const g3 = ctx.createGain(); g3.gain.value = 0.30;
    osc1.connect(engineFilter);
    osc2.connect(g2); g2.connect(engineFilter);
    osc3.connect(g3); g3.connect(engineFilter);

    // shared noise buffer
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const mkLoop = () => {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf; src.loop = true;
      return src;
    };

    // exhaust breath noise
    const exhaustFilter = ctx.createBiquadFilter(); exhaustFilter.type = 'bandpass';
    exhaustFilter.frequency.value = 320; exhaustFilter.Q.value = 0.8;
    const exhaustGain = ctx.createGain(); exhaustGain.gain.value = 0.05;
    const exhaustSrc = mkLoop();
    exhaustSrc.connect(exhaustFilter); exhaustFilter.connect(exhaustGain); exhaustGain.connect(engineGain);

    const effectsGain = ctx.createGain(); effectsGain.gain.value = this.volumes.effects;
    effectsGain.connect(master);

    // turbo whistle
    const turboOsc = ctx.createOscillator(); turboOsc.type = 'sine'; turboOsc.frequency.value = 1400;
    const turboGain = ctx.createGain(); turboGain.gain.value = 0;
    turboOsc.connect(turboGain); turboGain.connect(effectsGain);

    // tyre screech
    const screechFilter = ctx.createBiquadFilter(); screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 920; screechFilter.Q.value = 7;
    const screechGain = ctx.createGain(); screechGain.gain.value = 0;
    const screechSrc = mkLoop();
    screechSrc.connect(screechFilter); screechFilter.connect(screechGain); screechGain.connect(effectsGain);

    // wind
    const windFilter = ctx.createBiquadFilter(); windFilter.type = 'lowpass'; windFilter.frequency.value = 520;
    const windGain = ctx.createGain(); windGain.gain.value = 0;
    const windSrc = mkLoop();
    windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(effectsGain);

    // rain
    const rainFilter = ctx.createBiquadFilter(); rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1900; rainFilter.Q.value = 0.45;
    const rainGain = ctx.createGain(); rainGain.gain.value = 0;
    const rainSrc = mkLoop();
    rainSrc.connect(rainFilter); rainFilter.connect(rainGain); rainGain.connect(effectsGain);

    // menu music bus (generative pads, see startMenuMusic)
    const musicBus = ctx.createGain();
    musicBus.gain.value = 0;
    musicBus.connect(master);

    for (const src of [osc1, osc2, osc3, exhaustSrc, turboOsc, screechSrc, windSrc, rainSrc]) src.start();

    this.nodes = {
      master, engineGain, engineFilter, osc1, osc2, osc3,
      exhaustFilter, exhaustGain, effectsGain, turboOsc, turboGain,
      screechGain, windGain, rainGain, noiseBuf, musicBus,
    };
  }

  setVolumes({ master, engine, effects, music }) {
    if (master !== undefined) this.volumes.master = master;
    if (engine !== undefined) this.volumes.engine = engine;
    if (effects !== undefined) this.volumes.effects = effects;
    if (music !== undefined) this.volumes.music = music;
    if (!this.nodes) return;
    const t = this.ctx.currentTime;
    this.nodes.master.gain.setTargetAtTime(this.muted ? 0 : this.volumes.master, t, 0.05);
    this.nodes.engineGain.gain.setTargetAtTime(this.volumes.engine * 0.9, t, 0.05);
    this.nodes.effectsGain.gain.setTargetAtTime(this.volumes.effects, t, 0.05);
    if (this.musicOn) this.nodes.musicBus.gain.setTargetAtTime(this.volumes.music * 0.5, t, 0.08);
  }

  setMuted(m) {
    this.muted = m;
    if (this.nodes) this.nodes.master.gain.setTargetAtTime(m ? 0 : this.volumes.master, this.ctx.currentTime, 0.03);
  }

  _noiseBurst({ dur = 0.1, gain = 0.2, type = 'bandpass', freq = 800, q = 1, when = 0, pan = 0 }) {
    if (!this.nodes) return;
    const ctx = this.ctx, n = this.nodes;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = n.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.5;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    let out = g;
    if (pan !== 0 && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = pan;
      g.connect(p); out = p;
    }
    src.connect(f); f.connect(g); out.connect(n.effectsGain);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  thud(intensity = 1) {
    if (!this.nodes) return;
    const ctx = this.ctx, n = this.nodes;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(72, t0);
    osc.frequency.exponentialRampToValueAtTime(38, t0 + 0.16);
    const g = ctx.createGain();
    const vol = Math.min(0.85, 0.18 * intensity);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
    osc.connect(g); g.connect(n.effectsGain);
    osc.start(t0); osc.stop(t0 + 0.25);
    this._noiseBurst({ dur: 0.12, gain: vol * 0.5, type: 'lowpass', freq: 420 });
  }

  backfire() {
    this._noiseBurst({ dur: 0.16, gain: 0.5, type: 'lowpass', freq: 950 });
    this._noiseBurst({ dur: 0.06, gain: 0.28, type: 'bandpass', freq: 2100, q: 1.2, when: 0.03 });
    this._noiseBurst({ dur: 0.05, gain: 0.16, type: 'bandpass', freq: 2700, q: 1.4, when: 0.09 });
  }

  triggerBOV(intensity = 0.6) {
    // blow-off valve flutter: a quick series of chirped noise releases
    const n = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      this._noiseBurst({
        dur: 0.05, gain: 0.16 * intensity * (1 - i * 0.18), type: 'highpass', freq: 2600,
        when: i * 0.045, pan: (Math.random() - 0.5) * 0.4,
      });
    }
  }

  shiftClunk() {
    this._noiseBurst({ dur: 0.06, gain: 0.14, type: 'lowpass', freq: 300 });
  }

  blip(freq = 440, dur = 0.12, gain = 0.18) {
    if (!this.nodes) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = 'square'; osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g); g.connect(this.nodes.effectsGain);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }


  /** Generative menu music: slow Am–F–C–G pads with sparse pentatonic plucks. */
  startMenuMusic() {
    if (!this.ctx || !this.nodes) { this.musicOn = true; return; }
    if (this.musicOn && this._musicTimer) return;
    this.musicOn = true;
    const t = this.ctx.currentTime;
    this.nodes.musicBus.gain.cancelScheduledValues(t);
    this.nodes.musicBus.gain.setTargetAtTime(this.muted ? 0 : this.volumes.music * 0.5, t, 0.6);
    const chords = [
      [110.0, 164.8, 220.0, 261.6],   // Am
      [87.3, 130.8, 174.6, 220.0],    // F
      [130.8, 196.0, 261.6, 329.6],   // C
      [98.0, 146.8, 196.0, 246.9],    // G
    ];
    const scale = [220, 261.6, 329.6, 392.0, 440, 523.3, 659.3];
    const playChord = () => {
      if (!this.musicOn) return;
      const ctx = this.ctx, bus = this.nodes.musicBus;
      const t0 = ctx.currentTime + 0.05;
      const chord = chords[this._musicStep % chords.length];
      this._musicStep++;
      for (const freq of chord) {
        for (const det of [-4, 3]) {
          const o = ctx.createOscillator();
          o.type = 'triangle';
          o.frequency.value = freq;
          o.detune.value = det;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0, t0);
          g.gain.linearRampToValueAtTime(0.055, t0 + 1.4);
          g.gain.setValueAtTime(0.055, t0 + 3.4);
          g.gain.linearRampToValueAtTime(0, t0 + 5.2);
          const f = ctx.createBiquadFilter();
          f.type = 'lowpass'; f.frequency.value = 900;
          o.connect(f); f.connect(g); g.connect(bus);
          o.start(t0); o.stop(t0 + 5.4);
          this._musicSources.push(o);
        }
      }
      // sparse melody plucks
      const plucks = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < plucks; i++) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = scale[Math.floor(Math.random() * scale.length)];
        const g = ctx.createGain();
        const pt = t0 + 0.4 + Math.random() * 3.4;
        g.gain.setValueAtTime(0, pt);
        g.gain.linearRampToValueAtTime(0.05, pt + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, pt + 1.1);
        o.connect(g); g.connect(bus);
        o.start(pt); o.stop(pt + 1.3);
        this._musicSources.push(o);
      }
      if (this._musicSources.length > 80) this._musicSources.splice(0, 40);
      this._musicTimer = setTimeout(playChord, 4300);
    };
    playChord();
  }

  stopMenuMusic() {
    this.musicOn = false;
    if (this._musicTimer) { clearTimeout(this._musicTimer); this._musicTimer = null; }
    if (this.nodes && this.ctx) {
      const t = this.ctx.currentTime;
      this.nodes.musicBus.gain.setTargetAtTime(0, t, 0.15);
      const srcs = this._musicSources; this._musicSources = [];
      setTimeout(() => { for (const o of srcs) { try { o.stop(); } catch (e) {} } }, 700);
    }
  }

  update(state, carDef, events, opts = {}) {
    if (!this.nodes || !state) return;
    const ctx = this.ctx, n = this.nodes, t = ctx.currentTime;
    const rpm = state.rpm || 900;
    const cyl = carDef.engineSound?.cylinders || 4;
    const timbre = carDef.engineSound?.timbre || 1;
    const boxer = carDef.engineSound?.boxer;
    const fireHz = (rpm / 60) * (cyl / 2) * timbre;
    let wobble = 1;
    if (boxer) wobble = 1 + 0.035 * Math.sin(t * rpm * 0.11); // uneven boxer thrum
    n.osc1.frequency.setTargetAtTime(Math.max(18, fireHz * wobble), t, 0.03);
    n.osc2.frequency.setTargetAtTime(Math.max(12, fireHz * 0.5 * wobble), t, 0.03);
    n.osc3.frequency.setTargetAtTime(Math.max(30, fireHz * 2.02), t, 0.03);
    const throttle = state.throttle || 0;
    n.engineFilter.frequency.setTargetAtTime(320 + rpm * 0.30 + (state.boostNorm || 0) * 950, t, 0.05);
    n.exhaustFilter.frequency.setTargetAtTime(240 + rpm * 0.16, t, 0.08);
    n.exhaustGain.gain.setTargetAtTime(0.03 + throttle * 0.10, t, 0.06);
    n.engineGain.gain.setTargetAtTime(this.volumes.engine * (0.55 + throttle * 0.55), t, 0.05);

    // turbo whistle follows boost
    const boost = state.boostNorm || 0;
    n.turboOsc.frequency.setTargetAtTime(850 + boost * 2400 + rpm * 0.06, t, 0.06);
    n.turboGain.gain.setTargetAtTime(boost * (0.15 + throttle * 0.85) * 0.045, t, 0.07);

    // tyre screech from lateral slip on hard surfaces
    let screech = 0;
    if (state.wheels) {
      for (const w of state.wheels) {
        if (w.contact && (w.surfKey === 'tarmac' || w.surfKey === 'ice') && Math.abs(w.vr) > 2.4) {
          screech = Math.max(screech, Math.min(0.14, (Math.abs(w.vr) - 2.4) * 0.014));
        }
      }
    }
    n.screechGain.gain.setTargetAtTime(screech, t, 0.05);

    // wind
    const v = state.speedMs || 0;
    n.windGain.gain.setTargetAtTime(Math.min(0.20, Math.pow(v / 48, 2) * 0.16), t, 0.12);

    // rain loop
    const rainLevel = opts.rainLevel || 0;
    n.rainGain.gain.setTargetAtTime(rainLevel * 0.10, t, 0.2);

    // gravel pinging the underbody
    this._pingTimer -= 1 / 60;
    const looseSurface = state.surface === 'road' || state.surface === 'shoulder' || state.surface === 'offroad';
    const pingSurf = state.surfKey === 'gravel' || state.surfKey === 'mud' || state.surface === 'offroad';
    if (looseSurface && pingSurf && v > 6 && this._pingTimer <= 0) {
      this._pingTimer = 0.05 + Math.random() * 0.22;
      this._noiseBurst({
        dur: 0.03, gain: 0.015 + Math.random() * 0.05, type: 'highpass', freq: 3400,
        pan: (Math.random() - 0.5) * 1.2,
      });
    }

    if (events) {
      if (events.liftOff > 0) this.triggerBOV(0.4 + events.liftOff * 0.6);
      if (events.backfire) this.backfire();
      if (events.shifted) this.shiftClunk();
      if (events.landed > 0) this.thud(Math.min(2.2, events.landed * 0.28));
      if (events.scrape && Math.random() < 0.4) {
        this._noiseBurst({ dur: 0.09, gain: 0.07, type: 'bandpass', freq: 1400, q: 2 });
      }
    }
  }
}
