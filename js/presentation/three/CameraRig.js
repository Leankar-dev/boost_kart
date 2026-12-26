import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, smoothstep } from '../../domain/shared/math.js';

const DIST = { near: [6.6, 2.9], normal: [8.2, 3.7], far: [10.6, 5] };

/** Câmera de perseguição, com modos de apresentação (menu, grid e chegada). */
export class CameraRig {
  constructor(settings) {
    this.settings = settings;
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.4, 2400);
    this.angle = null; this.shake = 0; this.look = new THREE.Vector3(); this.y = 0; this.time = 0;
  }
  kick(v) { if (this.settings.get('shake')) this.shake = Math.max(this.shake, v); }

  /** mode: 'chase' | 'intro' (0..1 em `k`) | 'orbit' */
  update(dt, view, mode, k = 0) {
    const s = view.sim, p = view.pos, cam = this.camera;
    this.time += dt;
    if (mode === 'orbit') {
      const a = view.heading + 2.4 + Math.sin(this.time * 0.16) * 1.5, r = 8.5;
      cam.position.set(p.x + Math.sin(a) * r, p.y + 2.6 + Math.sin(this.time * 0.23) * 0.9, p.z + Math.cos(a) * r);
      cam.lookAt(p.x, p.y + 1, p.z);
      this._fov(56);
      this.angle = null;
      return;
    }
    const [dist, height] = DIST[this.settings.get('camera')];
    if (this.angle === null) { this.angle = s.moveDir; this.y = p.y; }
    this.angle = dampAngle(this.angle, s.speed < -1 ? s.theta : lerpAngle(s.moveDir, s.theta, 0.5), 7.5, dt);
    this.y = damp(this.y, p.y, s.grounded ? 12 : 6, dt);

    const boost = s.boostTime > 0 ? 1 : 0, ratio = clamp(s.speed / s.maxSpeed, 0, 1.3);
    this.pull = damp(this.pull ?? 0, boost, 4, dt);
    const swing = mode === 'intro' ? (1 - smoothstep(0, 1, k)) * 2.7 : 0; // gira da frente para trás do kart
    const a = this.angle + swing, d = dist + this.pull * 0.9;
    cam.position.set(p.x - Math.sin(a) * d, this.y + height - swing * 0.5, p.z - Math.cos(a) * d);
    const ahead = lerp(5.5, 0, Math.min(1, swing));
    this.look.set(p.x + Math.sin(this.angle) * ahead, this.y + 1.5, p.z + Math.cos(this.angle) * ahead);

    this.shake = damp(this.shake, 0, 7, dt);
    if (this.shake > 0.01) { const j = () => (Math.random() - 0.5) * this.shake; cam.position.x += j(); cam.position.y += j(); this.look.y += j(); }
    cam.lookAt(this.look);
    this._fov(damp(cam.fov, 58 + ratio * 8 + this.pull * 9, 5, dt));
  }
  _fov(v) {
    // Em telas em pé abre o campo de visão para não perder as laterais da pista.
    this.camera.fov = this.camera.aspect < 1 ? Math.min(88, v * 1.25) : v;
    this.camera.updateProjectionMatrix();
    this.camera.fov = v;
  }
}
const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
