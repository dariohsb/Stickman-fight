// Cadena de dibujo: escena (MSAA, una sola resolución) → oclusión y resplandor aparte → un pase que lo compone todo y
// aplica el mapeo de tonos → gradación final en pantalla. El compositor genérico de three.js volvía a resolver el
// búfer multimuestreado tras cada efecto y usaba búferes intermedios de 8 bytes por píxel, también multimuestreados.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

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

// Oclusión ambiental a partir de la profundidad que ya deja el dibujo de la escena: no hace falta volver a dibujar la
// geometría para sacar normales (se reconstruyen de la propia profundidad) y la hierba y las hojas también se oscurecen
// en su base. Dos pases a media resolución: cálculo con 10 lecturas por píxel y suavizado que respeta los bordes.
class DepthAO {
  constructor(depth) {
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.a = rt(); this.b = rt(); this.texture = this.b.texture;
    const FAR = 60, COM = `varying vec2 vUv; const float FAR = ${FAR}.0;
      vec2 packZ(float z) { float v = clamp(z / FAR, 0.0, 1.0) * 255.0; return vec2(floor(v) / 255.0, fract(v)); }
      float unpackZ(vec2 p) { return (p.x * 255.0 + p.y) / 255.0 * FAR; }`;
    this.m1 = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tDepth: { value: depth }, nf: { value: new THREE.Vector2() }, k: { value: new THREE.Vector2() }, px: { value: new THREE.Vector2() } },
      fragmentShader: `uniform highp sampler2D tDepth; uniform vec2 nf, k, px; ${COM}
        float Z(vec2 uv) { float d = textureLod(tDepth, uv, 0.0).r; return nf.x * nf.y / (nf.y - d * (nf.y - nf.x)); }
        vec3 P(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * k * z, -z); }
        void main() {
          float z = Z(vUv); if (z > FAR - 3.0) { gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0); return; } // cielo y lejanía: sin coste
          vec3 p = P(vUv, z); vec2 dx = vec2(px.x, 0.0), dy = vec2(0.0, px.y);
          // normal: de cada lado se usa el vecino más próximo en profundidad, para no mezclar superficies en los bordes
          float l = Z(vUv - dx), r = Z(vUv + dx), b = Z(vUv - dy), t = Z(vUv + dy);
          vec3 ax = abs(l - z) < abs(r - z) ? p - P(vUv - dx, l) : P(vUv + dx, r) - p, ay = abs(b - z) < abs(t - z) ? p - P(vUv - dy, b) : P(vUv + dy, t) - p;
          vec3 n = normalize(cross(ax, ay));
          float R = 0.55 + z * 0.012; vec2 rs = R / (z * k * 2.0); rs = min(rs, vec2(0.16));
          ivec2 q = ivec2(gl_FragCoord.xy) & 3; // trama de 4x4 giros distintos: el suavizado de 4x4 la promedia entera y no deja dibujo
          float ph = (float(((q.x ^ q.y) & 1) * 8 + (q.y & 1) * 4 + (((q.x ^ q.y) >> 1) & 1) * 2 + ((q.y >> 1) & 1)) + 0.5) / 16.0, occ = 0.0;
          for (int i = 0; i < 10; i++) {
            float fi = (float(i) + ph) / 10.0, an = (float(i) + ph) * 2.39996; vec2 uv = vUv + vec2(cos(an), sin(an)) * rs * sqrt(fi);
            vec3 v = P(uv, Z(uv)) - p; float vv = dot(v, v), f = max(0.0, 1.0 - vv / (R * R));
            occ += f * max(0.0, dot(v, n) * inversesqrt(vv + 1e-4) - 0.08 - z * 0.001);
          }
          float ao = pow(clamp(1.0 - occ * 0.27, 0.0, 1.0), 1.25);
          gl_FragColor = vec4(mix(ao, 1.0, smoothstep(FAR - 22.0, FAR - 4.0, z)), packZ(z), 1.0);
        }` });
    this.m2 = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: this.a.texture }, px: { value: new THREE.Vector2() } },
      fragmentShader: `uniform sampler2D t; uniform vec2 px; ${COM}
        void main() {
          vec4 c = texture2D(t, vUv); float z = unpackZ(c.gb), s = c.r, w = 1.0; if (c.g > 0.99) { gl_FragColor = vec4(1.0); return; }
          float tol = 1.0 / (0.06 + z * 0.03);
          ivec2 o = ivec2(gl_FragCoord.xy), mx = textureSize(t, 0) - 1;
          for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) { if (x == 0 && y == 0) continue;
            vec4 q = texelFetch(t, clamp(o + ivec2(x, y), ivec2(0), mx), 0); float a = max(0.0, 1.0 - abs(unpackZ(q.gb) - z) * tol); s += q.r * a; w += a; }
          gl_FragColor = vec4(vec3(s / w), 1.0);
        }` });
    this.fsq = new FullScreenQuad(this.m1);
  }
  setSize(w, h) { this.a.setSize(w, h); this.b.setSize(w, h); this.m1.uniforms.px.value.set(1 / w, 1 / h); this.m2.uniforms.px.value.set(1 / w, 1 / h); }
  render(r, cam) {
    const u = this.m1.uniforms, th = Math.tan(cam.fov * Math.PI / 360) / (cam.zoom || 1); u.nf.value.set(cam.near, cam.far); u.k.value.set(th * cam.aspect, th);
    this.fsq.material = this.m1; r.setRenderTarget(this.a); this.fsq.render(r);
    this.fsq.material = this.m2; r.setRenderTarget(this.b); this.fsq.render(r);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.m1.dispose(); this.m2.dispose(); this.fsq.dispose(); }
}

