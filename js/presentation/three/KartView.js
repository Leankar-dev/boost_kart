import * as THREE from 'three';
import { kartModel } from './kartModel.js';
import { damp, lerp, wrapAngle } from '../../domain/shared/math.js';

export const KART_SCALE = 1.22;
const CHARGE = [0x6fd6ff, 0x6fd6ff, 0xffa53a, 0xff5ac8];
let glowTex;

/** Representação visual de um KartSim: lê o estado, nunca o altera. */
export class KartView {
  constructor(sim, assets) {
    this.sim = sim;
    this.root = new THREE.Group();
    this.tilt = new THREE.Group(); // inclinação do terreno
    this.model = kartModel(sim.def, assets);
    this.model.scale.setScalar(KART_SCALE);
    const node = (n) => this.model.getObjectByName(n);
    this.body = node('body'); this.driver = node('driver');
    this.front = ['wheel_fl', 'wheel_fr'].map(node); this.rear = ['wheel_rl', 'wheel_rr'].map(node);
    for (const w of [...this.front, ...this.rear]) w.rotation.order = 'YXZ';
    this.tilt.add(this.model); this.root.add(this.tilt);

    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: assets.tex('shadow.png'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    shadow.position.y = 0.06; this.shadow = shadow; this.root.add(shadow);

    glowTex = assets.tex('particle.png');
    this.flames = [-1, 1].map((x) => {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.17, 1.5, 10).rotateX(-Math.PI / 2).translate(0, 0, -0.75), new THREE.MeshBasicMaterial({ color: 0xffa53a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
      f.position.set(x * 0.46, 0.6, -1.6); f.visible = false; this.model.add(f);
      return f;
    });
    this.sparks = [-1, 1].map((x) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.position.set(x * 0.95, 0.2, -1.2); s.visible = false; this.model.add(s);
      return s;
    });
    this.shield = new THREE.Mesh(new THREE.IcosahedronGeometry(2.05, 2), new THREE.MeshStandardMaterial({ color: 0x35e0d2, emissive: 0x18a89c, emissiveIntensity: 0.8, transparent: true, opacity: 0.26, roughness: 0.1, depthWrite: false, flatShading: true }));
    this.shield.position.y = 1.1; this.shield.visible = false; this.root.add(this.shield);

    this.yaw = 0; this.pitch = 0; this.spin = 0; this.roll = 0; this.squash = 0; this.visualY = sim.y;
    this.pos = new THREE.Vector3();
  }

  land() { this.squash = 1; }

  update(dt, alpha, path, t) {
    const k = this.sim, a = k.prev;
    this.pos.set(lerp(a.x, k.x, alpha), lerp(a.y, k.y, alpha), lerp(a.z, k.z, alpha));
    this.root.position.copy(this.pos);
    const theta = a.theta + wrapAngle(k.theta - a.theta) * alpha;
    this.heading = theta;

    this.yaw = damp(this.yaw, k.drifting ? k.driftDir * 0.34 : 0, 8, dt);
    this.spin = k.stun > 0 ? this.spin + dt * 13 : damp(this.spin % (Math.PI * 2), 0, 10, dt);
    this.root.rotation.y = theta;
    this.model.rotation.y = this.yaw + this.spin;

    // Inclinação: segue a rampa/ladeira no chão e a velocidade vertical no ar.
    const g0 = path.groundY(k.s - 1.2, k.lat), g1 = path.groundY(k.s + 1.2, k.lat);
    const slope = k.grounded ? Math.max(-0.5, Math.min(0.5, (g1 - g0) / 2.4)) : Math.max(-0.35, Math.min(0.3, k.vy * 0.025));
    this.pitch = damp(this.pitch, -slope, 12, dt);
    this.tilt.rotation.x = this.pitch;

    const ratio = Math.abs(k.speed) / k.maxSpeed;
    this.roll = damp(this.roll, k.steer * 0.1 * ratio + (k.drifting ? k.driftDir * 0.07 : 0), 9, dt);
    this.squash = damp(this.squash, 0, 7, dt);
    this.body.rotation.z = this.roll;
    this.body.position.y = -this.squash * 0.14 + Math.sin(t * 38 + k.def.color) * 0.006 * (1 + ratio) + (k.offroad && k.grounded ? Math.sin(t * 47) * 0.03 * ratio : 0);
    this.driver.rotation.z = -this.roll * 1.6;

    const roll = (k.speed * dt) / (0.4 * KART_SCALE);
    for (const w of this.front) { w.rotation.x += roll; w.rotation.y = damp(w.rotation.y, k.steer * 0.42 * (k.drifting ? -0.6 : 1), 14, dt); }
    for (const w of this.rear) w.rotation.x += roll;

    const boosting = k.boostTime > 0;
    for (const f of this.flames) { f.visible = boosting; if (boosting) f.scale.set(1, 1, 0.8 + Math.random() * 0.7); }
    const level = k.drifting ? k.driftLevel : 0;
    for (const s of this.sparks) { s.visible = level > 0; if (level) { s.material.color.setHex(CHARGE[level]); s.scale.setScalar(0.7 + level * 0.25 + Math.random() * 0.4); } }
    this.shield.visible = k.shield > 0 && (k.shield > 1.2 || Math.sin(t * 22) > 0);
    if (this.shield.visible) { this.shield.rotation.y = t * 1.4; this.shield.scale.setScalar(1 + Math.sin(t * 6) * 0.03); }

    const lift = Math.max(0, this.pos.y - path.groundY(k.s, k.lat));
    this.shadow.position.y = 0.06 - lift; this.shadow.scale.setScalar(1 + lift * 0.12);
    this.shadow.material.opacity = 1 / (1 + lift * 0.6);
    this.shadow.rotation.x = this.pitch;
  }
}
