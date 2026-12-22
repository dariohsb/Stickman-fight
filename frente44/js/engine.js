// Motor gráfico: renderizador, cielo, sol con sombras, iluminación por imagen y posprocesado
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';

// luces puntuales (fogonazos, explosiones, fuegos): three.js calcula la iluminación completa de todas en cada
// píxel aunque estén apagadas o lejos; aquí se salta la que no llega al píxel (imagen idéntica, mucho menos cálculo)
{ const k = 'lights_fragment_begin', c = THREE.ShaderChunk[k], i = c.indexOf('getPointLightInfo('), j = c.indexOf('RE_Direct(', i);
  if (i > 0 && j > 0) THREE.ShaderChunk[k] = c.slice(0, j) + 'if ( directLight.visible ) ' + c.slice(j); }

// calidad: sombras, oclusión ambiental, hierba, resolución
export const QUALITY = {
  baja: { name: 'Baja', shadowEvery: 3, pr: 1, outPr: 1.5, tex: 1024, cascades: [18, 80], minScale: 0.6, shadow: 1024, msaa: 0, ao: false, bloom: false, smaa: true, grass: 0, trees: 0.5, particles: 0.5, aniso: 4 },
  media: { name: 'Media', rays: 0.8, dust: 0.6, shadowEvery: 2, pr: 1.5, outPr: 2, tex: 1024, cascades: [22, 100], minScale: 0.6, shadow: 1536, msaa: 4, ao: false, bloom: false, smaa: false, grass: 9000, trees: 0.8, particles: 0.8, aniso: 16 },
  alta: { name: 'Alta', rays: 1, dust: 1, shadowEvery: 2, pr: 1.75, outPr: 2, tex: 1024, cascades: [24, 120], minScale: 0.7, shadow: 2048, msaa: 4, ao: true, bloom: true, smaa: false, grass: 22000, trees: 1, particles: 1, aniso: 16 },
  ultra: { name: 'Ultra', rays: 1, dust: 1, shadowEvery: 1, pr: 2, outPr: 2, tex: 2048, cascades: [26, 150], minScale: 0.75, shadow: 3072, msaa: 4, ao: true, bloom: true, smaa: false, grass: 42000, trees: 1, particles: 1, aniso: 16 }
};

