// Cadena de dibujo: escena (MSAA, una sola resolución) → oclusión y resplandor aparte → un pase que lo compone todo y
// aplica el mapeo de tonos → gradación final en pantalla. El compositor genérico de three.js volvía a resolver el
// búfer multimuestreado tras cada efecto y usaba búferes intermedios de 8 bytes por píxel, también multimuestreados.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// resplandor sin el volcado final sobre la escena (obligaba a resolver otra vez el MSAA): se suma en la composición
class Bloom extends UnrealBloomPass {
  draw(r, src) {
    const q = this._fsQuad, go = (m, rt) => { q.material = m; r.setRenderTarget(rt); q.render(r); };
    this.highPassUniforms.tDiffuse.value = src; go(this.materialHighPassFilter, this.renderTargetBright);
    let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const m = this.separableBlurMaterials[i], u = m.uniforms, H = this.renderTargetsHorizontal[i], V = this.renderTargetsVertical[i];
      u.colorTexture.value = input.texture; u.direction.value = UnrealBloomPass.BlurDirectionX; go(m, H);
      u.colorTexture.value = H.texture; u.direction.value = UnrealBloomPass.BlurDirectionY; go(m, V); input = V;
    }
    const c = this.compositeMaterial.uniforms; c.bloomStrength.value = this.strength; c.bloomRadius.value = this.radius; c.bloomTintColors.value = this.bloomTintColors;
    go(this.compositeMaterial, this.renderTargetsHorizontal[0]);
  }
}

function makeAO(scene, camera) {
  // la oclusión solo se nota de cerca (radio de medio metro): a partir de AO_FAR ni se dibuja ni se calcula
  const AO_FAR = 60, cam = new THREE.PerspectiveCamera(); cam.matrixAutoUpdate = false;
  const ao = new GTAOPass(scene, cam, 1, 1);
  ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  ao.gtaoMaterial.defines.FRAGMENT_OUTPUT = `vec4(vec3(mix(ao, 1., smoothstep(${AO_FAR - 20}., ${AO_FAR - 3}., -viewPos.z))), 1.)`; // se desvanece antes de cortarse
  ao.output = GTAOPass.OUTPUT.Off; // la mezcla la hace el pase de composición
  for (const rt of [ao.normalRenderTarget, ao.gtaoRenderTarget, ao.pdRenderTarget]) rt.texture.type = THREE.UnsignedByteType; // 8 bits bastan
  ao.normalRenderTarget.depthTexture.format = THREE.DepthFormat; ao.normalRenderTarget.depthTexture.type = THREE.UnsignedIntType;
  // la hierba, las hojas y las partículas no entran en el pase de normales (saldrían como placas opacas)
  ao._overrideVisibility = function () {
    const cache = this._visibilityCache;
    this.scene.traverseVisible(o => { const m = o.material; if (o.isPoints || o.isLine || o.isSprite || (m && !Array.isArray(m) && (m.transparent || m.alphaTest > 0)) || o.userData.noAO) { o.visible = false; cache.push(o); } });
  };
  ao.sync = (src) => {
    cam.fov = src.fov; cam.aspect = src.aspect; cam.near = 0.1; cam.far = AO_FAR; cam.updateProjectionMatrix();
    cam.matrixWorld.copy(src.matrixWorld); cam.matrixWorldInverse.copy(src.matrixWorldInverse); cam.matrix.copy(src.matrixWorld); cam.matrix.decompose(cam.position, cam.quaternion, cam.scale);
  };
  ao.camera.matrixWorldAutoUpdate = false;
  return ao;
}

