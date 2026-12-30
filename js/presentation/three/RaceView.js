import * as THREE from 'three';
import { TrackView } from './TrackView.js';
import { FarmTrackView } from './FarmTrackView.js';
import { FenceView } from './FenceView.js';
import { KartView } from './KartView.js';
import { Particles, Snowfall } from './Particles.js';
import { CameraRig } from './CameraRig.js';
import { SHADOW_SIZE, disposeScene } from './Stage.js';

const DENSITY = { low: 0.45, medium: 0.8, high: 1 };
const DUST = { vale: 0x9a8a5a, costa: 0xeed9a6, canion: 0xd08a5c, fazenda: 0xc7946b, pico: 0xf4faff, neon: 0x9a9ab8 };
const SPARK = [0x6fd6ff, 0x6fd6ff, 0xffa53a, 0xff5ac8];
const CONFETTI = [0xff5a1f, 0xffc21a, 0x12c4b8, 0xfff8ea, 0x1467d8];

export class RaceView {
  constructor(session, assets, stage, settings) {
    this.session = session; this.assets = assets; this.settings = settings; this.stage = stage;
    const { path, race, track } = session, env = track.env, q = settings.get('quality');
    const scene = (this.scene = new THREE.Scene());
    const sky = assets.tex(`${env.sky}.jpg`);
    sky.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = sky;
    scene.environment = stage.environment(sky);
    scene.fog = new THREE.Fog(env.horizon, ...env.fog);
    this.exposure = env.exposure; this.bloom = env.night ? 0.5 : 0.16;

    scene.add(new THREE.HemisphereLight(env.hemi[0], env.hemi[1], env.hemi[2] * 1.75));
    const sun = (this.sun = new THREE.DirectionalLight(env.sun.color, env.sun.power)), { az, el } = env.sun;
    this.sunDir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(SHADOW_SIZE[q]);
    Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 320 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
    scene.add(sun, sun.target);

    this.track = new (env.rustic ? FarmTrackView : TrackView)(path, assets, { density: DENSITY[q] });
    scene.add(this.track.group);
    if (race.fence) { this.fence = new FenceView(race.fence, path, assets); scene.add(this.fence.group); }
    this.karts = new Map(race.karts.map((k) => [k, new KartView(k, assets)]));
    for (const v of this.karts.values()) scene.add(v.root);
    if (env.night) this._headlight();

    this.boxes = race.boxes.map((b) => {
      const m = assets.model('item_box'), w = path.toWorld(b.s, b.lat);
      m.position.set(w.x, w.y + 1.35, w.z); m.scale.setScalar(0.95); m.userData.y = w.y + 1.35;
      scene.add(m);
      return m;
    });
    this.hazards = race.hazards.map(() => { const m = assets.model(`hazard_${track.id}`); m.scale.setScalar(1.25); scene.add(m); return m; });
    this.dynamic = new Map();
    this.particles = new Particles(assets.tex('particle.png'));
    scene.add(this.particles.points);
    if (env.weather === 'snow') { this.snow = new Snowfall(assets.tex('particle.png'), q === 'low' ? 500 : 1600); scene.add(this.snow.points); }
    this.rig = new CameraRig(settings);
    this.camera = this.rig.camera;
    this.time = 0; this.emitAcc = 0;
    session.addListener(this);
  }

  _headlight() {
    const player = this.karts.get(this.session.player ?? this.session.race.karts[0]);
    const l = new THREE.SpotLight(0xfff0d0, 260, 60, 0.6, 0.7, 1.7);
    l.position.set(0, 2.2, 1); l.target.position.set(0, 0, 18);
    player.root.add(l, l.target);
  }

  get focus() {
    const { player, race } = this.session;
    return this.karts.get(player ?? race.karts[Math.floor(this.time / 14) % race.karts.length]);
  }

  onRaceEvent(type, k, d) {
    const v = k && this.karts.get(k), P = this.particles, me = k?.isPlayer;
    if (type === 'hit') { P.burst(22, k.x, k.y + 1, k.z, { color: [0xffc21a, 0xff5a1f, 0xffffff], spread: 9, life: 0.6, size: 0.5, gravity: 12, alpha: 1 }); if (me) this.rig.kick(0.9); }
    if (type === 'wall') { P.burst(12, k.x, k.y + 0.6, k.z, { color: 0xffd27a, spread: 7, life: 0.35, size: 0.28, gravity: 14, alpha: 1 }); if (me) this.rig.kick(0.4 * d.force + 0.15); }
    if (type === 'fence') {
      this.fence.break(d.panel, k);
      const w = this.session.path.toWorld(d.panel.s + 1.5, d.panel.side * this.session.path.fence.lat);
      P.burst(26, w.x, w.y + 0.9, w.z, { color: [0xb9a084, 0x8a7058, 0xd9c6a8], vx: Math.sin(k.moveDir) * k.speed * 0.3, vy: 3, vz: Math.cos(k.moveDir) * k.speed * 0.3, spread: 5, life: 0.9, size: 0.16, grow: 0, gravity: 15, alpha: 1 });
      P.burst(8, w.x, w.y + 0.5, w.z, { color: DUST.fazenda, spread: 2.5, life: 0.9, size: 1.3, grow: 1.6, alpha: 0.35 });
      if (me) this.rig.kick(0.35 + d.force * 0.35);
    }
    if (type === 'pickup') P.burst(14, k.x, k.y + 1.3, k.z, { color: [0xffc21a, 0xff5a1f, 0xfff8ea], spread: 6, life: 0.5, size: 0.4, gravity: 6, alpha: 1 });
    if (type === 'land') { v.land(); P.burst(12, k.x, k.y + 0.2, k.z, { color: DUST[this.session.track.id], spread: 4, life: 0.6, size: 1.1, alpha: 0.5 }); if (me) this.rig.kick(0.3); }
    if (type === 'finish' && me) for (let i = 0; i < 4; i++) { const w = this.session.path.toWorld(3 + i * 5, (i % 2 ? 1 : -1) * 7); P.burst(45, w.x, w.y + 5, w.z, { color: CONFETTI, vy: 7, spread: 8, life: 2.6, size: 0.35, gravity: 6, alpha: 1 }); }
  }