// sombras del sol en dos cascadas: una muy nítida alrededor del jugador y otra amplia para lo lejano.
// Cada caja se ajusta en el espacio de la luz al volumen real que recibe sombra (con el sol bajo, una caja
// cuadrada malgastaría casi toda la resolución a lo largo de la dirección del sol) y se alinea al texel
// para que las sombras no tiemblen al moverse.
const _lom = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _v = new THREE.Vector3(), _ld = new THREE.Vector3(), _c = new THREE.Vector3();
class FitSunShadow extends SunLightShadow {
  constructor() { super(); this.ranges = [24, 140]; this.tops = [14, 30]; this.focus = new THREE.Vector3(); this.fwd = new THREE.Vector3(1, 0, 0); this.nearOnly = false; this.farOnly = false; this._skipFar = false; this._skipNear = false; }
  // cada cascada puede redibujarse sola (y en fotogramas distintos): solo se borra y dibuja su mitad del atlas
  getViewportCount() { return this._skipFar ? 1 : 2; }
  // con la cercana saltada, su frustum vacío descarta todo antes de procesar vértices
  getFrustum(i = 0) { return i === 0 && this._skipNear ? _noFrustum : this._frustums[i]; }
  updateMatrices(light) {
    this._skipFar = false; this._skipNear = false;
    const near = this.nearOnly, farO = this.farOnly && !near && !!this.map; this.nearOnly = this.farOnly = false;
    if (this.map) { this.map.scissorTest = near || farO; this.map.scissor.set(farO ? this.mapSize.x : 0, 0, this.mapSize.x, this.mapSize.y); }
    const inset = Math.min(0.25, (Math.ceil(this.radius) + 1) / this.mapSize.x);
    for (let i = 0; i < 2; i++) this._viewports[i].set(i + inset, inset, 1 - 2 * inset, 1 - 2 * inset);
    const res = this.mapSize.x * (1 - 2 * inset);
    _ld.setFromMatrixPosition(light.matrixWorld).negate().normalize();
    _lom.lookAt(_c.set(0, 0, 0), _ld, _v.set(0, 1, 0)); _inv.copy(_lom).transpose();
    this._skipNear = farO;
    for (let i = farO ? 1 : 0; i < (near ? 1 : 2); i++) {
      const R = this.ranges[i], top = this.tops[i];
      // el centro se adelanta un poco hacia donde se mira: más sombra útil delante que detrás
      const cx = this.focus.x + this.fwd.x * R * 0.35, cz = this.focus.z + this.fwd.z * R * 0.35, cy = this.focus.y;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, lx = 0, ly = 0;
      for (let k = 0; k < 8; k++) {
        _v.set(((k & 1) ? R : -R), (k & 2) ? top : -4, ((k & 4) ? R : -R)).applyMatrix4(_inv);
        x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y); z0 = Math.min(z0, _v.z); z1 = Math.max(z1, _v.z);
      }
      _c.set(cx, cy, cz).applyMatrix4(_inv);
      const hx = (x1 - x0) * 0.5, hy = (y1 - y0) * 0.5, tx = 2 * hx / res, ty = 2 * hy / res;
      lx = Math.round((_c.x + (x0 + x1) * 0.5) / tx) * tx; ly = Math.round((_c.y + (y0 + y1) * 0.5) / ty) * ty;
      // el plano cercano se aleja hacia el sol para que tejados y árboles fuera de la caja sigan proyectando sombra
      const zTop = _c.z + z1 + 160;
      const cam = this._cameras[i];
      cam.position.set(lx, ly, zTop).applyMatrix4(_lom);
      cam.quaternion.setFromRotationMatrix(_lom);
      cam.left = -hx; cam.right = hx; cam.top = hy; cam.bottom = -hy; cam.near = 0.5; cam.far = zTop - (_c.z + z0) + 2;
      cam.coordinateSystem = this.camera.coordinateSystem; cam._reversedDepth = this.camera.reversedDepth;
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      this._cascadeData[i].set(-1e10, 1e10, 1e10, 0);
      this._updateMatrix(cam, this._matrices[i], this._frustums[i], this._viewports[i]);
    }
  }
}