export class Pipeline {
  constructor(renderer, scene, camera, q, grade, rays) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.grade = grade; this.rays = rays; this.pr = 1;
    // R11G11B10: 4 bytes por píxel en vez de 8; con MSAA x4 es lo que más ancho de banda de memoria gastaba
    const r11 = renderer.extensions.has('EXT_color_buffer_float'), fmt = r11 ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type } : { type: THREE.HalfFloatType };
    this.readBuffer = new THREE.WebGLRenderTarget(1, 1, { ...fmt, samples: q.msaa || 0, resolveDepthBuffer: !!q.ao });
    if (q.ao) { const d = this.readBuffer.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; }
    this.out = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.ao = q.ao ? new DepthAO(this.readBuffer.depthTexture) : null;
    if (q.bloom) {
      // resplandor solo en lo muy brillante (fuego, sol, fogonazos) y de radio corto: no vela la imagen
      const b = this.bloom = new Bloom(new THREE.Vector2(256, 256), 0.2, 0.22, 2.6);
      // tope a lo que entra en el resplandor: un brillo de sol en un charco no puede convertirse en una mancha enorme
      const hp = b.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace('gl_FragColor = mix( outputColor, texel, alpha );', 'gl_FragColor = min( mix( outputColor, texel, alpha ), vec4( 4.0 ) );')
        // cuatro lecturas que promedian 4x4 píxeles: un brillo pequeño no parpadea al moverse
        .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse; uniform vec2 px;').replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = 0.25 * ( min( texture2D( tDiffuse, vUv + px ), vec4( 16.0 ) ) + min( texture2D( tDiffuse, vUv - px ), vec4( 16.0 ) ) + min( texture2D( tDiffuse, vUv + vec2( px.x, - px.y ) ), vec4( 16.0 ) ) + min( texture2D( tDiffuse, vUv + vec2( - px.x, px.y ) ), vec4( 16.0 ) ) );');
      b.highPassUniforms.px = hp.uniforms.px = { value: new THREE.Vector2() };
      if (r11) for (const t of [b.renderTargetBright, ...b.renderTargetsHorizontal, ...b.renderTargetsVertical]) { t.texture.format = THREE.RGBFormat; t.texture.type = THREE.UnsignedInt101111Type; }
    }
    if (q.smaa) { this.smaa = new SMAAPass(); this.out2 = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }); }
    this.mat = new THREE.ShaderMaterial({
      defines: { ...(this.ao ? { AO: 1 } : {}), ...(this.bloom ? { BLOOM: 1 } : {}) },
      uniforms: { tScene: { value: this.readBuffer.texture }, tAO: { value: this.ao && this.ao.texture }, tBloom: { value: this.bloom && this.bloom.renderTargetsHorizontal[0].texture }, aoK: { value: 0.95 }, toneMappingExposure: { value: 1 } },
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
          c = sRGBTransferOETF(vec4(AgXToneMapping(c), 1.0)).rgb;
          gl_FragColor = vec4(c + (ign(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); // tramado: sin bandas en el cielo
        }` });
    this.fsq = new FullScreenQuad(this.mat); this.msaa = q.msaa || 0; this.lite = false;
    this.mask = new THREE.ShaderMaterial({ colorWrite: false, uniforms: { k: { value: 0 } }, fragmentShader: 'void main(){ gl_FragColor = vec4(0.0); }',
      vertexShader: 'uniform float k; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); p.xyz -= normalize(normalMatrix * normal) * k * max(-p.z, 0.0); gl_Position = projectionMatrix * p; gl_Position.z = -0.9999 * gl_Position.w; }' });
  }
  setPixelRatio(p) { this.pr = p; }
  setSize(w, h) {
    w = Math.max(1, Math.floor(w * this.pr)); h = Math.max(1, Math.floor(h * this.pr));
    this.readBuffer.setSize(w, h); this.out.setSize(w, h); if (this.out2) this.out2.setSize(w, h);
    if (this.ao) this.ao.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); // a media resolución: sin diferencia visible
    if (this.bloom) this.bloom.setSize(w >> 1, h >> 1); // el resplandor es un difuminado: desde un cuarto de resolución se ve igual y cuesta cuatro veces menos
    if (this.bloom) this.bloom.highPassUniforms.px.value.set(1 / w, 1 / h);
    if (this.smaa) this.smaa.setSize(w, h); if (this.rays) this.rays.setSize(w, h);
  }
  // modo de ahorro (equipos que no llegan ni con la resolución mínima): sin oclusión y con la mitad de muestras
  setLite(on) {
    if (this.lite === on) return; this.lite = on; this.mat.uniforms.aoK.value = on ? 0 : 0.95;
    const n = on ? Math.min(2, this.msaa) : this.msaa; if (this.readBuffer.samples !== n) { this.readBuffer.dispose(); this.readBuffer.samples = n; }
  }
  render(dt, vm) {
    const r = this.r; let t = this.out;
    r.setRenderTarget(this.readBuffer);
    if (vm) {
      // el arma tapa buena parte de la pantalla: su silueta (encogida unos píxeles, para que no asome en el borde) se
      // marca antes en la profundidad y la GPU no llega a sombrear nada de lo que queda detrás
      const u = this.mask.uniforms; u.k.value = 4 * 2 * Math.tan(vm.cam.fov * Math.PI / 360) / this.readBuffer.height;
      vm.mask.material = this.mask; r.clear(); r.autoClear = false;
      const kids = vm.mask.parent.children; for (const c of kids) c.visible = c === vm.mask; r.render(vm.scene, vm.cam); for (const c of kids) c.visible = c !== vm.mask;
      r.render(this.scene, this.camera); r.autoClear = true;
    } else r.render(this.scene, this.camera);
    if (this.ao && !this.lite) this.ao.render(r, this.camera);
    if (this.bloom) this.bloom.draw(r, this.readBuffer.texture);
    this.mat.uniforms.toneMappingExposure.value = r.toneMappingExposure;
    r.setRenderTarget(t); this.fsq.render(r);
    if (this.smaa) { this.smaa.renderToScreen = false; this.smaa.render(r, this.out2, t); t = this.out2; }
    if (this.rays) this.rays.render(r, null, t);
    this.grade.renderToScreen = true; this.grade.render(r, null, t);
  }
  dispose() {
    for (const x of [this.readBuffer, this.out, this.out2, this.ao, this.bloom, this.smaa, this.rays, this.grade, this.mat, this.mask, this.fsq]) if (x && x.dispose) x.dispose();
    if (this.bloom) this.bloom.materialHighPassFilter.dispose();
  }
}
