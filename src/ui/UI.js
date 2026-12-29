// RALLYGON UI controller: menus, garage/track cards, settings, HUD, tachometer, minimap, notes.
import { CARS, getCar, TIRE_COMPOUNDS, COMPOUND_IDS, defaultSetupForCompound } from '../cars/carDefinitions.js';
import { STAGES, getStage } from '../tracks/stageDefinitions.js';
import { tt, formatTime, formatDelta, normalizeLang } from '../i18n/translations.js';

const STORAGE_KEY = 'rallygon-settings-v1';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

function defaultSettings() {
  const setups = {};
  for (const c of CARS) setups[c.id] = defaultSetupForCompound(getStage('finland').suggestedCompound);
  return {
    lang: 'ru',
    volumes: { master: 0.9, engine: 0.9, effects: 0.9, voice: 0.9, music: 0.7 },
    voiceOn: true,
    voiceRate: 1.18,
    bloom: true,
    shadows: true,
    quality: 'high',
    resolutionScale: 1,
    fov: 64,
    shakeAmount: 1,
    musicOn: true,
    units: 'kmh',
    steeringSens: 1,
    showNotes: true,
    weather: 'auto',
    defaultCamera: 0,
    selectedCarId: 'groupb',
    selectedStageId: 'finland',
    setups,
    bestTimes: {},
  };
}

function loadSettings() {
  const base = defaultSettings();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw);
    const merged = {
      ...base, ...saved,
      volumes: { ...base.volumes, ...(saved.volumes || {}) },
      setups: { ...base.setups, ...(saved.setups || {}) },
      bestTimes: { ...(saved.bestTimes || {}) },
    };
    if (saved.shakeAmount === undefined) merged.shakeAmount = saved.shake === false ? 0 : 1;
    return merged;
  } catch (e) { return base; }
}

const STAGE_SWATCH = {
  finland: 'linear-gradient(135deg,#7db3e8 0%,#bfe0f2 34%,#5d7a3c 62%,#2e4a22 100%)',
  monte: 'linear-gradient(135deg,#2c3a66 0%,#f2a65e 45%,#8a6a4a 70%,#5c4a3a 100%)',
  wales: 'linear-gradient(135deg,#5a6672 0%,#9aa5ac 40%,#4c6636 75%,#35492a 100%)',
};

