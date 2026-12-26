import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MATTE = new THREE.MeshLambertMaterial({ name: 'matte', vertexColors: true });

/** Carrega e guarda modelos e texturas; cada arquivo é baixado uma única vez. */
export class AssetLibrary {
  constructor(base = 'assets/') {
    this.base = base; this.models = new Map(); this.textures = new Map();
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
  }
  _prepare(scene) {
    scene.traverse((o) => {
      if (!o.isMesh) return;
      // Fosco não tem reflexo visível: Lambert custa uma fração do material físico.
      if (o.material.name === 'matte') o.material = MATTE;
      o.userData.shared = true; // geometria/material vivem no cache: não descartar com a cena
      if (o.material.isMeshBasicMaterial) o.material.color.setScalar(1.7); // passa do limiar do bloom
      else { o.castShadow = true; o.receiveShadow = true; }
    });
    return scene;
  }
  model(name) { return this.models.get(name).clone(true); }
  /** Meshes do modelo, para instanciar em massa. */
  parts(name) { const out = []; this.models.get(name).traverse((o) => o.isMesh && out.push(o)); return out; }
  tex(name, { repeat = false, linear = false } = {}) {
    const t = this.textures.get(name);
    if (!linear) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = this.anisotropy;
    return t;
  }
}