// atmósfera: niebla que se espesa cerca del suelo y se tiñe hacia el sol, y sombras de nubes
// (se modifican los fragmentos de sombreador comunes antes de compilar ningún material)
function installAtmosphere(sunDir) {
  const S = THREE.ShaderChunk, f = (v) => v.toFixed(4);
  const sun = `vec3(${f(sunDir.x)}, ${f(sunDir.y)}, ${f(sunDir.z)})`;
  S.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogWP;\n#endif';
  S.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogWP = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
  S.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWP;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear; uniform float fogFar;
    #endif
    float atmH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float atmN(vec2 p) { vec2 i = floor(p), q = fract(p); q = q * q * (3.0 - 2.0 * q);
      return mix(mix(atmH(i), atmH(i + vec2(1, 0)), q.x), mix(atmH(i + vec2(0, 1)), atmH(i + vec2(1, 1)), q.x), q.y); }
    float cloudShade(vec3 wp) { vec2 p = wp.xz * 0.011 + vec2(3.1, 7.7); float n = atmN(p) * 0.65 + atmN(p * 2.3) * 0.35; return mix(0.42, 1.0, smoothstep(0.38, 0.62, n)); }
  #endif`;
  S.fog_fragment = `#ifdef USE_FOG
    #ifdef FOG_EXP2
      vec3 fV = vFogWP - cameraPosition; float fD = length(fV); vec3 fDir = fV / max(fD, 1e-3);
      float fH = max(0.0, (vFogWP.y + cameraPosition.y) * 0.5 + 2.0);
      float fDen = fogDensity * (0.6 + 0.7 * exp(-fH * 0.08));
      float fogFactor = 1.0 - exp(- fDen * fDen * fD * fD);
      float fSun = pow(max(dot(fDir, ${sun}), 0.0), 6.0);
      vec3 fCol = mix(fogColor, vec3(1.0, 0.78, 0.55), fSun * 0.5);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fCol, fogFactor);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
    #endif
  #endif`;
  // elección de cascada según si el punto cae dentro de la caja nítida (con fundido en el borde)
  {
    const a = S.shadowmap_pars_fragment.indexOf('\t\tfloat getSunShadow('), e0 = S.shadowmap_pars_fragment.indexOf('return shadow;\n\t\t}', a), b = e0 > 0 ? e0 + 'return shadow;\n\t\t}'.length : -1;
    if (a > 0 && b > a) S.shadowmap_pars_fragment = S.shadowmap_pars_fragment.slice(0, a) + `
    #if defined( SHADOWMAP_TYPE_PCF )
    float getSunShadow( sampler2DShadow shadowMap, SunLightShadow sl, int shadowIndex ) {
    #else
    float getSunShadow( sampler2D shadowMap, SunLightShadow sl, int shadowIndex ) {
    #endif
      vec4 wp = vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * sl.shadowNormalBias, 1.0 );
      int o = shadowIndex * SUN_LIGHT_CASCADES;
      vec4 c0 = sunShadowMatrix[ o ] * wp; vec3 p0 = c0.xyz / c0.w;
      float e = min( min( p0.x, 0.5 - p0.x ) * 2.0, min( p0.y, 1.0 - p0.y ) );
      float w = ( p0.z > 1.0 ) ? 1.0 : 1.0 - smoothstep( 0.02, 0.09, e );
      float s0 = 1.0, s1 = 1.0;
      if ( w < 1.0 ) s0 = getShadow( shadowMap, sl.shadowMapSize, sl.shadowIntensity, sl.shadowBias, sl.shadowRadius, c0 );
      if ( w > 0.0 ) s1 = getShadow( shadowMap, sl.shadowMapSize, sl.shadowIntensity, sl.shadowBias * 1.6, sl.shadowRadius * 0.8, sunShadowMatrix[ o + 1 ] * wp );
      return mix( s0, s1, w );
    }
` + S.shadowmap_pars_fragment.slice(b);
  }
  const SL = 'getSunLightInfo( sunLight, directLight );';
  if (S.lights_fragment_begin.includes(SL)) S.lights_fragment_begin = S.lights_fragment_begin.replace(SL, SL + '\n #ifdef USE_FOG\n directLight.color *= cloudShade(vFogWP);\n #endif');
  const L = 'getDirectionalLightInfo( directionalLight, directLight );';
  if (S.lights_fragment_begin.includes(L)) S.lights_fragment_begin = S.lights_fragment_begin.replace(L, L + '\n #ifdef USE_FOG\n directLight.color *= cloudShade(vFogWP);\n #endif');
}

