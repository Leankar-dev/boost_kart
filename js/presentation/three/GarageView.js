import * as THREE from 'three';
import { damp } from '../../domain/shared/math.js';
import { kartModel } from './kartModel.js';
import { disposeScene } from './Stage.js';

/** Vitrine do kart na tela de escolha de piloto. */
export class GarageView {
  constructor(assets, stage) {
    this.assets = assets; this.exposure = 1; this.bloom = 0.05; this.time = 0; this.enter = 1;
    const s = (this.scene = new THREE.Scene());
    this.bg = new THREE.Color(0xffc21a); this.bgTarget = this.bg.clone();
    s.background = this.bg;
    s.environment = stage.environment(assets.tex('sky_vale.jpg'));
    s.add(new THREE.HemisphereLight(0xffffff, 0xb08a60, 0.9));
    const key = new THREE.DirectionalLight(0xfff4e0, 2.4);
    key.position.set(5, 9, 7); key.castShadow = true; key.shadow.mapSize.setScalar(1024); key.shadow.normalBias = 0.03;
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 });
    s.add(key);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.1, 0.35, 48), new THREE.MeshStandardMaterial({ color: 0x10182b, roughness: 0.5 }));
    disc.position.y = -0.18; disc.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.92, 0.07, 10, 64).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xfff8ea, roughness: 0.4 }));
    this.table = new THREE.Group(); this.table.add(disc, ring); s.add(this.table);
    this.camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.1, 100);
  }
  show(def) {
    if (this.kart) this.table.remove(this.kart);
    this.kart = kartModel(def, this.assets);
    this.table.add(this.kart); this.enter = 1;
    // Fundo com a cor do kart suavizada, para o modelo continuar em destaque.
    this.bgTarget.setHex(def.color).lerp(new THREE.Color(0xfff1d6), 0.62);
  }
  update(dt) {
    this.time += dt;
    this.enter = damp(this.enter, 0, 9, dt);
    this.bg.lerp(this.bgTarget, 1 - Math.exp(-6 * dt));
    this.table.rotation.y = -0.6 + Math.sin(this.time * 0.35) * 0.9 - this.enter * 2;
    if (this.kart) this.kart.position.y = this.enter * 0.7;
    // Desloca o enquadramento para o kart ocupar a área livre ao lado (ou acima) do painel.
    const wide = this.camera.aspect > 1.05, w = innerWidth, h = innerHeight;
    this.camera.position.set(0, 2.5, wide ? 10 : 13); this.camera.lookAt(0, 0.8, 0);
    this.camera.setViewOffset(w, h, wide ? -w * 0.2 : 0, wide ? 0 : h * 0.26, w, h);
  }
  dispose() { disposeScene(this.scene); }
}
