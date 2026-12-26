import { clamp, mod, wrapAngle } from '../shared/math.js';
import { rollItem } from '../catalog/items.js';
import { KartSim } from './KartSim.js';
import { AIDriver } from './AIDriver.js';

export const STEP = 1 / 60;
const COUNTDOWN = 3.8;
const KART_RADIUS = 1.45;
const IDLE = Object.freeze({ throttle: 0, steer: 0, drift: false, useItem: false });
export const AI_LEVELS = { relaxed: 0.92, normal: 1, competitive: 1.05 };

/**
 * Regras da corrida, em passo fixo de 1/60 s. Comunica-se com áudio, interface e
 * renderização apenas por eventos: `on(tipo, kart, dados)`.
 */
export class Race {
  /** entries: [{ def, name, isPlayer }], na ordem do grid. `endless` = demonstração do menu. */
  constructor({ path, entries, aiLevel = 'normal', endless = false, on = () => {}, random = Math.random }) {
    this.path = path; this.on = on; this.random = random; this.endless = endless;
    this.base = path.cfg.aiSkill * AI_LEVELS[aiLevel];
    this.time = 0; this.elapsed = 0;
    this.countdown = endless ? 0 : COUNTDOWN;
    this.phase = endless ? 'racing' : 'countdown';
    this.finishOrder = [];
    this.oils = []; this.shots = []; this._id = 0;

    this.karts = entries.map((e, i) => {
      const k = new KartSim(e), slot = path.gridSlot(i);
      k.place(path, slot.s, slot.lat);
      k.progress = slot.s;
      return k;
    });
    this.player = this.karts.find((k) => k.isPlayer) ?? null;
    this.drivers = new Map(this.karts.map((k) => [k, new AIDriver(k, path, random)]));
    // Pequena variação individual para o pelotão não andar em bloco.
    this.karts.forEach((k, i) => { k.pace = 1 - (i % 5) * 0.008; });

    this.boxes = path.itemRows.flatMap((s) => [-0.66, -0.22, 0.22, 0.66].map((f) => ({ s, lat: f * path.half, respawn: 0 })));
    this.hazards = path.hazards.map((h) => ({ ...h, lat: 0, dir: 1 }));
    this._rank();
  }

  get finished() { return this.player ? this.player.finished : this.finishOrder.length === this.karts.length; }

  step(playerControls = IDLE) {
    const dt = STEP;
    this.elapsed += dt;
    this._hazards(dt);

    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const now = Math.ceil(this.countdown);
      // Largada turbo: começar a acelerar no último instante da contagem.
      if (this.player) {
        const held = playerControls.throttle > 0;
        if (held && !this._held) this._pressedAt = this.countdown;
        this._held = held;
      }
      if (now !== before && now > 0 && now <= 3) this.on('count', null, { n: now });
      if (this.countdown <= 0) {
        this.phase = 'racing';
        this.on('go', null, {});
        if (this._held && this._pressedAt < 0.6) { this.player.boost(1, 1.25); this.on('boost', this.player, { source: 'start' }); }
      } else {
        return;
      }
    }

