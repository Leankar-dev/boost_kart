import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const PIXEL_RATIO = { low: 1, medium: 1.25, high: 2 };
const SAMPLES = { medium: 2, high: 4 };
const MIN_SCALE = 0.55, BLOOM_FROM = 0.3; // abaixo disso o brilho mal aparece e não paga o custo
export const SHADOW_SIZE = { low: 1024, medium: 1024, high: 2048 };

/** Renderizador, pós-processamento e adaptação às opções de vídeo. */
export class Stage {
  constructor(canvas, settings) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.view = null; // { scene, camera, exposure, bloom }
    this.apply();
    addEventListener('resize', () => this.resize());
  }
  apply() {
    const s = this.settings.values;
    this.bloomDropped = false;
    this.scale = 1; this.window = { time: 0, frames: 0, good: 0, patience: 4 };
    this.renderer.shadowMap.enabled = s.shadows;
    this.renderer.shadowMap.type = s.quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.shadowMap.needsUpdate = true;
    this.view?.scene.traverse((o) => { for (const m of [o.material ?? []].flat()) m.needsUpdate = true; });
    this.composer?.dispose(); this.composer = null;
    if (s.bloom && s.quality !== 'low') {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: SAMPLES[s.quality] });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.addPass((this.pass = new RenderPass(null, null)));
      this.composer.addPass((this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.5, 1)));
      this.composer.addPass(new OutputPass());
    }
    this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, PIXEL_RATIO[this.settings.get('quality')]) * this.scale);
    this.renderer.setSize(w, h, false);
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
    this._project();
  }
  _blooming() { return !!this.composer && !this.bloomDropped && this.view.bloom >= BLOOM_FROM; }
  /**
   * Resolução dinâmica: reduz a escala interna quando o quadro passa do orçamento de 60 FPS e
   * volta a subir aos poucos. A paciência dobra a cada recuo para não ficar oscilando.
   */
  adapt(dt) {
    const w = this.window;
    w.time += dt; w.frames++;
    if (w.time < 0.75) return;
    const fps = w.frames / w.time;
    w.time = w.frames = 0;
    if (fps < 52 && this._blooming()) {
      this.bloomDropped = true; // cortar o brilho primeiro preserva a nitidez da imagem
    } else if (fps < 52 && this.scale > MIN_SCALE) {
      this.scale = Math.max(MIN_SCALE, this.scale * Math.max(0.75, Math.sqrt(fps / 60)));
      w.good = 0; w.patience = Math.min(64, w.patience * 2);
      this.resize();
    } else if (fps > 58 && this.scale < 1 && ++w.good >= w.patience) {
      this.scale = Math.min(1, this.scale * 1.12); w.good = 0;
      this.resize();
    } else if (fps <= 58) w.good = 0;
  }
  _project() {
    if (!this.view) return;
    this.view.camera.aspect = innerWidth / innerHeight;
    this.view.camera.updateProjectionMatrix();
  }
  show(view) { this.view = view; this._project(); }
  environment(texture) { return this.pmrem.fromEquirectangular(texture).texture; }
  render() {
    if (!this.view) return;
    const { scene, camera, exposure = 1, bloom = 0.25 } = this.view;
    this.renderer.toneMappingExposure = exposure;
    if (this._blooming()) {
      this.pass.scene = scene; this.pass.camera = camera; this.bloom.strength = bloom;
      this.composer.render();
    } else this.renderer.render(scene, camera);
  }
}

/** Libera a memória de GPU de uma cena, poupando o que pertence ao cache de assets. */
export function disposeScene(scene) {
  scene.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    if (o.userData.shared) return;
    o.geometry?.dispose();
    for (const m of [o.material ?? []].flat()) m.dispose();
  });
  scene.environment?.dispose();
}
