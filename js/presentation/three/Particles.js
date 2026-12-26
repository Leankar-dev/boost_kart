import * as THREE from 'three';

const MAX = 900;
/** Um único THREE.Points com reciclagem circular: barato mesmo com muitos efeitos. */
export class Particles {
  constructor(texture) {
    this.next = 0;
    this.p = Array.from({ length: MAX }, () => ({ life: 0 }));
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3);
    this.col = new THREE.BufferAttribute(new Float32Array(MAX * 4), 4);
    this.size = new THREE.BufferAttribute(new Float32Array(MAX), 1);
    g.setAttribute('position', this.pos); g.setAttribute('rgba', this.col); g.setAttribute('size', this.size);
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, scale: { value: 500 } }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 rgba; attribute float size; uniform float scale; varying vec4 c;
        void main(){ c = rgba; vec4 m = modelViewMatrix * vec4(position, 1.); gl_PointSize = size * scale / max(.1, -m.z); gl_Position = projectionMatrix * m; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 c;
        void main(){ float a = texture2D(map, gl_PointCoord).a * c.a; if (a < .01) discard; gl_FragColor = vec4(c.rgb, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
    this.c = new THREE.Color();
  }
  emit(x, y, z, { color = 0xffffff, vx = 0, vy = 0, vz = 0, spread = 1, life = 0.6, size = 0.8, grow = 1, gravity = 0, alpha = 0.6 } = {}) {
    const q = this.p[this.next];
    this.next = (this.next + 1) % MAX;
    const r = () => (Math.random() - 0.5) * 2 * spread;
    this.c.set(color);
    Object.assign(q, { x, y, z, vx: vx + r(), vy: vy + r() * 0.6, vz: vz + r(), life, max: life, size, grow, gravity, alpha, r: this.c.r, g: this.c.g, b: this.c.b });
  }
  burst(n, x, y, z, opts) { for (let i = 0; i < n; i++) this.emit(x, y, z, Array.isArray(opts.color) ? { ...opts, color: opts.color[i % opts.color.length] } : opts); }
  update(dt) {
    this.points.material.uniforms.scale.value = innerHeight * Math.min(devicePixelRatio, 2) * 0.85;
    for (let i = 0; i < MAX; i++) {
      const q = this.p[i];
      if (q.life <= 0) { this.size.array[i] = 0; this.col.array[i * 4 + 3] = 0; continue; }
      q.life -= dt; q.vy -= q.gravity * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      const k = Math.max(0, q.life / q.max);
      this.pos.array.set([q.x, q.y, q.z], i * 3);
      this.col.array.set([q.r, q.g, q.b, q.alpha * k], i * 4);
      this.size.array[i] = q.size * (1 + (1 - k) * q.grow);
    }
    this.pos.needsUpdate = this.col.needsUpdate = this.size.needsUpdate = true;
  }
}

/** Neve que acompanha a câmera, reaproveitando os flocos nas bordas do volume. */
export class Snowfall {
  constructor(texture, count) {
    this.box = 70;
    const g = new THREE.BufferGeometry(), a = new Float32Array(count * 3);
    for (let i = 0; i < a.length; i++) a[i] = Math.random() * this.box;
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, eye: { value: new THREE.Vector3() }, t: { value: 0 }, box: { value: this.box }, scale: { value: 300 } }, transparent: true, depthWrite: false,
      vertexShader: `uniform vec3 eye; uniform float t, box, scale; varying float f;
        void main(){ vec3 p = position; p.y -= t * (4. + fract(position.x) * 3.); p.x += sin(t * .8 + position.z) * 1.5 + t * 2.;
        p = mod(p - eye, box) - box * .5 + eye; vec4 m = viewMatrix * vec4(p, 1.); f = smoothstep(box * .5, box * .25, length(p - eye));
        gl_PointSize = scale * (.12 + .1 * fract(position.z)) / max(1., -m.z); gl_Position = projectionMatrix * m; }`,
      fragmentShader: `uniform sampler2D map; varying float f; void main(){ gl_FragColor = vec4(vec3(1.), texture2D(map, gl_PointCoord).a * f * .9); }`,
    }));
    this.points.frustumCulled = false;
  }
  update(t, camera) {
    const u = this.points.material.uniforms;
    u.t.value = t; u.eye.value.copy(camera.position); u.scale.value = innerHeight * Math.min(devicePixelRatio, 2);
  }
}