// rayos de sol a media resolución (en cada eje): lo brillante cerca del sol se difumina en dirección radial
class RaysPass extends Pass {
  constructor(grade) {
    super(); this.needsSwap = false; this.grade = grade;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, sunUV: grade.uniforms.sunUV, aspect: grade.uniforms.aspect, time: grade.uniforms.time },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 sunUV; uniform float aspect, time; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        void main(){
          vec2 st = (sunUV - vUv) / 22.0, uv = vUv + st * h(vUv * 731.0 + time); float acc = 0.0, dec = 1.0;
          for (int i = 0; i < 22; i++) {
            uv += st; vec3 s = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb;
            acc += smoothstep(0.9, 1.0, dot(s, vec3(0.3, 0.55, 0.15))) * exp(-length((uv - sunUV) * vec2(aspect, 1.0)) * 4.0) * dec; dec *= 0.96;
          }
          gl_FragColor = vec4(acc / 22.0, 0.0, 0.0, 1.0);
        }`, depthTest: false, depthWrite: false });
    this.fsq = new FullScreenQuad(this.mat); grade.uniforms.tRays.value = this.rt.texture;
  }
  setSize(w, h) { this.rt.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.grade.uniforms, on = u.rays.value > 0 && u.rayAmt.value > 0.001;
    u.useRays.value = on ? 1 : 0; if (!on) return; // sin el sol en pantalla no cuesta nada
    this.mat.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.rt); this.fsq.render(renderer);
  }
  dispose() { this.rt.dispose(); this.mat.dispose(); this.fsq.dispose(); }
}
// gradación de color final: viñeta, grano de película, leve aberración y tinte cálido
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, tRays: { value: null }, useRays: { value: 0 }, sunUV: { value: new THREE.Vector2(-9, -9) }, sunAmt: { value: 0 }, aspect: { value: 1.6 }, rays: { value: 1 }, rayAmt: { value: 0 }, texel: { value: new THREE.Vector2(1 / 1024, 1 / 576) }, sharp: { value: 0.3 }, time: { value: 0 }, vig: { value: 0.35 }, grain: { value: 0 }, hurt: { value: 0 }, flash: { value: 0 }, sat: { value: 0.88 }, ca: { value: 0.0006 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse, tRays; uniform float useRays; uniform vec2 sunUV; uniform float sunAmt, rayAmt, aspect, rays, sharp; uniform vec2 texel; uniform float time, vig, grain, hurt, flash, sat, ca; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    // Catmull-Rom en 5 lecturas bilineales (se omiten las esquinas, de peso casi nulo)
    vec3 upscale(vec2 uv) {
      vec2 sz = 1.0 / texel, sp = uv * sz, tc = floor(sp - 0.5) + 0.5, f = sp - tc;
      vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
      vec2 w12 = w1 + w2, t0 = (tc - 1.0) * texel, t3 = (tc + 2.0) * texel, t12 = (tc + w2 / w12) * texel;
      vec3 r = texture2D(tDiffuse, vec2(t12.x, t0.y)).rgb * (w12.x * w0.y) + texture2D(tDiffuse, vec2(t0.x, t12.y)).rgb * (w0.x * w12.y)
        + texture2D(tDiffuse, t12).rgb * (w12.x * w12.y) + texture2D(tDiffuse, vec2(t3.x, t12.y)).rgb * (w3.x * w12.y) + texture2D(tDiffuse, vec2(t12.x, t3.y)).rgb * (w12.x * w3.y);
      float ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
      return max(r / ws, 0.0);
    }
    void main(){
      vec2 d = vUv - 0.5; float r = length(d);
      // reescalado: la escena se dibuja a resolución interna y aquí se reconstruye a la de la pantalla
      // con un filtro bicúbico Catmull-Rom (bordes definidos en vez del emborronado bilineal)
      vec3 c = upscale(vUv);
      // nitidez adaptativa por contraste (tipo RCAS): realza el detalle fino sin halos ni puntos oscuros
      vec3 nN = texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb, nS = texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb;
      vec3 nE = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb, nW = texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb;
      vec3 mn = min(min(min(nN, nS), min(nE, nW)), c), mx = max(max(max(nN, nS), max(nE, nW)), c);
      vec3 amp = clamp(min(mn, 1.0 - min(mx, vec3(1.0))) / max(mx, vec3(1e-3)), 0.0, 1.0);
      vec3 wgt = -sqrt(amp) * sharp * 0.19;
      c = clamp((c + (nN + nS + nE + nW) * wgt) / (1.0 + 4.0 * wgt), mn * 0.92, mx * 1.05 + 0.005);
      // aberración cromática solo como efecto de daño
      if (hurt > 0.01) { vec2 o = d * ca * hurt * 6.0; c.r = mix(c.r, texture2D(tDiffuse, vUv + o).r, 0.8); c.b = mix(c.b, texture2D(tDiffuse, vUv - o).b, 0.8); }
      float l = dot(c, vec3(0.299,0.587,0.114));
      c = mix(vec3(l), c, sat - hurt * 0.5);
      c *= vec3(1.03, 1.0, 0.94);
      // resplandor del sol y reflejos de la lente
      if (sunAmt > 0.001 || rayAmt > 0.001) {
        vec2 sd = (vUv - sunUV) * vec2(aspect, 1.0); float d = length(sd);
        vec3 sc = vec3(1.0, 0.82, 0.6);
        c += sc * sunAmt * (exp(-d * 5.0) * 0.14 + exp(-d * 26.0) * 0.3 + max(0.0, 1.0 - abs(sd.y) * 60.0) * exp(-abs(sd.x) * 2.5) * 0.05);
        // rayos de luz: lo brillante cerca del sol se difumina en dirección radial (pasa entre hojas y tejados)
        // (se calculan aparte a un cuarto de los píxeles: son un difuminado suave y costaban 22 lecturas por píxel)
        if (useRays > 0.5) c += vec3(1.0, 0.8, 0.55) * texture2D(tRays, vUv).r * rayAmt * rays * 0.7 * exp(-d * 2.0);
        vec2 axis = vec2(0.5) - sunUV;
        for (int i = 1; i <= 3; i++) { float k = float(i) * 0.55; vec2 gp = sunUV + axis * (1.0 + k); float gd = length((vUv - gp) * vec2(aspect, 1.0)); c += vec3(0.55, 0.7, 1.0) * sunAmt * 0.035 * (1.0 - smoothstep(0.0, 0.07 + k * 0.03, gd)); }
      }
      c *= 1.0 - vig * smoothstep(0.32, 0.85, r);
      c = mix(c, vec3(0.45, 0.02, 0.02) * (0.4 + l), hurt * smoothstep(0.2, 0.75, r) * 0.85);
      c += (h(gl_FragCoord.xy * 0.37 + time) - 0.5) * grain;
      c += flash;
      gl_FragColor = vec4(c, 1.0);
    }`
};

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.9;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 900);
    this.scene.add(this.camera);
    // arma en primera persona: escena aparte encima de todo (no atraviesa paredes)
    this.vmScene = new THREE.Scene();
    this.vmCam = new THREE.PerspectiveCamera(52, 1, 0.01, 10);
    this.vmScene.add(this.vmCam);
    this.q = QUALITY.alta;
    this.fovBase = 72;
    this.frame = 0; this.resScale = 1; this.ftAvg = 16.7; this.adaptT = 0; this.dynRes = true;
  }
  // cielo físico al atardecer, luz solar y entorno para reflejos
  setupSky(opts = {}) {
    const s = this.scene;
    const sky = this.sky = new Sky(); sky.scale.setScalar(4000); sky.renderOrder = 2;
    // el disco solar del cielo llega a valores enormes: sin tope, el resplandor (bloom) lavaba media pantalla al mirar hacia el sol
    sky.material.fragmentShader = sky.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( min( texColor, vec3( 2.4 ) ), 1.0 );'); // por debajo del umbral del resplandor (2.6) // el último de los opacos: solo se calcula donde no hay nada delante
    const u = sky.material.uniforms;
    if (u.cloudCoverage) { u.cloudCoverage.value = 0.45; u.cloudDensity.value = 0.55; u.cloudElevation.value = 0.55; }
    u.turbidity.value = opts.turbidity ?? 4.5; u.rayleigh.value = opts.rayleigh ?? 2.0; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.86;
    const elev = THREE.MathUtils.degToRad(opts.elev ?? 13), az = THREE.MathUtils.degToRad(opts.az ?? 235);
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - elev, az);
    u.sunPosition.value.copy(this.sunDir);
    installAtmosphere(this.sunDir);
    s.add(sky);
    // entorno (IBL) generado a partir del propio cielo
    const pm = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.scale.setScalar(1000); sky2.material.uniforms.sunPosition.value.copy(this.sunDir);
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) sky2.material.uniforms[k].value = u[k].value;
    envScene.add(sky2);
    // suelo del entorno: tono de tierra soleada. Además de los reflejos de abajo, da la luz rebotada (cálida) que reciben
    // los muros en sombra, los aleros y los bajos de las copas; sale gratis (la iluminación del entorno ya se calcula)
    // frente a una luz hemisférica aparte, que costaba ~12 % del fotograma
    const gr = new THREE.Mesh(new THREE.CircleGeometry(900, 16), new THREE.MeshBasicMaterial({ color: 0xb89c72 })); gr.rotation.x = -Math.PI / 2; gr.position.y = -5; envScene.add(gr);
    this.envRT = pm.fromScene(envScene, 0.02);
    s.environment = this.envRT.texture; s.environmentIntensity = 0.4;
    pm.dispose();
    // sol con sombras en cascada (ver FitSunShadow); la luz brilla desde su posición hacia el origen
    const sun = this.sun = new SunLight(0xffd6aa, 2.3);
    sun.shadow = new FitSunShadow();
    sun.castShadow = true; sun.shadow.bias = -0.00012; sun.shadow.normalBias = 0.03;
    sun.position.copy(this.sunDir).multiplyScalar(100);
    s.add(sun);
    // (la luz hemisférica que había aquí nunca llegó a añadirse a la escena; el rebote del suelo va en el entorno, arriba)
    s.fog = new THREE.FogExp2(0xa8aca2, 0.0038);
    // motas de polvo en el aire alrededor de la cámara: brillan al mirar hacia el sol
    {
      const N = 600, pos = new Float32Array(N * 3), seed = new Float32Array(N);
      for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * 18; pos[i * 3 + 1] = Math.random() * 18; pos[i * 3 + 2] = Math.random() * 18; seed[i] = Math.random(); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
      const m = new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 }, uSun: { value: this.sunDir.clone() }, uPx: { value: 1 } },
        vertexShader: `uniform float uT, uPx; uniform vec3 uSun; attribute float seed; varying float vA;
          void main() {
            vec3 drift = vec3(uT * 0.25, sin(uT * 0.3 + seed * 6.28) * 0.4 + uT * 0.04, uT * 0.12) + vec3(sin(uT * 0.7 + seed * 40.0), 0.0, cos(uT * 0.6 + seed * 30.0)) * 0.3;
            vec3 p = mod(position + drift - cameraPosition + 9.0, 18.0) - 9.0;
            vec3 wp = cameraPosition + p; vec4 mv = viewMatrix * vec4(wp, 1.0);
            float d = length(p); vec3 vd = p / max(d, 0.001);
            float fwd = pow(max(dot(vd, uSun), 0.0), 5.0);
            vA = (0.06 + fwd * 0.9) * smoothstep(9.0, 4.0, d) * smoothstep(0.3, 1.2, d) * (0.5 + 0.5 * sin(uT * 1.3 + seed * 20.0));
            gl_Position = projectionMatrix * mv; gl_PointSize = clamp((1.2 + seed * 1.6) * uPx * 60.0 / -mv.z, 1.0, 6.0);
          }`,
        fragmentShader: `varying float vA; void main() { vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.1, length(q)) * vA; gl_FragColor = vec4(vec3(1.0, 0.86, 0.66) * 1.6, a); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
      });
      const pts = this.dust = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 4; s.add(pts);
    }
    this.fogBase = 0.0032; s.fog.density = 0.0032;
  }
  setQuality(key) {
    const q = this.q = QUALITY[key] || QUALITY.alta; this.qKey = key; const r = this.renderer;
    r.shadowMap.type = THREE.PCFShadowMap; // (PCFSoft ya no existe: la suavidad la da el radio)
    // sombra suave en todas las calidades: el filtrado usa siempre 5 lecturas, el radio no cuesta nada
    if (this.sun) this.sun.shadow.radius = 2;
    if (this.sun) {
      // el atlas de las dos cascadas mide el doble de ancho: se limita al tamaño máximo de textura del equipo
      const mx = this.renderer.capabilities.maxTextureSize || 4096, ms = Math.min(q.shadow, Math.floor(mx / 2));
      this.sun.shadow.mapSize.set(ms, ms); this.sun.shadow.ranges = q.cascades.slice();
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    this.buildComposer(); this.resize();
  }
  buildComposer() {
    // al cambiar de calidad se liberan también los búferes de cada efecto (antes solo los del compositor: fuga de memoria de GPU)
    if (this.composer) { for (const p of this.composer.passes) if (p.dispose) p.dispose(); this.composer.dispose(); }
    const q = this.q, r = this.renderer;
    // multimuestreo (MSAA) en la escena: bordes limpios y, con alfa a cobertura, hojas e hierba sin dientes de sierra
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: q.msaa || 0 });
    const c = this.composer = new EffectComposer(r, rt);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (q.ao) {
      const ao = this.ao = new GTAOPass(this.scene, this.camera, 1, 1);
      ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      ao.blendIntensity = 0.95;
      // la hierba, las hojas y las partículas no entran en el pase de normales (saldrían como placas opacas)
      ao._overrideVisibility = function () {
        const cache = this._visibilityCache;
        this.scene.traverseVisible(o => {
          const m = o.material;
          if (o.isPoints || o.isLine || o.isSprite || (m && !Array.isArray(m) && (m.transparent || m.alphaTest > 0)) || o.userData.noAO) { o.visible = false; cache.push(o); }
        });
      };
      // siempre a media resolución: a resolución completa costaba un 20 % del fotograma en ultra sin diferencia visible
      { const ss = ao.setSize.bind(ao); ao.setSize = (w, h) => ss(Math.max(1, w >> 1), Math.max(1, h >> 1)); }
      c.addPass(ao);
    } else this.ao = null;
    // resplandor solo en lo muy brillante (fuego, sol, fogonazos) y de radio corto: no vela la imagen
    if (q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.22, 2.6); c.addPass(this.bloom);
      // tope a lo que entra en el resplandor: un brillo de sol en un charco no puede convertirse en una mancha enorme
      const hp = this.bloom.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace('gl_FragColor = mix( outputColor, texel, alpha );', 'gl_FragColor = min( mix( outputColor, texel, alpha ), vec4( 4.0 ) );'); hp.needsUpdate = true; }
    c.addPass(new OutputPass());
    // el suavizado va antes de la gradación: la nitidez y el grano se aplican sobre la imagen ya suavizada
    if (q.smaa) c.addPass(new SMAAPass());
    this.grade = new ShaderPass(GradeShader); this.grade.uniforms.rays.value = q.rays || 0;
    if (q.rays) c.addPass(new RaysPass(this.grade));
    c.addPass(this.grade);
    if (this.dust) { this.dust.visible = !!q.dust; this.dust.geometry.setDrawRange(0, Math.round(600 * (q.dust || 0))); }
  }
  // la pantalla (y el arma en primera persona) va a resolución de salida; la escena, a resolución interna,
  // que el último pase reescala con filtro bicúbico y nitidez adaptativa
  resize() {
    const w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1;
    const out = this.outPr = Math.min(dpr, this.q.outPr || this.q.pr);
    const sp = this.scenePr = Math.min(dpr, this.q.pr) * this.resScale;
    this.renderer.setPixelRatio(out);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.vmCam.aspect = w / h; this.vmCam.updateProjectionMatrix();
    if (this.composer) { this.composer.setPixelRatio(sp); this.composer.setSize(w, h); }
    if (this.grade) {
      const iw = Math.max(1, Math.floor(w * sp)), ih = Math.max(1, Math.floor(h * sp));
      this.grade.uniforms.texel.value.set(1 / iw, 1 / ih);
      // cuanto más se amplía la imagen interna, más nitidez se recupera
      const up = out / sp;
      this.grade.uniforms.sharp.value = Math.min(1, 0.3 + Math.max(0, up - 1) * 0.6);
      this.grade.uniforms.grain.value = this.film ? 0.022 : 0;
      this.grade.uniforms.ca.value = 0.0006;
    }
  }
  setFilm(on) { this.film = !!on; this.resize(); }
  // la sombra del sol sigue al jugador (alineada a texel para que no tiemble)
  followSun(p) {
    const sun = this.sun; if (!sun) return;
    const sh = sun.shadow; sh.focus.set(p.x, p.y || 0, p.z);
    this.camera.getWorldDirection(_sp); _sp.y = 0; if (_sp.lengthSq() > 1e-4) sh.fwd.copy(_sp.normalize());
  }
  // resolución dinámica: baja la resolución interna si no se llega a ~50 fps y la recupera con margen
  adapt(dt) {
    if (!this.dynRes) { if (this.resScale !== 1 || this.detailCut) { this.resScale = 1; this.detailCut = 0; this.resize(); } return; }
    this.ftAvg += (dt * 1000 - this.ftAvg) * 0.05; this.adaptT += dt;
    if (this.adaptT < 1.5) return;
    // prioridad: «nitidez» apenas baja la resolución y recorta antes otros detalles; «fluidez» la baja más
    const pri = this.priority || 'equilibrio';
    const min = pri === 'nitidez' ? Math.max(0.85, this.q.minScale || 0.6) : pri === 'fluidez' ? Math.max(0.5, (this.q.minScale || 0.6) - 0.15) : (this.q.minScale || 0.6);
    let s = this.resScale, d = this.detailCut || 0;
    // primero se recortan detalles poco visibles (sombras menos frecuentes, hierba más cerca); la resolución es lo último
    const tgt = this.frameTarget || 16.7; // con límite de 30 fps el objetivo es 33 ms, no 16,7
    if (this.ftAvg > tgt * 1.26) { if (d < 1) d = 1; else if (pri === 'nitidez' && d < 2) d = 2; else if (s > min) s = Math.max(min, s - 0.08); else if (d < 2) d = 2; else return; }
    else if (this.ftAvg < tgt * 1.055 && this.adaptT > 4) { if (pri === 'nitidez' && s < 1) s = Math.min(1, s + 0.05); else if (d >= 2) d = 1; else if (s < 1) s = Math.min(1, s + 0.05); else if (d > 0) d = 0; else return; }
    else return;
    this.adaptT = 0; this.detailCut = d;
    if (Math.abs(s - this.resScale) > 0.01) { this.resScale = s; this.resize(); }
  }
  get grassDist() { return [105, 75, 50][this.detailCut || 0]; }
  render(dt, fx) {
    this.frame++;
    // la sombra del sol se redibuja cada N fotogramas y una sola vez por fotograma (el pase de oclusión no la repite)
    if (this.sun) {
      const sh = this.sun.shadow; sh.autoUpdate = false;
      // la cercana cada N fotogramas; la lejana cada 2N, pero en un fotograma distinto de la cercana (si N > 1):
      // así ningún fotograma carga con las dos y el ritmo es regular (sin tirones alternos)
      const per = (this.q.shadowEvery || 1) + (this.detailCut || 0), f = this.frame;
      const jump = !sh.map || sh.focus.distanceToSquared(sh._farAt || _farAt0) > 100;
      let near = f % per === 0, far = per > 1 ? f % (2 * per) === 1 : f % 2 === 0;
      if (jump) near = far = true;
      if (near || far) {
        sh.needsUpdate = true;
        sh.nearOnly = sh._skipFar = near && !far; sh.farOnly = far && !near;
        if (far) (sh._farAt = sh._farAt || new THREE.Vector3()).copy(sh.focus);
      }
    }
    const g = this.grade;
    if (g && this.sunDir) {
      // posición del sol en pantalla para el resplandor
      const cam = this.camera, p = _sp.copy(this.sunDir).multiplyScalar(500).add(cam.position).project(cam);
      const on = p.z < 1 ? Math.max(0, 1 - Math.max(Math.abs(p.x), Math.abs(p.y)) * 0.8) : 0;
      g.uniforms.sunUV.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5); g.uniforms.aspect.value = cam.aspect;
      const tgt = on * (fx.sunVis === false ? 0 : 1); g.uniforms.sunAmt.value += (tgt - g.uniforms.sunAmt.value) * Math.min(1, dt * 8); g.uniforms.rayAmt.value += (on - g.uniforms.rayAmt.value) * Math.min(1, dt * 8);
    }
    if (g) { g.uniforms.time.value = (g.uniforms.time.value + dt * 7.3) % 100; g.uniforms.hurt.value = fx.hurt || 0; g.uniforms.flash.value = fx.flash || 0; }
    if (this.dust && this.dust.visible) { const u = this.dust.material.uniforms; u.uT.value += dt; u.uPx.value = this.scenePr || 1; }
    if (this.sky && this.sky.material.uniforms.time) this.sky.material.uniforms.time.value += dt;
    this.composer.render(dt);
    if (fx.viewmodel) {
      const r = this.renderer; r.autoClear = false; r.clearDepth();
      // el arma se dibuja directamente con su propio mapeo de tonos
      r.render(this.vmScene, this.vmCam); r.autoClear = true;
    }
  }
}
const _sp = new THREE.Vector3(), _farAt0 = new THREE.Vector3(1e9, 0, 0);
const _noFrustum = new THREE.Frustum(); for (const pl of _noFrustum.planes) pl.set(new THREE.Vector3(0, 0, 1), -1e9); // nada lo cruza