export class Pipeline {
  constructor(renderer, scene, camera, q, grade, rays) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.grade = grade; this.rays = rays; this.pr = 1;
    // R11G11B10: 4 bytes por píxel en vez de 8; con MSAA x4 es lo que más ancho de banda de memoria gastaba
    const r11 = renderer.extensions.has('EXT_color_buffer_float'), fmt = r11 ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type } : { type: THREE.HalfFloatType };
    this.readBuffer = new THREE.WebGLRenderTarget(1, 1, { ...fmt, samples: q.msaa || 0, resolveDepthBuffer: false });
    this.out = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.ao = q.ao ? makeAO(scene, camera) : null;
    if (q.bloom) {
      // resplandor solo en lo muy brillante (fuego, sol, fogonazos) y de radio corto: no vela la imagen
      const b = this.bloom = new Bloom(new THREE.Vector2(256, 256), 0.2, 0.22, 2.6);
      // tope a lo que entra en el resplandor: un brillo de sol en un charco no puede convertirse en una mancha enorme
      const hp = b.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace('gl_FragColor = mix( outputColor, texel, alpha );', 'gl_FragColor = min( mix( outputColor, texel, alpha ), vec4( 4.0 ) );');
      if (r11) for (const t of [b.renderTargetBright, ...b.renderTargetsHorizontal, ...b.renderTargetsVertical]) { t.texture.format = THREE.RGBFormat; t.texture.type = THREE.UnsignedInt101111Type; }
    }
    if (q.smaa) { this.smaa = new SMAAPass(); this.out2 = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }); }
    this.mat = new THREE.ShaderMaterial({
      defines: { ...(this.ao ? { AO: 1 } : {}), ...(this.bloom ? { BLOOM: 1 } : {}) },
      uniforms: { tScene: { value: this.readBuffer.texture }, tAO: { value: this.ao && this.ao.pdRenderTarget.texture }, tBloom: { value: this.bloom && this.bloom.renderTargetsHorizontal[0].texture }, aoK: { value: 0.95 }, toneMappingExposure: { value: 1 } },
      vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: false,
      fragmentShader: `uniform sampler2D tScene, tAO, tBloom; uniform float aoK; varying vec2 vUv;
        #include <tonemapping_pars_fragment>
        float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        void main() {
          vec3 c = texture2D(tScene, vUv).rgb;
          #ifdef AO
            c *= mix(1.0, texture2D(tAO, vUv).r, aoK);
          #endif
          #ifdef BLOOM
            c += texture2D(tBloom, vUv).rgb;
          #endif
          c = sRGBTransferOETF(vec4(ACESFilmicToneMapping(c), 1.0)).rgb;
          gl_FragColor = vec4(c + (ign(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); // tramado: sin bandas en el cielo
        }` });
    this.fsq = new FullScreenQuad(this.mat);
  }
  setPixelRatio(p) { this.pr = p; }
  setSize(w, h) {
    w = Math.max(1, Math.floor(w * this.pr)); h = Math.max(1, Math.floor(h * this.pr));
    this.readBuffer.setSize(w, h); this.out.setSize(w, h); if (this.out2) this.out2.setSize(w, h);
    if (this.ao) this.ao.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); // a media resolución: sin diferencia visible
    if (this.bloom) this.bloom.setSize(w, h); if (this.smaa) this.smaa.setSize(w, h); if (this.rays) this.rays.setSize(w, h);
  }
  render(dt) {
    const r = this.r; let t = this.out;
    r.setRenderTarget(this.readBuffer); r.render(this.scene, this.camera);
    if (this.ao) { this.ao.sync(this.camera); this.ao.render(r, null, this.readBuffer); }
    if (this.bloom) this.bloom.draw(r, this.readBuffer.texture);
    this.mat.uniforms.toneMappingExposure.value = r.toneMappingExposure;
    r.setRenderTarget(t); this.fsq.render(r);
    if (this.smaa) { this.smaa.renderToScreen = false; this.smaa.render(r, this.out2, t); t = this.out2; }
    if (this.rays) this.rays.render(r, null, t);
    this.grade.renderToScreen = true; this.grade.render(r, null, t);
  }
  dispose() {
    for (const x of [this.readBuffer, this.out, this.out2, this.ao, this.bloom, this.smaa, this.rays, this.grade, this.mat, this.fsq]) if (x && x.dispose) x.dispose();
    if (this.ao) this.ao.gtaoMaterial.dispose(); if (this.bloom) this.bloom.materialHighPassFilter.dispose();
  }
}
