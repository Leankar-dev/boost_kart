import { ITEMS } from '../../domain/catalog/items.js';
import { escapeHtml as esc, formatTime } from '../../domain/shared/math.js';
import { css } from './pages.js';

const $ = (id) => document.getElementById(id);
const ICONS = Object.values(ITEMS).map((i) => i.icon);
const HIT_TEXT = { oil: 'Óleo na pista!', disc: 'Disco em cheio!', seeker: 'Rastreador acertou!', shield: 'Bateu no escudo!', hazard: 'Olha a pista!' };

export class Hud {
  constructor() {
    this.root = $('hud'); this.cache = {};
    this.map = $('hud-map'); this.ctx = this.map.getContext('2d');
    for (const src of ICONS) new Image().src = src;
  }
  show(v) { this.root.hidden = !v; }
  bind(session) {
    this.session = session; this.cache = {}; this.wrong = 0;
    $('hud-count').textContent = ''; $('hud-banner').textContent = ''; $('hud-best').textContent = '';
    clearTimeout(this.bannerTimer);
    const S = session.path.samples, xs = S.map((s) => -s.x), ys = S.map((s) => -s.z), W = this.map.width, pad = 26;
    const x0 = Math.min(...xs), y0 = Math.min(...ys), k = (W - pad * 2) / Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0);
    const ox = (W - (Math.max(...xs) - x0) * k) / 2, oy = (W - (Math.max(...ys) - y0) * k) / 2;
    this.toMap = (x, z) => [ox + (-x - x0) * k, oy + (-z - y0) * k];
    this.trace = new Path2D();
    S.forEach((s, i) => this.trace[i ? 'lineTo' : 'moveTo'](...this.toMap(s.x, s.z)));
    this.trace.closePath();
    session.addListener(this);
  }
  _set(id, value, prop = 'textContent') {
    const key = id + prop;
    if (this.cache[key] !== value) { this.cache[key] = value; $(id)[prop] = value; }
  }
  banner(text, tone = '') {
    const el = $('hud-banner');
    el.textContent = text; el.className = ''; void el.offsetWidth; el.className = `pop ${tone}`;
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => { el.textContent = ''; el.className = ''; }, 1700);
  }
  _count(text) { const el = $('hud-count'); el.textContent = text; el.className = ''; void el.offsetWidth; el.className = 'pop'; }

  onRaceEvent(type, k, d) {
    if (type === 'count') this._count(d.n);
    if (type === 'go') { this._count('Já!'); setTimeout(() => { $('hud-count').textContent = ''; }, 800); }
    if (!k?.isPlayer) return;
    if (type === 'boost' && d.source === 'start') this.banner('Largada turbo!', 'good');
    if (type === 'hit') this.banner(HIT_TEXT[d.by], 'bad');
    if (type === 'fence' && !(this.crashAt > performance.now() - 2500)) { this.crashAt = performance.now(); this.banner('Lá se foi a cerca!', 'bad'); }
    if (type === 'lap') {
      this.banner(d.lap === this.session.race.path.laps ? 'Última volta!' : `Volta ${d.lap}`);
      $('hud-best').textContent = `Melhor volta ${formatTime(Math.min(...k.lapTimes))}`;
    }
    if (type === 'finish') this.banner(d.rank === 1 ? 'Vitória!' : 'Chegada!', 'good');
  }

  update(dt) {
    const { race, player: k, path } = this.session;
    this._set('hud-pos', String(k.rank));
    this._set('hud-lap', `Volta ${k.lap}/${path.laps}`);
    this._set('hud-time', formatTime(k.finishTime ?? race.time));
    this._set('hud-speed', String(Math.round(k.kmh)));
    this._set('hud-order', race.standings.map((o) => `<li class="${o.isPlayer ? 'me' : ''}"><i style="--c:${css(o.def.color)}"></i>${esc(o.name)}</li>`).join(''), 'innerHTML');

    const icon = !k.item ? '' : k.itemRoll > 0 ? ICONS[Math.floor(k.itemRoll * 14) % ICONS.length] : ITEMS[k.item].icon;
    this._set('hud-item-img', !icon, 'hidden');
    if (icon) this._set('hud-item-img', new URL(icon, document.baseURI).href, 'src');
    this._set('hud-item', !k.item ? 'hud-item' : k.itemRoll > 0 ? 'hud-item is-rolling' : 'hud-item is-ready', 'className');
    this._set('hud-charge', `charge l${k.drifting ? k.driftLevel : 0} ${k.drifting ? 'on' : ''} ${k.boostTime > 0 ? 'boost' : ''}`, 'className');

    const t = path.at(k.s), forward = Math.sin(k.theta) * t.tx + Math.cos(k.theta) * t.tz;
    this.wrong = race.phase === 'racing' && !k.finished && !k.stun && forward < -0.35 && k.speed > 5 ? this.wrong + dt : 0;
    if (this.wrong > 0.9) { this.banner('Sentido contrário!', 'bad'); this.wrong = -1.2; }
    this._drawMap(race);
  }
  _drawMap(race) {
    const c = this.ctx;
    c.clearRect(0, 0, this.map.width, this.map.height);
    c.lineJoin = 'round';
    c.strokeStyle = '#10182b'; c.lineWidth = 22; c.stroke(this.trace);
    c.strokeStyle = '#fff8ea'; c.lineWidth = 12; c.stroke(this.trace);
    const dot = (k, r) => { const [x, y] = this.toMap(k.x, k.z); c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = css(k.def.color); c.fill(); c.lineWidth = 4; c.strokeStyle = '#10182b'; c.stroke(); };
    const s = race.path.samples[0], [sx, sy] = this.toMap(s.x, s.z);
    c.fillStyle = '#ff5a1f'; c.fillRect(sx - 5, sy - 12, 10, 24);
    for (const k of race.karts) if (!k.isPlayer) dot(k, 9);
    if (race.player) dot(race.player, 14);
  }
  fps(v) { this._set('hud-fps', v ? `${v} FPS` : ''); this._set('hud-fps', !v, 'hidden'); }
}
