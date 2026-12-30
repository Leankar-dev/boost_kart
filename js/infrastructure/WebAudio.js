const SFX = ['engine', 'drift', 'boost', 'pickup', 'hit', 'wall', 'bump', 'land', 'count', 'go', 'shot', 'drop', 'shield', 'charge', 'click', 'move', 'lap', 'fence'];
const ENGINES = {
  fusca: { layers: [['fusca_idle', 39], ['fusca_mid', 75], ['fusca_high', 118]], idle: 40, top: 142, gears: [0.24, 0.46, 0.72, 1.3], gain: 0.62 },
};

export class WebAudio {
  constructor(settings, base = 'assets/audio/') {
    this.settings = settings; this.base = base;
    this.buffers = new Map(); this.last = new Map(); this.wanted = null;
    const unlock = () => { this._start(); this.ctx?.resume(); };
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlock, { capture: true });
    document.addEventListener('visibilitychange', () => { if (this.ctx) document.hidden ? this.ctx.suspend() : this.ctx.resume(); });
    settings.subscribe(() => this._volumes());
  }
  _start() {
    if (this.ctx) return;
    const Ctx = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    const gain = (to) => { const g = this.ctx.createGain(); g.connect(to); return g; };
    this.master = gain(this.ctx.destination); this.sfx = gain(this.master); this.bgm = gain(this.master);
    this._volumes();
    Promise.all(SFX.map((n) => this._buffer(n))).then(() => {
      this.engine = this._loop('engine'); this.skid = this._loop('drift');
    });
    this._playMusic();
  }
  _volumes() {
    if (!this.ctx) return;
    const s = this.settings.values, t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.master, t, 0.03);
    this.sfx.gain.setTargetAtTime(s.sfx, t, 0.03);
    this.bgm.gain.setTargetAtTime(s.music * 0.6, t, 0.03);
  }
  _buffer(name) {
    if (!this.buffers.has(name)) {
      this.buffers.set(name, fetch(`${this.base}${name}.wav`).then((r) => r.arrayBuffer()).then((b) => this.ctx.decodeAudioData(b)).catch(() => null));
    }
    return this.buffers.get(name);
  }
  _loop(name) {
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    g.gain.value = 0; src.loop = true;
    this._buffer(name).then((b) => { if (b) { src.buffer = b; src.start(); } });
    src.connect(g).connect(this.sfx);
    return { src, g };
  }
  async play(name, { volume = 1, rate = 1, gap = 0.05 } = {}) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - (this.last.get(name) ?? -9) < gap) return;
    this.last.set(name, now);
    const buf = await this._buffer(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate; g.gain.value = volume;
    src.connect(g).connect(this.sfx); src.start();
  }
  music(name) { if (this.wanted !== name) { this.wanted = name; this._playMusic(); } }
  async _playMusic() {
    if (!this.ctx) return;
    const name = this.wanted, t = this.ctx.currentTime;
    if (this.track) { const { src, g } = this.track; g.gain.setTargetAtTime(0, t, 0.15); src.stop(t + 0.8); this.track = null; }
    if (!name) return;
    const buf = await this._buffer(`music_${name}`);
    if (!buf || this.wanted !== name || this.track) return;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buf; src.loop = true; g.gain.value = 1;
    src.connect(g).connect(this.bgm); src.start();
    this.track = { src, g };
  }
  _motor(profile, k, t, r) {
    const E = ENGINES[profile];
    this.motors ??= new Map();
    if (!this.motors.has(profile)) this.motors.set(profile, { gear: 0, layers: E.layers.map(([name, f0]) => ({ f0, ...this._loop(name) })) });
    const M = this.motors.get(profile);
    if (k) {
      while (M.gear < E.gears.length - 1 && r > E.gears[M.gear]) M.gear++;
      while (M.gear > 0 && r < E.gears[M.gear - 1] * 0.86) M.gear--;
    }
    const low = M.gear ? E.gears[M.gear - 1] * 0.62 : 0, load = k ? Math.min(1, (r - low) / (Math.min(1.08, E.gears[M.gear]) - low)) : 0;
    const freq = E.idle + (E.top - E.idle) * Math.max(0, load) * (k?.grounded === false ? 1.12 : 1) + (k?.boostTime > 0 ? 14 : 0);
    M.layers.forEach((l, i) => {
      const prev = M.layers[i - 1]?.f0, next = M.layers[i + 1]?.f0, x = Math.log(freq), here = Math.log(l.f0);
      const w = x < here ? (prev ? Math.max(0, 1 - (here - x) / (here - Math.log(prev))) : 1) : next ? Math.max(0, 1 - (x - here) / (Math.log(next) - here)) : 1;
      l.src.playbackRate.setTargetAtTime(freq / l.f0, t, 0.05);
      l.g.gain.setTargetAtTime(k ? Math.sqrt(w) * E.gain * (0.55 + 0.45 * load) : 0, t, 0.05);
    });
  }
  vehicle(k) {
    if (!this.engine || !this.skid) return;
    const t = this.ctx.currentTime, r = k ? Math.abs(k.speed) / k.maxSpeed : 0, own = ENGINES[k?.def.engine];
    if (own) this._motor(k.def.engine, k, t, r);
    else for (const [id] of this.motors ?? []) this._motor(id, null, t, 0);
    this.engine.g.gain.setTargetAtTime(k && !own ? 0.16 + r * 0.16 : 0, t, 0.06);
    this.engine.src.playbackRate.setTargetAtTime(0.75 + r * 1.5 + (k?.boostTime > 0 ? 0.25 : 0), t, 0.06);
    this.skid.g.gain.setTargetAtTime(k?.drifting && k.grounded ? 0.28 : 0, t, 0.04);
  }
}
