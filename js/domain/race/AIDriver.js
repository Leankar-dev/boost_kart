import { clamp, damp, wrapAngle } from '../shared/math.js';

const LOOKAHEADS = [4, 10, 16, 24, 32, 42, 54, 68];

/** Piloto automático: escolhe uma faixa (lat), aponta para ela e freia pela curvatura à frente. */
export class AIDriver {
  constructor(kart, path, random) {
    this.kart = kart; this.path = path; this.random = random;
    this.lane = kart.lat;
    this.bias = random() * 1.2 - 0.6;
    this.phase = random() * 20;
    this.itemDelay = 1 + random() * 2;
    this.stuck = 0;
    this.time = 0;
  }

  think(dt, race) {
    const k = this.kart, p = this.path, v = Math.max(0, k.speed);
    this.time += dt;
    const look = 8 + v * 0.32;

    // Faixa desejada: por dentro da curva, com personalidade própria.
    const curv = p.curvAt(k.s + look * 1.5);
    let lane = -curv * 260 + (this.bias + Math.sin(this.time * 0.4 + this.phase) * 0.25) * p.half * 0.5;
    lane = clamp(lane, -p.half * 0.66, p.half * 0.66);
    lane = this._attract(lane, race);
    lane = this._avoid(lane, race);
    this.lane = damp(this.lane, clamp(lane, -p.half * 0.85, p.half * 0.85), 3.5, dt);

    const target = p.toWorld(k.s + look, this.lane);
    const diff = wrapAngle(Math.atan2(target.x - k.x, target.z - k.z) - k.moveDir);
    const steer = clamp(diff * 3, -1, 1);

    let allowed = Infinity;
    for (const d of LOOKAHEADS) {
      const c = Math.abs(p.curvAt(k.s + d));
      const corner = (k.turnRate * 0.95) / Math.max(c, 0.001);
      allowed = Math.min(allowed, Math.sqrt(corner * corner + 2 * 26 * d));
    }
    const throttle = v > allowed + 3 ? -1 : v > allowed ? 0 : 1;

    const drift = k.drifting
      ? steer * k.driftDir > 0.12 && k.driftTime < 1.6
      : Math.abs(steer) > 0.62 && Math.abs(curv) > 0.022 && v > 26;

    this.stuck = v < 4 && k.stun <= 0 ? this.stuck + dt : 0;
    if (this.stuck > 2.2) { this.stuck = 0; race.respawn(k); }

    this.itemDelay -= dt;
    let useItem = false;
    if (k.item && !k.itemRoll && this.itemDelay <= 0) {
      useItem = this._shouldUse(k, race);
      this.itemDelay = useItem ? 1.5 + this.random() * 2.5 : 0.4;
    }
    return { throttle, steer, drift, useItem };
  }

  _ahead(s) {
    let d = s - this.kart.s;
    if (d < -this.path.length / 2) d += this.path.length;
    if (d > this.path.length / 2) d -= this.path.length;
    return d;
  }

  _attract(lane, race) {
    for (const b of this.path.boosts) {
      const d = this._ahead(b.s0);
      if (d > 4 && d < 48) return b.lat;
    }
    if (!this.kart.item) {
      let best = null;
      for (const b of race.boxes) {
        const d = this._ahead(b.s);
        if (b.respawn <= 0 && d > 4 && d < 40 && (!best || Math.abs(b.lat - lane) < Math.abs(best.lat - lane))) best = b;
      }
      if (best) return best.lat;
    }
    return lane;
  }

  _avoid(lane, race) {
    const dodge = (s, lat, range, gap) => {
      const d = this._ahead(s);
      if (d > 1 && d < range && Math.abs(lat - lane) < gap) {
        const dir = Math.sign(lane - lat || this.bias || 1);
        const next = lat + dir * gap;
        lane = Math.abs(next) > this.path.half * 0.9 ? lat - dir * gap : next;
      }
    };
    for (const o of race.oils) dodge(o.s, o.lat, 30, 3.4);
    for (const h of race.hazards) dodge(h.s, h.lat, 34, 4.4);
    for (const o of race.karts) if (o !== this.kart && o.speed < this.kart.speed) dodge(o.s, o.lat, 12, 3.2);
    return lane;
  }

  _shouldUse(k, race) {
    const gap = (sign) => race.karts.some((o) => {
      const d = (o.progress - k.progress) * sign;
      return o !== k && d > 3 && d < 45 && (sign < 0 || Math.abs(o.lat - k.lat) < 5);
    });
    switch (k.item) {
      case 'nitro': return Math.abs(this.path.curvAt(k.s + 30)) < 0.012;
      case 'oil': return gap(-1) || this.random() < 0.08;
      case 'disc': return gap(1) || this.random() < 0.03;
      case 'seeker': return k.rank > 1;
      default: return this.random() < 0.35;
    }
  }
}
