import * as THREE from 'three';

const leaf = (map, sway) => ({ map, foliage: true, sway, repeat: false });
export const SURFACES = {
  farm_wood: { map: 'farm_wood.jpg', normal: 'farm_wood_n.jpg' },
  farm_bark: { map: 'farm_bark.jpg' },
  farm_roof: { map: 'farm_roof.jpg' },
  straw: { map: 'farm_straw.jpg' },
  plaster: {},
  galv: { metal: true },
  leaf_broad: leaf('leaf_broad.webp', 0.05),
  leaf_fine: leaf('leaf_fine.webp', 0.07),
  leaf_fern: leaf('leaf_fern.webp', 0.05),
  grass_tuft: leaf('grass_tuft.webp', 0.09),
  grass_dry: leaf('grass_dry.webp', 0.1),
  corn: leaf('corn.webp', 0.06),
};

export function createSurface(name, wind) {
  const s = SURFACES[name];
  if (s.metal) return new THREE.MeshStandardMaterial({ name, vertexColors: true, metalness: 0.6, roughness: 0.45 });
  if (!s.foliage) return new THREE.MeshLambertMaterial({ name, vertexColors: true });
  const m = new THREE.MeshLambertMaterial({ name, vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, alphaTest: 0.42 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind; shader.uniforms.sway = { value: s.sway };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float wind; uniform float sway;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float phase = wind * 1.7 + instanceMatrix[3].x * .21 + instanceMatrix[3].z * .17 + position.x * .9 + position.z * .7;
          float bendy = sway * min(position.y, 6.);
          transformed.x += sin(phase) * bendy; transformed.z += cos(phase * .83) * bendy * .7;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 texel = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))) * 512.;
        diffuseColor.a *= 1. + max(0., .5 * log2(max(dot(texel, texel), 1.))) * .28;`)
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * vec3(.2, .22, .15);\n#include <opaque_fragment>')
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  return m;
}

export function groundMaterial(assets, half) {
  const photo = (n) => ({ value: assets.tex(n, { repeat: true }) }), data = (n) => ({ value: assets.tex(n, { repeat: true, linear: true }) });
  const uniforms = {
    tDirt: photo('farm_dirt.jpg'), tGrass: photo('farm_grass.jpg'), tSoil: photo('farm_soil.jpg'), tForest: photo('farm_forest.jpg'),
    tDirtN: data('farm_dirt_n.jpg'), tNoise: data('farm_noise.jpg'), halfWidth: { value: half },
  };
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float lat; attribute vec2 cover; varying float vLat; varying vec2 vCover; varying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLat = lat; vCover = cover; vGround = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tDirt, tGrass, tSoil, tForest, tDirtN, tNoise; uniform float halfWidth;
        varying float vLat; varying vec2 vCover; varying vec2 vGround;
        float earth;
        vec3 layer(sampler2D map, vec2 at, float size, vec2 gx, vec2 gy) { return textureGrad(map, at / size, gx / size, gy / size).rgb; }`)
      .replace('#include <map_fragment>', `
        vec3 wide = texture2D(tNoise, vGround / 97.).rgb, mid = texture2D(tNoise, vGround / 19.).rgb, fine = texture2D(tNoise, vGround / 4.7).rgb;
        vec2 gx = dFdx(vGround), gy = dFdy(vGround);
        float a = abs(vLat);
        float soilK = smoothstep(.35, .65, vCover.x + (fine.g - .5) * .5), forestK = smoothstep(.3, .7, vCover.y + (mid.g - .5) * .8);
        float edge = 1. - smoothstep(halfWidth - 1.3, halfWidth + .7, a + (mid.r - .5) * 3. + (fine.g - .5) * 1.7);
        float crown = (1. - smoothstep(.1, .8, a + (fine.g - .5) * 1.3)) * smoothstep(.45, .7, wide.g * .6 + mid.g * .4) * .75;
        float strays = smoothstep(.72, .9, fine.g) * smoothstep(halfWidth * .55, halfWidth, a) * .6;
        earth = edge * (1. - max(crown, strays));
        float bank = smoothstep(halfWidth + 8.4, halfWidth + 9., a) * (1. - smoothstep(halfWidth + 9.6, halfWidth + 11., a)) * smoothstep(.4, .7, mid.g);
        vec3 grass = vec3(0.), soil = vec3(0.), forest = vec3(0.), dirt = vec3(0.);
        float open = 1. - earth;
        if (open * (1. - soilK) * (1. - forestK) > .004) {
          grass = mix(layer(tGrass, vGround, 3.4, gx, gy), layer(tGrass, vGround.yx, 12.7, gx.yx, gy.yx), .42);
          grass *= mix(vec3(.72, .86, .62), vec3(1.34, 1.14, .86), smoothstep(.25, .8, wide.r * .65 + mid.g * .35));
        }
        if (open * max(soilK, bank) > .004) soil = mix(layer(tSoil, vGround, 4.1, gx, gy), layer(tSoil, vGround.yx, 15., gx.yx, gy.yx), .35) * (.85 + .3 * wide.g);
        if (open * (1. - soilK) * forestK > .004) forest = mix(layer(tForest, vGround, 3., gx, gy), layer(tForest, vGround.yx, 9., gx.yx, gy.yx), .35) * (.7 + .5 * mid.r);
        vec3 land = mix(mix(grass, forest, forestK), soil, soilK);
        if (earth > .004) {
          dirt = mix(layer(tDirt, vGround, 4.3, gx, gy), layer(tDirt, vGround.yx, 14.3, gx.yx, gy.yx), .38);
          float wobble = (mid.r - .5) * 1.1;
          float r1 = abs(a - 2.1 + wobble), r2 = abs(a - 5.3 - wobble);
          float rut = max(exp(-r1 * r1 / .42), exp(-r2 * r2 / .5));
          dirt *= mix(.82 + .3 * fine.r, 1.16, rut * .75) * mix(vec3(.74, .7, .68), vec3(1.08), smoothstep(.2, .62, wide.b * .55 + mid.b * .45));
        }
        diffuseColor.rgb = mix(mix(land, soil * 1.1, bank * .8), dirt, earth);`)
      .replace('#include <normal_fragment_maps>', `
        float relief = max(earth, vCover.x) * .95;
        vec3 bump = relief > .02 ? textureGrad(tDirtN, vGround / 4.3, gx / 4.3, gy / 4.3).xyz * 2. - 1. : vec3(0.);
        normal = normalize(normal + mat3(viewMatrix) * vec3(bump.x, 0., -bump.y) * relief);`);
  };
  m.customProgramCacheKey = () => 'farm-ground';
  return m;
}
