import { clamp, damp, dampAngle, lerp, mod, wrapAngle } from '../shared/math.js';

const GRAVITY = 30;
export const DRIFT_LEVELS = [0.55, 1.35, 2.4]; // segundos para cada nível de carga
const DRIFT_BOOST = [null, [0.6, 1.2], [0.95, 1.3], [1.4, 1.4]]; // [duração, fator]

/** Estado físico de um kart. Não conhece three.js nem DOM. */
export class KartSim {
  constructor({ def, name, isPlayer = false }) {
    this.def = def; this.name = name; this.isPlayer = isPlayer;
    const { speed, accel, handling } = def.stats;
    this.maxSpeed = 44 + (speed - 3) * 0.8;
    this.accel = 27 + (accel - 3) * 3;
    this.turnRate = 1.85 + (handling - 3) * 0.08;
    this.skill = 1;       // multiplicador de velocidade (somente IA)

    this.x = this.y = this.z = 0;
    this.vy = 0; this.grounded = true; this.airTime = 0;
    this.theta = 0;       // para onde o kart aponta (0 = +Z)
    this.moveDir = 0;     // para onde ele realmente anda (derrapagem = diferença)
    this.speed = 0; this.steer = 0;

    this.s = 0; this.lat = 0; this.index = -1;
    this.progress = 0;    // metros desde a largada, sem dar a volta (negativo no grid)
    this.offroad = this.onIce = false;

    this.drifting = false; this.driftDir = 0; this.driftTime = 0;
    this.boostTime = 0; this.boostFactor = 1;
    this.stun = 0; this.shield = 0; this.immunity = 0; this.wallCooldown = 0;
    this.item = null; this.itemRoll = 0;

    this.lap = 1; this.lapStart = 0; this.lapTimes = [];
    this.finished = false; this.finishTime = null; this.rank = 1;
  }

  get driftLevel() { return DRIFT_LEVELS.filter((t) => this.driftTime >= t).length; }
  get kmh() { return Math.abs(this.speed) * 3; }

  place(path, s, lat) {
    const p = path.toWorld(s, lat);
    this.x = p.x; this.z = p.z; this.y = path.groundY(s, lat);
    this.theta = this.moveDir = p.heading;
    this.speed = this.vy = 0; this.grounded = true;
    this.s = mod(s, path.length); this.lat = lat;
    this.index = Math.floor(this.s / path.ds) % path.count;
  }

  boost(duration, factor) {
    this.boostTime = Math.max(this.boostTime, duration);
    this.boostFactor = Math.max(this.boostFactor, factor);
  }

  /** Retorna true se o golpe pegou. A imunidade curta impede ficar preso em sequência. */
  hit(duration = 1.1) {
    if (this.shield > 0 || this.immunity > 0) return false;
    this.stun = duration; this.immunity = duration + 1.6;
    this.speed *= 0.3; this.boostTime = 0; this.boostFactor = 1;
    this.drifting = false; this.driftTime = 0;
    return true;
  }

  step(dt, c, path, emit) {
    this.shield = Math.max(0, this.shield - dt);
    this.immunity = Math.max(0, this.immunity - dt);
    this.wallCooldown = Math.max(0, this.wallCooldown - dt);
    if (this.boostTime > 0 && (this.boostTime -= dt) <= 0) this.boostFactor = 1;

    const stunned = this.stun > 0;
    if (stunned) this.stun -= dt;
    const throttle = stunned ? 0 : c.throttle;
    this.steer = damp(this.steer, stunned ? 0 : c.steer, 11, dt);

    this._speed(dt, throttle);
    this._turn(dt, stunned ? false : c.drift, emit);

    this.x += Math.sin(this.moveDir) * this.speed * dt;
    this.z += Math.cos(this.moveDir) * this.speed * dt;
    this._track(dt, path, emit);
  }

