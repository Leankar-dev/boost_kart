import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SURFACES, createSurface } from './surfaces.js';

const MATTE = new THREE.MeshLambertMaterial({ name: 'matte', vertexColors: true });

export class AssetLibrary {
  constructor(base = 'assets/') {
    this.base = base; this.models = new Map(); this.textures = new Map(); this.surfaces = new Map(); this.wind = { value: 0 };
    this.gltf = new GLTFLoader(); this.images = new THREE.TextureLoader();
    this.anisotropy = 8;
  }
  async load({ models = [], textures = [] }, onProgress = () => {}) {
    let done = 0;
    const jobs = [
      ...models.filter((m) => !this.models.has(m)).map((m) => this.gltf.loadAsync(`${this.base}models/${m}.glb`).then((g) => this.models.set(m, this._prepare(g.scene)))),
      ...textures.filter((t) => !this.textures.has(t)).map((t) => this.images.loadAsync(`${this.base}textures/${t}`).then((tex) => this.textures.set(t, tex))),
    ];
    await Promise.all(jobs.map((j) => j.then(() => onProgress(++done / jobs.length))));
    for (const [name, m] of this.surfaces) this._dress(name, m);
  }
  surface(name) {
    if (!this.surfaces.has(name)) this.surfaces.set(name, createSurface(name, this.wind));
    return this.surfaces.get(name);
  }
  _dress(name, m) {
    const { map, normal, repeat = true } = SURFACES[name];
    if (map && !m.map && this.textures.has(map)) { m.map = this.tex(map, { repeat }); m.needsUpdate = true; }
    if (normal && !m.normalMap && this.textures.has(normal)) { m.normalMap = this.tex(normal, { repeat, linear: true }); m.needsUpdate = true; }
  }
  _prepare(scene) {
    scene.traverse((o) => {
      if (!o.isMesh) return;
      if (o.material.name === 'matte') o.material = MATTE;
      else if (SURFACES[o.material.name]) o.material = this.surface(o.material.name);
      o.userData.shared = true;
      if (o.material.isMeshBasicMaterial) o.material.color.setScalar(1.7);
      else { o.castShadow = !o.material.transparent; o.receiveShadow = true; }
    });
    return scene;
  }
  model(name) { return this.models.get(name).clone(true); }
  parts(name) { const out = []; this.models.get(name).traverse((o) => o.isMesh && out.push(o)); return out; }
  tex(name, { repeat = false, linear = false } = {}) {
    const t = this.textures.get(name);
    if (!linear) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = this.anisotropy;
    return t;
  }
}
