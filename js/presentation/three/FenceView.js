import * as THREE from 'three';

const CHUNK = 90, VARIANTS = ['cerca_a', 'cerca_b', 'cerca_c'], RAILS = [0.42, 0.83, 1.24], PIECES = 150, STUMPS = 60;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

export class FenceView {
  constructor(fence, path, assets) {
    this.fence = fence; this.path = path;
    this.group = new THREE.Group();
    this.slots = new Map(); this.pieces = []; this.nextPiece = 0; this.nextStump = 0;
    const chunks = new Map();
    for (const p of fence.panels.values()) {
      const key = `${Math.floor(p.i / CHUNK)}:${p.side}:${(p.i * 7 + (p.side > 0 ? 1 : 0)) % VARIANTS.length}`;
      chunks.has(key) ? chunks.get(key).push(p) : chunks.set(key, [p]);
    }
    for (const [key, panels] of chunks) for (const src of assets.parts(VARIANTS[key.split(':')[2]])) {
      const inst = this._instanced(src, panels.length);
      panels.forEach((p, i) => {
        inst.setMatrixAt(i, this._place(p).multiply(src.matrixWorld));
        this.slots.has(p) ? this.slots.get(p).push([inst, i]) : this.slots.set(p, [[inst, i]]);
      });
      inst.computeBoundingSphere();
    }
    this.planks = this._instanced(assets.parts('ripa')[0], PIECES);
    this.stumps = assets.parts('toco').map((src) => this._instanced(src, STUMPS));
    for (const m of [this.planks, ...this.stumps]) { for (let i = 0; i < m.count; i++) m.setMatrixAt(i, HIDDEN); m.frustumCulled = false; }
    this.m = new THREE.Matrix4(); this.scale = new THREE.Vector3(); this.spin = new THREE.Quaternion(); this.axis = new THREE.Vector3();
  }
  _instanced(src, count) {
    const inst = new THREE.InstancedMesh(src.geometry, src.material, count);
    inst.userData.shared = true; inst.castShadow = inst.receiveShadow = true;
    this.group.add(inst);
    return inst;
  }
  _place(p) {
    const { path, fence } = this, lat = p.side * fence.lat, a = path.toWorld(p.s, lat), b = path.toWorld(p.s + fence.step, lat);
    const x = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z), k = x.length() / 3;
    const z = new THREE.Vector3(-a.nx * p.side, 0, -a.nz * p.side);
    return new THREE.Matrix4().makeBasis(x.normalize().multiplyScalar(k * (p.side > 0 ? 1 : 1)), new THREE.Vector3(0, 1, 0), z).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  }
  break(panel, kart) {
    const base = this._place(panel), tilt = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(base));
    for (const [inst, i] of this.slots.get(panel)) { inst.setMatrixAt(i, HIDDEN); inst.instanceMatrix.needsUpdate = true; }
    const foot = new THREE.Vector3(-1.5, 0, 0).applyMatrix4(base), r = (n) => (Math.random() - 0.5) * 2 * n;
    for (const s of this.stumps) { s.setMatrixAt(this.nextStump, this.m.makeRotationY(Math.random() * 6).setPosition(foot)); s.instanceMatrix.needsUpdate = true; }
    this.nextStump = (this.nextStump + 1) % STUMPS;
    const vx = Math.sin(kart.moveDir) * kart.speed, vz = Math.cos(kart.moveDir) * kart.speed;
    for (const y of RAILS) for (const half of [-1, 1]) {
      const cut = 0.4 + Math.random() * 0.2, len = 3 * (half < 0 ? cut : 1 - cut);
      this.pieces[this.nextPiece] = {
        pos: new THREE.Vector3(half < 0 ? -1.5 + len / 2 : 1.5 - len / 2, y, 0.09).applyMatrix4(base), rot: tilt.clone(), len, floor: foot.y + 0.05, awake: true,
        vel: new THREE.Vector3(vx * (0.35 + Math.random() * 0.45) + r(3), 2.5 + Math.random() * 5, vz * (0.35 + Math.random() * 0.45) + r(3)), ang: new THREE.Vector3(r(7), r(9), r(7)),
      };
      this.nextPiece = (this.nextPiece + 1) % PIECES;
    }
  }
  update(dt) {
    let moved = false;
    this.pieces.forEach((q, i) => {
      if (!q.awake) return;
      moved = true;
      q.vel.y -= 19 * dt;
      q.pos.addScaledVector(q.vel, dt);
      const w = q.ang.length();
      if (w > 0.01) q.rot.premultiply(this.spin.setFromAxisAngle(this.axis.copy(q.ang).divideScalar(w), w * dt)).normalize();
      const reach = Math.abs(this.axis.set(1, 0, 0).applyQuaternion(q.rot).y) * q.len * 0.5;
      if (q.pos.y - reach * 0.6 < q.floor) {
        q.pos.y = Math.max(q.pos.y, q.floor + reach * 0.6);
        q.vel.set(q.vel.x * 0.62, Math.abs(q.vel.y) * 0.28, q.vel.z * 0.62); q.ang.multiplyScalar(0.55);
        this.axis.set(1, 0, 0).applyQuaternion(q.rot); this.axis.y *= 0.35;
        q.rot.premultiply(this.spin.setFromUnitVectors(new THREE.Vector3(1, 0, 0).applyQuaternion(q.rot), this.axis.normalize()));
        if (q.vel.lengthSq() < 0.5 && reach < 0.12) q.awake = false;
      }
      this.planks.setMatrixAt(i, this.m.compose(q.pos, q.rot, this.scale.set(q.len, 1, 1)));
    });
    if (moved) this.planks.instanceMatrix.needsUpdate = true;
  }
}