  _speed(dt, throttle) {
    const boosting = this.boostTime > 0;
    let top = this.maxSpeed * this.skill;
    if (boosting) top *= this.boostFactor;
    else if (this.offroad && this.grounded) top *= 0.5;
    if (this.shield > 0) top *= 1.05;

    if (boosting) {
      this.speed = damp(this.speed, top, 4, dt);
    } else if (this.speed > top) {
      this.speed = Math.max(top, this.speed - (this.offroad ? 46 : 20) * dt);
    } else if (throttle > 0) {
      const a = this.speed < 0 ? 60 : this.accel * (1.12 - this.speed / top);
      this.speed = Math.min(top, this.speed + a * throttle * dt);
    }
    if (!boosting && throttle < 0) {
      this.speed = Math.max(-14, this.speed - (this.speed > 0 ? 48 : 18) * dt);
    } else if (throttle === 0) {
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 13 * dt);
    }
  }

  _turn(dt, wantDrift, emit) {
    const ratio = clamp(Math.abs(this.speed) / this.maxSpeed, 0, 1);

    if (!this.drifting && wantDrift && this.grounded && Math.abs(this.steer) > 0.3 && ratio > 0.45 && this.speed > 0) {
      this.drifting = true; this.driftDir = Math.sign(this.steer); this.driftTime = 0;
      emit('drift', this);
    }
    if (this.drifting) {
      if (!wantDrift || ratio < 0.3) {
        const level = wantDrift ? 0 : this.driftLevel;
        if (level) { this.boost(...DRIFT_BOOST[level]); emit('boost', this, { source: 'drift', level }); }
        this.drifting = false; this.driftTime = 0;
      } else if (!this.offroad) {
        const before = this.driftLevel;
        this.driftTime += dt * (0.75 + 0.5 * Math.max(0, this.steer * this.driftDir));
        if (this.driftLevel > before) emit('driftLevel', this, { level: this.driftLevel });
      }
    }

    // Em derrapagem o kart sempre gira para o lado escolhido; o volante só abre/fecha a curva.
    const steer = this.drifting ? this.driftDir * 0.72 + this.steer * 0.5 : this.steer;
    const authority = Math.min(1, ratio * 3.2) * (1.12 - 0.12 * ratio) * (this.grounded ? 1 : 0.35);
    this.theta += steer * this.turnRate * authority * (this.speed < 0 ? -1 : 1) * dt;

    const grip = !this.grounded ? 1 : this.onIce ? 1.7 : this.drifting ? 5 : 12;
    this.moveDir = dampAngle(this.moveDir, this.theta, grip, dt);
  }

  _track(dt, path, emit) {
    let loc = path.locate(this.x, this.z, this.index);

    if (Math.abs(loc.lat) > path.wall) {
      const side = Math.sign(loc.lat), t = path.samples[loc.index];
      this.x -= t.nx * (loc.lat - side * path.wall);
      this.z -= t.nz * (loc.lat - side * path.wall);
      loc.lat = side * path.wall;
      // Desliza pela mureta: perde velocidade conforme o ângulo e é alinhado à pista.
      const heading = this.speed >= 0 ? this.moveDir : this.moveDir + Math.PI;
      const into = (Math.sin(heading) * t.nx + Math.cos(heading) * t.nz) * side;
      if (into > 0) {
        const along = Math.cos(wrapAngle(this.theta - t.heading)) >= 0 ? t.heading : t.heading + Math.PI;
        if (this.wallCooldown <= 0 && into * Math.abs(this.speed) > 6) {
          this.speed *= 1 - 0.55 * into;
          emit('wall', this, { force: into });
          this.wallCooldown = 0.35;
        }
        this.moveDir = dampAngle(this.moveDir, along, 14, dt);
        if (this.speed > 0) this.theta = dampAngle(this.theta, along, 5, dt);
        this.drifting = false; this.driftTime = 0;
      }
    }

    let delta = loc.s - this.s;
    if (delta > path.length / 2) delta -= path.length;
    if (delta < -path.length / 2) delta += path.length;
    this.progress += delta;
    this.s = loc.s; this.lat = loc.lat; this.index = loc.index;
    this.offroad = Math.abs(loc.lat) > path.half;
    this.onIce = path.ice.some((p) => path.inStrip(p, loc.s, loc.lat));

    const g = path.groundY(loc.s, loc.lat);
    const fallVy = this.vy - GRAVITY * dt, fallY = this.y + fallVy * dt;
    if (this.grounded ? g >= fallY - 0.05 : g >= fallY) {
      if (!this.grounded && this.airTime > 0.3) emit('land', this, { airTime: this.airTime });
      const target = this.grounded ? g : Math.max(g, fallY);
      this.vy = this.grounded ? clamp((target - this.y) / dt, -14, 11) : 0;
      this.y = this.vy >= 11 ? lerp(this.y, g, 0.5) : target;
      this.grounded = true; this.airTime = 0;
    } else {
      this.grounded = false; this.vy = fallVy; this.y = fallY; this.airTime += dt;
    }
  }
}