    this.time += dt * 1000;
    for (const k of this.karts) {
      const auto = !k.isPlayer || k.finished;
      if (auto) k.skill = this._skill(k);
      const c = auto ? this.drivers.get(k).think(dt, this) : playerControls;
      k.step(dt, c, this.path, this.on);
      this._pads(k);
      if (k.itemRoll > 0) k.itemRoll = Math.max(0, k.itemRoll - dt);
      if (c.useItem && !(k.finished && k.isPlayer)) this.useItem(k);
    }
    this._collide();
    this._boxes(dt);
    this._oils(dt);
    this._shots(dt);
    this._laps();
    this._rank();
  }

  _skill(k) {
    if (k.isPlayer) return 0.9;
    // Elástico leve: mantém o pelotão próximo sem tornar o resultado artificial.
    const ref = this.player && !this.player.finished ? this.player.progress : k.progress;
    const gap = (ref - k.progress) / 220;
    return this.base * k.pace * (1 + clamp(gap * 0.05, -0.05, 0.05));
  }

  respawn(k) {
    const progress = k.progress;
    k.place(this.path, k.s, clamp(k.lat, -this.path.half * 0.4, this.path.half * 0.4));
    k.progress = progress; k.stun = 0; k.immunity = 1.5; k.drifting = false; k.driftTime = 0;
    this.on('respawn', k, {});
  }

  // ------------------------------------------------------------------ pista
  _pads(k) {
    if (!k.grounded) return;
    const pad = this.path.boosts.find((b) => this.path.inStrip(b, k.s, k.lat));
    if (pad && k.pad !== pad) { k.boost(0.95, 1.32); this.on('boost', k, { source: 'pad' }); }
    k.pad = pad;
  }

  _hazards(dt) {
    for (const h of this.hazards) {
      h.phase += h.speed * dt;
      const lat = Math.sin(h.phase) * h.amp;
      h.dir = Math.sign(lat - h.lat) || 1;
      h.lat = lat;
      const w = this.path.toWorld(h.s, lat, h.pos ??= {});
      for (const k of this.karts) {
        if (Math.hypot(k.x - w.x, k.z - w.z) < 2.3 && k.y - w.y < 1.8 && k.hit(1)) this.on('hit', k, { by: 'hazard' });
      }
    }
  }

  _laps() {
    if (this.endless) return;
    const L = this.path.length;
    for (const k of this.karts) {
      if (k.finished || k.progress < k.lap * L) continue;
      const lapTime = this.time - k.lapStart;
      k.lapTimes.push(lapTime); k.lapStart = this.time;
      if (k.lap >= this.path.laps) {
        k.finished = true; k.finishTime = this.time;
        this.finishOrder.push(k);
        k.rank = this.finishOrder.length;
        this.on('finish', k, { rank: k.rank, lapTime });
      } else {
        k.lap++;
        this.on('lap', k, { lap: k.lap, lapTime });
      }
    }
  }

  _rank() {
    let r = this.finishOrder.length;
    this.karts.filter((k) => !k.finished).sort((a, b) => b.progress - a.progress).forEach((k) => { k.rank = ++r; });
  }

  get standings() { return [...this.karts].sort((a, b) => a.rank - b.rank); }

  /** Simula o resto da corrida sem eventos para obter os tempos reais dos bots. */
  fastForward(maxSeconds = 90) {
    this.on = () => {};
    for (let i = 0; i < maxSeconds * 60 && this.finishOrder.length < this.karts.length; i++) this.step();
  }

  // ---------------------------------------------------------------- colisões
  _collide() {
    const min = KART_RADIUS * 2;
    for (let i = 0; i < this.karts.length; i++) for (let j = i + 1; j < this.karts.length; j++) {
      const a = this.karts[i], b = this.karts[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= min || d < 1e-4 || Math.abs(a.y - b.y) > 1.6) continue;
      const push = (min - d) / 2, nx = dx / d, nz = dz / d;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      // Quem bate por trás transfere parte da velocidade para o da frente.
      const facing = Math.sin(a.moveDir) * nx + Math.cos(a.moveDir) * nz;
      const [rear, front] = facing > 0 ? [a, b] : [b, a];
      if (Math.abs(facing) > 0.6 && rear.speed > front.speed) {
        const t = (rear.speed - front.speed) * 0.35;
        rear.speed -= t; front.speed += t * 0.8;
      }
      if (a.shield > 0 && b.hit(0.9)) this.on('hit', b, { by: 'shield' });
      else if (b.shield > 0 && a.hit(0.9)) this.on('hit', a, { by: 'shield' });
      else this.on('bump', a.isPlayer ? a : b, {});
    }
  }

  // ------------------------------------------------------------------- itens
  _near(k, s, lat, r) {
    let d = Math.abs(k.s - s);
    d = Math.min(d, this.path.length - d);
    return d < r && Math.abs(k.lat - lat) < r;
  }

  _boxes(dt) {
    for (const b of this.boxes) {
      if (b.respawn > 0) { b.respawn -= dt; continue; }
      for (const k of this.karts) {
        if (!this._near(k, b.s, b.lat, 2.1)) continue;
        b.respawn = 5;
        if (!k.item) {
          k.item = rollItem((k.rank - 1) / Math.max(1, this.karts.length - 1), this.random);
          k.itemRoll = 0.9;
        }
        this.on('pickup', k, { box: b });
        break;
      }
    }
  }

  useItem(k) {
    if (!k.item || k.itemRoll > 0 || k.stun > 0) return;
    const type = k.item;
    k.item = null;
    if (type === 'nitro') k.boost(1.6, 1.42);
    else if (type === 'shield') k.shield = 6;
    else if (type === 'oil') this.oils.push({ id: ++this._id, owner: k, s: mod(k.s - 3.4, this.path.length), lat: k.lat, arm: 0.4, life: 40 });
    else {
      const homing = type === 'seeker';
      const angle = wrapAngle(k.moveDir - this.path.at(k.s).heading);
      const speed = homing ? 62 : 68;
      this.shots.push({
        id: ++this._id, type, owner: k, s: k.s + 3, lat: k.lat, life: homing ? 7 : 4.5, speed, latV: homing ? 0 : -Math.sin(angle) * speed,
        target: homing ? this.karts.filter((o) => !o.finished && o.progress > k.progress).sort((a, b) => a.progress - b.progress)[0] ?? null : null,
      });
    }
    this.on('use', k, { type });
  }

  _oils(dt) {
    this.oils = this.oils.filter((o) => {
      o.arm -= dt; o.life -= dt;
      if (o.life <= 0) return false;
      for (const k of this.karts) {
        if ((k === o.owner && o.arm > 0) || !k.grounded || !this._near(k, o.s, o.lat, 1.9)) continue;
        if (k.hit(1)) this.on('hit', k, { by: 'oil' });
        return false;
      }
      return true;
    });
  }

  /** Projéteis andam em coordenadas de pista, então nunca "escapam" do traçado. */
  _shots(dt) {
    this.shots = this.shots.filter((p) => {
      p.life -= dt;
      p.s = mod(p.s + p.speed * dt, this.path.length);
      if (p.target) p.lat += clamp(p.target.lat - p.lat, -14 * dt, 14 * dt);
      p.lat += p.latV * dt;
      const edge = this.path.wall - 0.6;
      if (Math.abs(p.lat) > edge) { p.lat = Math.sign(p.lat) * edge; p.latV *= -1; }
      if (p.life <= 0) return false;
      for (const k of this.karts) {
        if (k === p.owner || !this._near(k, p.s, p.lat, 2)) continue;
        if (k.hit(1.1)) this.on('hit', k, { by: p.type, from: p.owner });
        else this.on('block', k, {});
        return false;
      }
      return true;
    });
  }
}