export class UI {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.settings = loadSettings();
    this.lang = normalizeLang(this.settings.lang);
    this.stageLengths = {};
    this._noteTimer = null;
    this._flashTimer = null;
    this._toastTimer = null;
    this._savedTimer = null;
    this.minimap = null;
    this._buildTachTicks();
    this._bindAll();
    this.applyLanguage(this.lang, false);
    this.renderTracks();
    this.renderCars();
    this.refreshSetupPanel();
    this._syncSettingsControls();
  }

  t(key, params) { return tt(this.lang, key, params); }

  save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings)); } catch (e) {}
  }

  setBestTime(stageId, seconds) {
    const prev = this.settings.bestTimes[stageId];
    if (prev === undefined || seconds < prev) {
      this.settings.bestTimes[stageId] = seconds;
      this.save();
      return { isRecord: true, best: seconds, previous: prev };
    }
    return { isRecord: false, best: prev, previous: prev };
  }

  getBestTime(stageId) { return this.settings.bestTimes[stageId]; }

  /* ---------------- language ---------------- */
  applyLanguage(lang, save = true) {
    this.lang = normalizeLang(lang);
    this.settings.lang = this.lang;
    document.documentElement.lang = this.lang;
    for (const el of $$('[data-i18n]')) {
      const key = el.getAttribute('data-i18n');
      el.textContent = tt(this.lang, key);
    }
    for (const btn of $$('.lang-btn')) {
      btn.classList.toggle('active', btn.getAttribute('data-lang') === this.lang);
    }
    if (save) this.save();
    this.renderTracks();
    this.renderCars();
    this.refreshSetupPanel();
    this.refreshShowcase();
    this._updateSpeedUnit();
    if (this.cb.onLanguageChanged) this.cb.onLanguageChanged(this.lang);
  }

  _updateSpeedUnit() {
    const el = $('#hud-speed-unit');
    if (el) el.textContent = this.settings.units === 'mph' ? tt(this.lang, 'common.mph') : tt(this.lang, 'common.kt');
  }

  refreshShowcase() {
    const el = $('#menu-showcase');
    if (!el) return;
    const car = getCar(this.settings.selectedCarId);
    const stage = getStage(this.settings.selectedStageId);
    const best = this.settings.bestTimes[stage.id];
    el.textContent = `${(car.name[this.lang] || car.name.en) || car.name.en} · ${(stage.name[this.lang] || stage.name.en) || stage.name.en}` +
      (best ? ` · ${this.t('hud.best')} ${formatTime(best)}` : '');
  }

  /* ---------------- screens ---------------- */
  showScreen(name) {
    for (const s of ['main', 'tracks', 'garage', 'settings', 'help']) {
      const el = $(`#screen-${s}`);
      if (el) el.classList.toggle('hidden', s !== name);
    }
    if (name === 'garage') { this.renderCars(); this.refreshSetupPanel(); }
    if (name === 'tracks') this.renderTracks();
  }

  setLoadingVisible(v) {
    $('#loading-screen').classList.toggle('hidden', !v);
    document.body.classList.toggle('loading', v);
  }

  setLoading(frac, key) {
    $('#load-bar-fill').style.width = `${Math.round(frac * 100)}%`;
    if (key) $('#load-status').textContent = tt(this.lang, key);
  }

  logLoad(key) {
    const log = $('#load-log');
    const div = document.createElement('div');
    div.textContent = '▸ ' + tt(this.lang, key);
    log.appendChild(div);
  }

  showHUD(v) {
    $('#hud').classList.toggle('hidden', !v);
    document.body.classList.toggle('racing', v);
    if (!v) this.hideNote();
  }

  /* ---------------- cards ---------------- */
  setStageLengths(map) {
    this.stageLengths = map || {};
    this.renderTracks();
  }

  renderTracks() {
    const wrap = $('#track-cards');
    if (!wrap) return;
    wrap.innerHTML = '';
    for (const st of STAGES) {
      const card = document.createElement('button');
      card.className = 'card' + (this.settings.selectedStageId === st.id ? ' selected' : '');
      card.setAttribute('data-selected-label', this.t('garage.selected'));
      const len = this.stageLengths[st.id];
      const best = this.settings.bestTimes[st.id];
      card.innerHTML = `
        <div class="card-swatch" style="background:${STAGE_SWATCH[st.id]}"><div class="swatch-car">${this.lang === 'ru' ? 'ЭТАП' : 'STAGE'}</div></div>
        <h3>${(st.name[this.lang] || st.name.en)}</h3>
        <div class="card-sub">${tt(this.lang, st.surfaceLabelKey)} · ${len ? `${this.t('tracks.length')} ${(len / 1000).toFixed(2)} km` : ''}</div>
        <p>${(st.description[this.lang] || st.description.en)}</p>
        <div class="card-meta"><span class="chip">${(st.features[this.lang] || st.features.en)}</span></div>
        ${best ? `<div class="best-line">${this.t('hud.best')}: ${formatTime(best)}</div>` : ''}
      `;
      card.addEventListener('click', () => {
        this.settings.selectedStageId = st.id;
        // suggested tyre compound for the surface
        const setup = this.settings.setups[this.settings.selectedCarId];
        if (setup) setup.compound = st.suggestedCompound;
        this.save();
        if (this.cb.onSelectStage) this.cb.onSelectStage(st.id);
        this.renderTracks();
        this.refreshSetupPanel();
        this.showScreen('garage');
      });
      wrap.appendChild(card);
    }
    const stage = getStage(this.settings.selectedStageId);
    const line = $('#garage-stage-line');
    if (line) line.textContent = (stage.name[this.lang] || stage.name.en);
    this.refreshShowcase();
  }

  renderCars() {
    const wrap = $('#car-cards');
    if (!wrap) return;
    wrap.innerHTML = '';
    for (const car of CARS) {
      const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
      const card = document.createElement('button');
      card.className = 'card' + (this.settings.selectedCarId === car.id ? ' selected' : '');
      card.setAttribute('data-selected-label', this.t('garage.selected'));
      card.innerHTML = `
        <div class="card-swatch" style="background:linear-gradient(120deg,${hex(car.colors.paint)} 0%,${hex(car.colors.accent)} 130%)"><div class="swatch-car">${(car.shortName[this.lang] || car.shortName.en)}</div></div>
        <h3>${(car.name[this.lang] || car.name.en)}</h3>
        <div class="card-sub">${(car.origin[this.lang] || car.origin.en)}</div>
        <p>${(car.description[this.lang] || car.description.en)}</p>
        <div class="specs-grid">
          <span class="sp-label">${this.t('specs.power')}</span><span class="sp-val">${car.powerHP} hp</span>
          <span class="sp-label">${this.t('specs.weight')}</span><span class="sp-val">${car.weight} kg</span>
          <span class="sp-label">${this.t('specs.drive')}</span><span class="sp-val">${car.drivetrain}</span>
          <span class="sp-label">${this.t('specs.gearbox')}</span><span class="sp-val">${(car.gearboxKind[this.lang] || car.gearboxKind.en)}</span>
          <span class="sp-label">${this.t('specs.zero100')}</span><span class="sp-val">${car.zero100.toFixed(1)} ${this.t('common.sec')}</span>
          <span class="sp-label">${this.t('specs.topSpeed')}</span><span class="sp-val">${car.topSpeedKmh} ${this.t('common.kt')}</span>
        </div>
      `;
      card.addEventListener('click', () => {
        this.settings.selectedCarId = car.id;
        this.save();
        if (this.cb.onSelectCar) this.cb.onSelectCar(car.id);
        this.renderCars();
        this.refreshSetupPanel();
      });
      wrap.appendChild(card);
    }
  }

  getSetup() {
    return this.settings.setups[this.settings.selectedCarId] || defaultSetupForCompound('gravel');
  }

  refreshSetupPanel() {
    const setup = this.getSetup();
    const stiff = $('#setup-stiffness'), brake = $('#setup-brake');
    if (stiff) { stiff.value = Math.round((setup.stiffness ?? 1) * 100); $('#setup-stiffness-val').textContent = `${Math.round((setup.stiffness ?? 1) * 100)}%`; }
    if (brake) {
      const b = Math.round((setup.brakeBias ?? 0.62) * 100);
      brake.value = b;
      $('#setup-brake-val').textContent = `${b} / ${100 - b}`;
    }
    for (const btn of $$('#gearbox-mode-row .seg-btn')) {
      btn.classList.toggle('active', btn.getAttribute('data-gearbox') === (setup.gearboxMode || 'auto'));
    }
    const row = $('#compound-row');
    if (row) {
      row.innerHTML = '';
      for (const cid of COMPOUND_IDS) {
        const comp = TIRE_COMPOUNDS[cid];
        const btn = document.createElement('button');
        btn.className = 'seg-btn' + (setup.compound === cid ? ' active' : '');
        btn.textContent = (comp.name[this.lang] || comp.name.en);
        btn.addEventListener('click', () => {
          setup.compound = cid;
          this.save();
          this.refreshSetupPanel();
          if (this.cb.onSetupChanged) this.cb.onSetupChanged(setup);
        });
        row.appendChild(btn);
      }
      const cur = TIRE_COMPOUNDS[setup.compound] || TIRE_COMPOUNDS.gravel;
      $('#compound-desc').textContent = tt(this.lang, cur.descKey);
    }
  }

  /* ---------------- settings ---------------- */
  _syncSettingsControls() {
    const v = this.settings.volumes;
    const set = (id, val, labelId) => {
      const el = $(id); if (!el) return;
      el.value = Math.round(val * 100);
      const lab = $(labelId); if (lab) lab.textContent = `${Math.round(val * 100)}%`;
    };
    set('#vol-master', v.master, '#vol-master-val');
    set('#vol-engine', v.engine, '#vol-engine-val');
    set('#vol-effects', v.effects, '#vol-effects-val');
    set('#vol-voice', v.voice, '#vol-voice-val');
    set('#vol-music', v.music ?? 0.7, '#vol-music-val');
    const setRange = (id, val, labelId, fmt) => {
      const el = $(id); if (!el) return;
      el.value = val;
      const lab = $(labelId); if (lab) lab.textContent = fmt(val);
    };
    setRange('#set-resolution', Math.round((this.settings.resolutionScale ?? 1) * 100), '#set-resolution-val', (x) => `${x}%`);
    setRange('#set-fov', this.settings.fov ?? 64, '#set-fov-val', (x) => `${x}°`);
    setRange('#set-shake-amount', Math.round((this.settings.shakeAmount ?? 1) * 100), '#set-shake-val', (x) => `${x}%`);
    setRange('#set-voice-rate', Math.round((this.settings.voiceRate ?? 1.18) * 100), '#set-voice-rate-val', (x) => `${(x / 100).toFixed(2)}×`);
    setRange('#set-steering-sens', Math.round((this.settings.steeringSens ?? 1) * 100), '#set-steering-sens-val', (x) => `${x}%`);
    const chk = (id, val) => { const el = $(id); if (el) el.checked = !!val; };
    chk('#set-voice-on', this.settings.voiceOn);
    chk('#set-bloom', this.settings.bloom);
    chk('#set-shadows', this.settings.shadows);
    chk('#set-music-on', this.settings.musicOn !== false);
    chk('#set-show-notes', this.settings.showNotes !== false);
    for (const btn of $$('#camera-default-row .seg-btn')) {
      btn.classList.toggle('active', Number(btn.getAttribute('data-cam')) === this.settings.defaultCamera);
    }
    for (const btn of $$('#quality-row .seg-btn')) {
      btn.classList.toggle('active', btn.getAttribute('data-quality') === (this.settings.quality || 'high'));
    }
    for (const btn of $$('#units-row .seg-btn')) {
      btn.classList.toggle('active', btn.getAttribute('data-units') === (this.settings.units || 'kmh'));
    }
    for (const btn of $$('#weather-row .seg-btn')) {
      btn.classList.toggle('active', btn.getAttribute('data-weather') === (this.settings.weather || 'auto'));
    }
    this._updateSpeedUnit();
  }

  _notifySettings() {
    this.save();
    if (this.cb.onSettingsChanged) this.cb.onSettingsChanged(this.settings);
    const msg = $('#settings-saved-msg');
    if (msg) {
      msg.classList.add('show');
      clearTimeout(this._savedTimer);
      this._savedTimer = setTimeout(() => msg.classList.remove('show'), 1400);
    }
  }

  /* ---------------- tachometer ---------------- */
  _buildTachTicks() {
    const g = $('#tach-ticks');
    if (!g) return;
    const NS = 'http://www.w3.org/2000/svg';
    const cx = 100, cy = 100;
    for (let i = 0; i <= 24; i++) {
      const frac = i / 24;
      const ang = (-120 + 240 * frac) * Math.PI / 180;
      const major = i % 3 === 0;
      const r1 = major ? 66 : 72, r2 = 79;
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', cx + Math.sin(ang) * r1);
      line.setAttribute('y1', cy - Math.cos(ang) * r1);
      line.setAttribute('x2', cx + Math.sin(ang) * r2);
      line.setAttribute('y2', cy - Math.cos(ang) * r2);
      line.setAttribute('class', 'tach-tick' + (frac > 0.82 ? ' red' : ''));
      g.appendChild(line);
      if (major) {
        const txt = document.createElementNS(NS, 'text');
        txt.setAttribute('x', cx + Math.sin(ang) * 54);
        txt.setAttribute('y', cy - Math.cos(ang) * 54 + 4);
        txt.setAttribute('class', 'tach-num');
        txt.setAttribute('text-anchor', 'middle');
        txt.textContent = String(Math.round(frac * 8));
        g.appendChild(txt);
      }
    }
  }

  /* ---------------- minimap ---------------- */
  setMinimap(track) {
    const W = 190, H = 128;
    const off = document.createElement('canvas');
    off.width = W; off.height = H;
    const ctx = off.getContext('2d');
    const b = track.bounds;
    const rangeX = Math.max(1, b.maxX - b.minX), rangeZ = Math.max(1, b.maxZ - b.minZ);
    const scale = Math.min(W / rangeX, H / rangeZ);
    const ox = (W - rangeX * scale) / 2 - b.minX * scale;
    const oz = (H - rangeZ * scale) / 2 - b.minZ * scale;
    const toMap = (x, z) => [x * scale + ox, z * scale + oz];
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= W; gx += 19) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
    for (let gz = 0; gz <= H; gz += 19) { ctx.beginPath(); ctx.moveTo(0, gz); ctx.lineTo(W, gz); ctx.stroke(); }
    ctx.strokeStyle = '#e8ecf1';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    track.positions.forEach((p, i) => {
      const [x, y] = toMap(p.x, p.z);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    // splits at 25/50/75%
    ctx.fillStyle = '#ffcc00';
    for (const f of [0.25, 0.5, 0.75]) {
      const idx = Math.min(track.count - 1, Math.floor(f * (track.count - 1)));
      const p = track.positions[idx];
      const [x, y] = toMap(p.x, p.z);
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    }
    // start marker
    const s0 = track.positions[0];
    const [sx, sy] = toMap(s0.x, s0.z);
    ctx.fillStyle = '#2bff5e';
    ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill();
    this.minimap = { img: off, toMap, W, H };
  }

  drawMinimap(carX, carZ) {
    const cv = $('#minimap');
    if (!cv || !this.minimap) return;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, this.minimap.W, this.minimap.H);
    ctx.drawImage(this.minimap.img, 0, 0);
    const [x, y] = this.minimap.toMap(carX, carZ);
    ctx.fillStyle = '#e10600';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  /* ---------------- HUD ---------------- */
  showNote(note, text) {
    const card = $('#note-card');
    $('#note-icon').textContent = note.icon || '';
    $('#note-text').textContent = text;
    card.classList.remove('hidden');
    // restart CSS animation
    card.style.animation = 'none';
    void card.offsetWidth;
    card.style.animation = '';
    clearTimeout(this._noteTimer);
    this._noteTimer = setTimeout(() => this.hideNote(), 3400);
  }

  hideNote() { const c = $('#note-card'); if (c) c.classList.add('hidden'); }

  flashCenter(text, ms = 1700) {
    const el = $('#center-flash');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }

  toast(text, ms = 2600) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }

  setCountdown(text, isGo = false) {
    const el = $('#countdown');
    el.textContent = text;
    el.classList.remove('hidden');
    el.classList.toggle('go', isGo);
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }

  hideCountdown() { $('#countdown').classList.add('hidden'); }

  updateHUD(state, info) {
    if (!state) return;
    const frac = Math.min(1.04, Math.max(0, info.rpmFrac || 0));
    const angle = -120 + 240 * frac;
    const needle = $('#tach-needle');
    if (needle) needle.setAttribute('transform', `rotate(${angle} 100 100)`);
    const rpmText = $('#tach-rpm');
    if (rpmText) rpmText.textContent = `${Math.round((state.rpm || 0) / 100) / 10}`;
    const lights = $$('#shift-lights .sl');
    const thresholds = [0.66, 0.74, 0.82, 0.89, 0.95];
    lights.forEach((el, i) => el.classList.toggle('on', frac > thresholds[i]));
    $('#shift-lights').classList.toggle('limiter', !!state.limiter);

    const gearEl = $('#hud-gear');
    gearEl.textContent = state.gear < 0 ? 'R' : String(state.gear);
    gearEl.classList.toggle('rev', state.gear < 0);
    const mph = this.settings.units === 'mph';
    $('#hud-speed').textContent = String(Math.round((state.speedKmh || 0) * (mph ? 0.621371 : 1)));
    this._updateSpeedUnit();
    $('#hud-time').textContent = formatTime(info.timeSec || 0);
    const splitEl = $('#hud-split');
    if (info.splitText) {
      splitEl.textContent = info.splitText;
      splitEl.className = 'hud-split' + (info.splitBad ? ' bad' : '');
    }
    const bestToShow = info.bestSec;
    $('#hud-best').textContent = bestToShow ? `${this.t('hud.best')}: ${formatTime(bestToShow)}` : '';

    $('#bar-throttle').style.width = `${Math.round((state.throttle || 0) * 100)}%`;
    $('#bar-brake').style.width = `${Math.round((state.brake || 0) * 100)}%`;
    $('#bar-hand').style.width = state.handbrake ? '100%' : '0%';
    $('#bar-boost').style.width = `${Math.round((info.boostFrac || 0) * 100)}%`;

    const length = info.length || 1;
    const progress = Math.min(100, Math.max(0, (state.s / length) * 100));
    $('#progress-fill').style.width = `${progress}%`;
    $('#hud-progress-pct').textContent = `${Math.floor(progress)}%`;
    const left = Math.max(0, length - state.s);
    $('#hud-dist-left').textContent = `${(left / 1000).toFixed(2)} km`;
    if (info.stageName) $('#hud-stage-name').textContent = info.stageName;

    let surfKey = 'surface.offroad';
    if (state.onIce) surfKey = 'surface.ice';
    else if (state.surfKey && ['gravel', 'tarmac', 'mud'].includes(state.surfKey)) surfKey = `surface.${state.surfKey}`;
    else if (state.surface === 'shoulder') surfKey = 'surface.shoulder';
    else if (state.surface === 'road' && state.surfKey) surfKey = `surface.${state.surfKey}`;
    $('#hud-surface').textContent = tt(this.lang, surfKey);
    if (info.cameraName) $('#hud-camera').textContent = info.cameraName;
    if (info.cameraWord) { const w = $('#hud-camera-label'); if (w) w.textContent = info.cameraWord; }
    if (info.gearboxModeText) $('#hud-gearbox-mode').textContent = info.gearboxModeText;
    if (info.carPos) this.drawMinimap(info.carPos.x, info.carPos.z);
  }

  /* ---------------- pause / finish ---------------- */
  showPause(infoText) {
    $('#pause-info').textContent = infoText || '';
    $('#pause-screen').classList.remove('hidden');
  }

  hidePause() { $('#pause-screen').classList.add('hidden'); }

  showFinish(data) {
    $('#finish-total').textContent = formatTime(data.total);
    $('#finish-best').textContent = formatTime(data.best);
    $('#finish-where').textContent = data.where || '';
    $('#finish-record').classList.toggle('hidden', !data.isRecord);
    const wrap = $('#finish-splits');
    wrap.innerHTML = '';
    data.splits.forEach((sp, i) => {
      const row = document.createElement('div');
      row.className = 'sp-row';
      const label = i === data.splits.length - 1 ? this.t('hud.finalSplit') : `${this.t('hud.split')} ${i + 1}`;
      let delta = '';
      if (sp.delta !== null && sp.delta !== undefined && Number.isFinite(sp.delta)) {
        delta = ` <span class="${sp.delta <= 0 ? 'delta-good' : 'delta-bad'}">(${formatDelta(sp.delta)})</span>`;
      }
      row.innerHTML = `<span>${label}</span><b>${formatTime(sp.time)}${delta}</b>`;
      wrap.appendChild(row);
    });
    $('#finish-screen').classList.remove('hidden');
  }

  hideFinish() { $('#finish-screen').classList.add('hidden'); }

  /* ---------------- bindings ---------------- */
  _bindAll() {
    for (const btn of $$('.lang-btn')) {
      btn.addEventListener('click', () => this.applyLanguage(btn.getAttribute('data-lang')));
    }
    for (const btn of $$('[data-nav]')) {
      btn.addEventListener('click', () => this.showScreen(btn.getAttribute('data-nav')));
    }
    for (const btn of $$('[data-back]')) {
      btn.addEventListener('click', () => this.showScreen(btn.getAttribute('data-back')));
    }
    $('#btn-race-start')?.addEventListener('click', () => { if (this.cb.onStartRace) this.cb.onStartRace(); });
    $('#btn-resume')?.addEventListener('click', () => { if (this.cb.onResume) this.cb.onResume(); });
    $('#btn-restart-stage')?.addEventListener('click', () => { if (this.cb.onRestart) this.cb.onRestart(); });
    $('#btn-quit-menu')?.addEventListener('click', () => { if (this.cb.onQuitToMenu) this.cb.onQuitToMenu(); });
    $('#btn-again')?.addEventListener('click', () => { if (this.cb.onRestart) this.cb.onRestart(); });
    $('#btn-finish-menu')?.addEventListener('click', () => { if (this.cb.onQuitToMenu) this.cb.onQuitToMenu(); });

    // setup controls
    $('#setup-stiffness')?.addEventListener('input', (e) => {
      const setup = this.getSetup();
      setup.stiffness = Number(e.target.value) / 100;
      $('#setup-stiffness-val').textContent = `${e.target.value}%`;
      this.save();
      if (this.cb.onSetupChanged) this.cb.onSetupChanged(setup);
    });
    $('#setup-brake')?.addEventListener('input', (e) => {
      const setup = this.getSetup();
      const v = Number(e.target.value);
      setup.brakeBias = v / 100;
      $('#setup-brake-val').textContent = `${v} / ${100 - v}`;
      this.save();
      if (this.cb.onSetupChanged) this.cb.onSetupChanged(setup);
    });
    for (const btn of $$('#gearbox-mode-row .seg-btn')) {
      btn.addEventListener('click', () => {
        const setup = this.getSetup();
        setup.gearboxMode = btn.getAttribute('data-gearbox');
        this.save();
        this.refreshSetupPanel();
        if (this.cb.onSetupChanged) this.cb.onSetupChanged(setup);
      });
    }

    // settings controls
    const volBind = (id, key) => {
      $(id)?.addEventListener('input', (e) => {
        this.settings.volumes[key] = Number(e.target.value) / 100;
        this._syncSettingsControls();
        this._notifySettings();
      });
    };
    volBind('#vol-master', 'master');
    volBind('#vol-engine', 'engine');
    volBind('#vol-effects', 'effects');
    volBind('#vol-voice', 'voice');
    volBind('#vol-music', 'music');
    $('#set-voice-on')?.addEventListener('change', (e) => { this.settings.voiceOn = e.target.checked; this._notifySettings(); });
    $('#set-bloom')?.addEventListener('change', (e) => { this.settings.bloom = e.target.checked; this.settings.quality = 'custom'; this._syncSettingsControls(); this._notifySettings(); });
    $('#set-shadows')?.addEventListener('change', (e) => { this.settings.shadows = e.target.checked; this.settings.quality = 'custom'; this._syncSettingsControls(); this._notifySettings(); });
    $('#set-shake-amount')?.addEventListener('input', (e) => {
      this.settings.shakeAmount = Number(e.target.value) / 100;
      this._syncSettingsControls(); this._notifySettings();
    });
    for (const btn of $$('#camera-default-row .seg-btn')) {
      btn.addEventListener('click', () => {
        this.settings.defaultCamera = Number(btn.getAttribute('data-cam'));
        this._syncSettingsControls();
        this._notifySettings();
      });
    }
    // --- extended settings (v2) ---
    const sliderBind = (id, apply) => {
      $(id)?.addEventListener('input', (e) => { apply(Number(e.target.value)); this._syncSettingsControls(); this._notifySettings(); });
    };
    sliderBind('#set-resolution', (v) => { this.settings.resolutionScale = v / 100; this.settings.quality = 'custom'; });
    sliderBind('#set-fov', (v) => { this.settings.fov = v; });
    sliderBind('#set-voice-rate', (v) => { this.settings.voiceRate = v / 100; });
    sliderBind('#set-steering-sens', (v) => { this.settings.steeringSens = v / 100; });
    $('#set-music-on')?.addEventListener('change', (e) => { this.settings.musicOn = e.target.checked; this._notifySettings(); });
    $('#set-show-notes')?.addEventListener('change', (e) => { this.settings.showNotes = e.target.checked; this._notifySettings(); });
    const presets = {
      low: { bloom: false, shadows: false, resolutionScale: 0.7 },
      medium: { bloom: true, shadows: true, resolutionScale: 0.85 },
      high: { bloom: true, shadows: true, resolutionScale: 1 },
      ultra: { bloom: true, shadows: true, resolutionScale: 1 },
    };
    for (const btn of $$('#quality-row .seg-btn')) {
      btn.addEventListener('click', () => {
        const q = btn.getAttribute('data-quality');
        this.settings.quality = q;
        Object.assign(this.settings, presets[q] || {});
        this._syncSettingsControls();
        this._notifySettings();
      });
    }
    for (const btn of $$('#units-row .seg-btn')) {
      btn.addEventListener('click', () => {
        this.settings.units = btn.getAttribute('data-units');
        this._syncSettingsControls(); this._notifySettings();
      });
    }
    for (const btn of $$('#weather-row .seg-btn')) {
      btn.addEventListener('click', () => {
        this.settings.weather = btn.getAttribute('data-weather');
        this._syncSettingsControls(); this._notifySettings();
      });
    }
    $('#btn-reset-defaults')?.addEventListener('click', () => {
      const best = this.settings.bestTimes;
      this.settings = { ...defaultSettings(), bestTimes: best };
      this.save();
      this._syncSettingsControls();
      this.applyLanguage(this.lang, false);
      this._notifySettings();
      if (this.cb.onResetDefaults) this.cb.onResetDefaults(this.settings);
    });
  }
}

export { formatDelta };