  _trails(dt) {
    this.emitAcc += dt;
    if (this.emitAcc < 1 / 45) return;
    this.emitAcc = 0;
    const dust = DUST[this.session.track.id], loose = this.session.track.env.rustic;
    for (const [k, v] of this.karts) {
      if (!k.grounded || this.camera.position.distanceToSquared(v.pos) > 8100) continue;
      const fast = Math.abs(k.speed) > 10, yaw = v.heading + v.yaw, sx = Math.sin(yaw), sz = Math.cos(yaw), [back, wide] = v.rig.trail;
      for (const side of [-1, 1]) {
        const x = v.pos.x - sx * back + sz * side * wide, z = v.pos.z - sz * back - sx * side * wide, y = v.pos.y + 0.2;
        if (loose && fast) this.particles.emit(x, y + 0.1, z, { color: dust, vx: sx * k.speed * 0.12, vy: 0.9, vz: sz * k.speed * 0.12, spread: k.drifting ? 2.2 : 0.9, life: k.drifting ? 1.3 : 0.95, size: 0.8, grow: 3.4, alpha: k.drifting ? 0.32 : 0.2 });
        if (k.offroad && fast) this.particles.emit(x, y, z, { color: dust, vy: 1.4, spread: 1, life: 0.7, size: 0.9, grow: 1.8, alpha: 0.45 });
        else if (k.drifting) {
          if (!loose) this.particles.emit(x, y, z, { color: 0xf2f2f2, vy: 0.8, spread: 0.7, life: 0.55, size: 0.7, grow: 2, alpha: 0.3 });
          if (k.driftLevel) this.particles.emit(x, y, z, { color: SPARK[k.driftLevel], vx: -sx * 5, vy: 3, vz: -sz * 5, spread: 2.5, life: 0.35, size: 0.22, grow: 0, gravity: 14, alpha: 1 });
        }
      }
      if (k.boostTime > 0) this.particles.emit(v.pos.x - sx * v.rig.exhaust, v.pos.y + (v.rig.flame < 1 ? 0.4 : 0.8), v.pos.z - sz * v.rig.exhaust, { color: Math.random() < 0.5 ? 0xffc21a : 0xff5a1f, spread: 0.9, life: 0.3, size: 0.7, grow: 0.5, alpha: 0.7 });
    }
  }

  _syncDynamic() {
    const { race, path } = this.session, live = new Set();
    for (const o of [...race.oils, ...race.shots]) {
      live.add(o.id);
      let m = this.dynamic.get(o.id);
      if (!m) { m = this.assets.model(o.type ?? 'oil'); m.scale.setScalar(1.2); this.dynamic.set(o.id, m); this.scene.add(m); }
      const w = path.toWorld(o.s, o.lat);
      m.position.set(w.x, path.groundY(o.s, o.lat) + 0.02, w.z);
      m.rotation.y = o.type === 'disc' ? this.time * 16 : w.heading;
      if (o.type) this.particles.emit(w.x, m.position.y + 0.8, w.z, { color: o.type === 'disc' ? 0x5ff0e4 : 0xffa53a, spread: 0.5, life: 0.3, size: 0.6, alpha: 0.7 });
    }
    for (const [id, m] of this.dynamic) if (!live.has(id)) { this.scene.remove(m); this.dynamic.delete(id); }
  }

  update(dt) {
    const { session, time } = this, { race, path, alpha } = session, frozen = session.paused;
    if (frozen) return;
    this.time += dt;
    this.track.update(time, this.camera);
    for (const v of this.karts.values()) v.update(dt, alpha, path, time);
    this.boxes.forEach((m, i) => {
      m.visible = race.boxes[i].respawn <= 0;
      m.rotation.y = time * 1.5 + i; m.position.y = m.userData.y + Math.sin(time * 2.4 + i) * 0.16;
    });
    this.hazards.forEach((m, i) => {
      const h = race.hazards[i]; if (!h.pos) return;
      m.position.set(h.pos.x, h.pos.y, h.pos.z);
      const rolls = session.track.id === 'canion' || session.track.id === 'pico' || session.track.id === 'fazenda';
      m.rotation.set(0, h.pos.heading, 0);
      if (rolls) { m.position.y += 1.55; m.children[0].position.y = -1.25; m.rotateZ(-h.lat / 1.6); m.position.y += 0; }
      else m.position.y += Math.abs(Math.sin(time * 7)) * 0.18;
    });
    this.assets.wind.value = time; this.fence?.update(dt);
    this._syncDynamic(); this._trails(dt); this.particles.update(dt);

    const f = this.focus;
    if (session.demo || session.player.finished) this.rig.update(dt, f, 'orbit');
    else if (race.phase === 'countdown') this.rig.update(dt, f, 'intro', 1 - Math.max(0, race.countdown - 0.9) / 2.9);
    else this.rig.update(dt, f, 'chase');
    this.snow?.update(time, this.camera);

    const snap = (n) => Math.round(n / 6) * 6;
    this.sun.target.position.set(snap(f.pos.x + Math.sin(f.heading) * 22), snap(f.pos.y), snap(f.pos.z + Math.cos(f.heading) * 22));
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 150);
  }
  dispose() { disposeScene(this.scene); }
}
