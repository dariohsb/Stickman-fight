// Motor gráfico: renderizador, cielo, sol con sombras, iluminación por imagen y posprocesado
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Pipeline } from './pipeline.js';
import { bakeSky } from './sky.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';

// luces puntuales (fogonazos, explosiones, fuegos): three.js calcula la iluminación completa de todas en cada
// píxel aunque estén apagadas o lejos; aquí se salta la que no llega al píxel (imagen idéntica, mucho menos cálculo)
{ const k = 'lights_fragment_begin', c = THREE.ShaderChunk[k], i = c.indexOf('getPointLightInfo('), j = c.indexOf('RE_Direct(', i);
  if (i > 0 && j > 0) THREE.ShaderChunk[k] = c.slice(0, j) + 'if ( directLight.visible ) ' + c.slice(j);
  // y ni siquiera se calcula la atenuación (dos potencias por luz) si el píxel queda fuera de su alcance
  const P = 'lights_pars_begin', A = 'vec3 lVector = pointLight.position - geometryPosition;';
  THREE.ShaderChunk[P] = THREE.ShaderChunk[P].replace(A, A + ' if ( dot( lVector, lVector ) > pointLight.distance * pointLight.distance ) { light.visible = false; light.color = vec3( 0.0 ); light.direction = vec3( 0.0, 1.0, 0.0 ); return; }'); }

// superficies que dan la espalda al sol o están en sombra: no hace falta ni leer el mapa de sombras ni calcular el brillo
// (el resultado iba a ser cero igualmente; imagen idéntica). Media calle está siempre en ese caso.
{ const P = 'lights_physical_pars_fragment', A = 'vec3 irradiance = dotNL * directLight.color;', B = 'const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {\n\tvec3 singleScattering';
  THREE.ShaderChunk[P] = THREE.ShaderChunk[P].replace(A, A + ' if ( max( irradiance.r, irradiance.g ) <= 0.0 ) return;').replace(B, B.replace('{', '{ if ( irradiance.r + irradiance.g + irradiance.b <= 0.0 ) return;'));
  // casi todo el escenario es mate y no metálico: se ahorra el reparto de energía metálico y, si la superficie es muy
  // rugosa, la lectura del reflejo (con rugosidad 1 es, por definición, la misma luz difusa que ya se ha leído)
  const M = 'computeMultiscattering( material.dfg, material.diffuseColor, material.specularF90, singleScatteringMetallic, multiScatteringMetallic );', E = 'vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );';
  THREE.ShaderChunk[P] = THREE.ShaderChunk[P].replace(M, 'if ( material.metalness > 0.0 ) ' + M);
  THREE.ShaderChunk.lights_fragment_maps = THREE.ShaderChunk.lights_fragment_maps.replace(E, '#if defined( STANDARD )\n\t\tvec3 iblRadiance = material.roughness > 0.9 ? iblIrradiance * RECIPROCAL_PI : getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );\n\t#else\n\t\t' + E + '\n\t#endif');
  const k = 'lights_fragment_begin'; THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace('( directLight.visible && receiveShadow ) ? getSunShadow', '( directLight.visible && receiveShadow && SUN_FACING ) ? getSunShadow')
    .replace(/^/, '#ifndef SUN_FACING\n#define SUN_FACING ( dot( geometryNormal, directLight.direction ) > 0.0 )\n#endif\n'); }

// calidad: sombras, oclusión ambiental, hierba, resolución
export const QUALITY = {
  baja: { name: 'Baja', shadowEvery: 3, pr: 1, outPr: 1.5, tex: 1024, cascades: [18, 80], minScale: 0.6, shadow: 1024, msaa: 0, ao: false, bloom: false, smaa: true, grass: 0, trees: 0.5, particles: 0.5, aniso: 4, groundAniso: 2 },
  media: { name: 'Media', rays: 0.8, dust: 0.6, shadowEvery: 2, pr: 1.5, outPr: 2, tex: 1024, cascades: [22, 100], minScale: 0.6, shadow: 1536, msaa: 4, ao: false, bloom: false, smaa: false, grass: 40000, trees: 0.8, particles: 0.8, aniso: 4, groundAniso: 4 },
  alta: { name: 'Alta', rays: 1, dust: 1, shadowEvery: 2, pr: 1.75, outPr: 2, tex: 1024, cascades: [24, 120], minScale: 0.7, shadow: 2048, msaa: 4, ao: true, bloom: true, smaa: false, grass: 90000, trees: 1, particles: 1, aniso: 8, groundAniso: 4 },
  ultra: { name: 'Ultra', rays: 1, dust: 1, shadowEvery: 1, pr: 2, outPr: 2, tex: 2048, cascades: [26, 150], minScale: 0.75, shadow: 3072, msaa: 4, ao: true, bloom: true, smaa: false, grass: 150000, trees: 1, particles: 1, aniso: 16, groundAniso: 8 }
};

// sombras del sol en dos cascadas: una muy nítida alrededor del jugador y otra amplia para lo lejano.
// Cada caja se ajusta en el espacio de la luz al volumen real que recibe sombra (con el sol bajo, una caja
// cuadrada malgastaría casi toda la resolución a lo largo de la dirección del sol) y se alinea al texel
// para que las sombras no tiemblen al moverse.
const _lom = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _v = new THREE.Vector3(), _ld = new THREE.Vector3(), _c = new THREE.Vector3();
//
// Lo estático (pueblo, árboles, sacos: casi todos los triángulos) se dibuja una vez y se guarda; en cada actualización
// se copia ese resultado y encima solo se dibujan los soldados y demás objetos móviles. La parte estática se rehace
// cuando el jugador se aleja unos metros del centro con el que se dibujó.
const STATIC = 1, DYNAMIC = 2;
{ const base = THREE.Mesh.prototype.intersectsFrustum || THREE.Object3D.prototype.intersectsFrustum;
  THREE.Mesh.prototype.intersectsFrustum = function (f) { return f.phase && (f.phase === STATIC) !== !!this.staticShadow ? false : base.call(this, f); }; }
class FitSunShadow extends SunLightShadow {
  constructor(renderer) {
    super(); this.r = renderer; this.ranges = [24, 140]; this.tops = [14, 30]; this.slack = [3, 8]; this.focus = new THREE.Vector3(); this.fwd = new THREE.Vector3(1, 0, 0);
    this.centers = [new THREE.Vector3(), new THREE.Vector3()]; this.valid = [false, false]; this.plan = null; this.cache = null;
  }
  want(i, out) { const k = this.ranges[i] * 0.35; return out.set(this.focus.x + this.fwd.x * k, this.focus.y, this.focus.z + this.fwd.z * k); } // el centro se adelanta hacia donde se mira
  // prepara la actualización de las cascadas pedidas en este fotograma
  begin(near, far) {
    const plan = this.plan = [];
    if (!this.map) { this.valid[0] = this.valid[1] = false; near = far = true; }
    let c0 = 9, c1 = -1;
    for (let i = 0; i < 2; i++) {
      if (!(i ? far : near)) continue;
      const w = this.want(i, _c), c = this.centers[i], s = this.slack[i];
      if (!this.valid[i] || Math.abs(w.x - c.x) > s || Math.abs(w.z - c.z) > s || Math.abs(w.y - c.y) > 2) { c.copy(w); this.valid[i] = true; plan.push({ i, phase: STATIC }, { i, phase: DYNAMIC, save: true }); c0 = Math.min(c0, i); c1 = i; }
      else plan.push({ i, phase: DYNAMIC, save: false });
    }
    // solo se borra la mitad del atlas que se va a rehacer (con recorte de tamaño cero, ninguna)
    if (this.map) { const m = this.mapSize; this.map.scissorTest = true; if (c1 < 0) this.map.scissor.set(0, 0, 0, 0); else this.map.scissor.set(c0 * m.x, 0, (c1 - c0 + 1) * m.x, m.y); }
    this.needsUpdate = true;
  }
  getViewportCount() { return this.plan ? this.plan.length : 2; }
  getCamera(f = 0) { return this._cameras[this.plan ? this.plan[f].i : f]; }
  getViewport(f = 0) { return this._viewports[this.plan ? this.plan[f].i : f]; }
  // three.js lo pide justo antes de dibujar cada parte, con el mapa ya enlazado: aquí se guarda o se recupera lo estático
  getFrustum(f = 0) {
    if (!this.plan) return this._frustums[f];
    const p = this.plan[f], fr = this._frustums[p.i]; fr.phase = p.phase;
    this.r.state.setScissorTest(false);
    if (p.phase === DYNAMIC) this.copy(p.i, p.save);
    if (f === this.plan.length - 1) this.plan = null;
    return fr;
  }
  copy(i, save) {
    const gl = this.r.getContext(), st = this.r.state, W = this.map.width, H = this.map.height, fb = this.r.properties.get(this.map).__webglFramebuffer;
    let c = this.cache;
    if (!c || c.W !== W || c.H !== H) {
      this.freeCache(); c = this.cache = { W, H, fb: gl.createFramebuffer(), rb: gl.createRenderbuffer() };
      gl.bindRenderbuffer(gl.RENDERBUFFER, c.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H); gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      st.bindFramebuffer(gl.FRAMEBUFFER, c.fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, c.rb);
    }
    st.bindFramebuffer(gl.READ_FRAMEBUFFER, save ? fb : c.fb); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, save ? c.fb : fb);
    const w = this.mapSize.x, x = i * w; gl.blitFramebuffer(x, 0, x + w, H, x, 0, x + w, H, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    st.bindFramebuffer(gl.READ_FRAMEBUFFER, null); st.bindFramebuffer(gl.FRAMEBUFFER, fb);
  }
  freeCache() { const c = this.cache; if (!c) return; const gl = this.r.getContext(); gl.deleteFramebuffer(c.fb); gl.deleteRenderbuffer(c.rb); this.cache = null; }
  updateMatrices(light) {
    const inset = Math.min(0.25, (Math.ceil(this.radius) + 1) / this.mapSize.x);
    for (let i = 0; i < 2; i++) this._viewports[i].set(i + inset, inset, 1 - 2 * inset, 1 - 2 * inset);
    const res = this.mapSize.x * (1 - 2 * inset);
    _ld.setFromMatrixPosition(light.matrixWorld).negate().normalize();
    _lom.lookAt(_c.set(0, 0, 0), _ld, _v.set(0, 1, 0)); _inv.copy(_lom).transpose();
    for (const p of this.plan || []) {
      if (p.phase !== STATIC) continue;
      const i = p.i, R = this.ranges[i], top = this.tops[i], C = this.centers[i];
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let k = 0; k < 8; k++) {
        _v.set(((k & 1) ? R : -R), (k & 2) ? top : -4, ((k & 4) ? R : -R)).applyMatrix4(_inv);
        x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y); z0 = Math.min(z0, _v.z); z1 = Math.max(z1, _v.z);
      }
      _c.copy(C).applyMatrix4(_inv);
      const hx = (x1 - x0) * 0.5, hy = (y1 - y0) * 0.5, tx = 2 * hx / res, ty = 2 * hy / res;
      const lx = Math.round((_c.x + (x0 + x1) * 0.5) / tx) * tx, ly = Math.round((_c.y + (y0 + y1) * 0.5) / ty) * ty;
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
  const noise = `float atmH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float atmN(vec2 p) { vec2 i = floor(p), q = fract(p); q = q * q * (3.0 - 2.0 * q);
      return mix(mix(atmH(i), atmH(i + vec2(1, 0)), q.x), mix(atmH(i + vec2(0, 1)), atmH(i + vec2(1, 1)), q.x), q.y); }`;
  // sombra de las nubes: manchas de decenas de metros, así que se calcula por vértice (por píxel eran ocho valores de ruido)
  S.fog_pars_vertex = `#ifdef USE_FOG
    varying float vFogDepth, vCloud; varying vec3 vFogWP;
    ${noise}
    float cloudShade(vec3 wp) { vec2 p = wp.xz * 0.011 + vec2(3.1, 7.7); float n = atmN(p) * 0.65 + atmN(p * 2.3) * 0.35; return mix(0.42, 1.0, smoothstep(0.38, 0.62, n)); }
  #endif`;
  S.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogWP = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz; vCloud = cloudShade(vFogWP);\n#endif';
  S.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWP;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear; uniform float fogFar;
    #endif
    ${noise}
    varying float vCloud;
  #endif`;
  S.fog_fragment = `#ifdef USE_FOG
    #ifdef FOG_EXP2
      vec3 fV = vFogWP - cameraPosition; float fD = length(fV); vec3 fDir = fV / max(fD, 1e-3);
      float fH = max(0.0, (vFogWP.y + cameraPosition.y) * 0.5 + 2.0);
      float fDen = fogDensity * (0.6 + 0.7 * exp(-fH * 0.08));
      float fogFactor = 1.0 - exp(- fDen * fDen * fD * fD);
      float fSun = pow(max(dot(fDir, ${sun}), 0.0), 6.0);
      // bruma azulada a lo lejos y dorada hacia el sol: da profundidad y separa los planos
      vec3 fCol = mix(mix(fogColor, vec3(0.5, 0.62, 0.78), 0.55 * smoothstep(20.0, 260.0, fD)), vec3(1.0, 0.76, 0.5), fSun * 0.65);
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
    // cascada lejana: dos lecturas (cada una ya promedia 2x2) en vez de cinco; a esa distancia la penumbra no se distingue
    float getShadowFar( sampler2DShadow shadowMap, vec2 size, float intensity, float bias, float radius, vec4 c ) {
      c.xyz /= c.w; c.z += bias; if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
      vec2 o = vec2( 0.45, 0.6 ) / size;
      return mix( 1.0, ( texture( shadowMap, vec3( c.xy + o, c.z ) ) + texture( shadowMap, vec3( c.xy - o, c.z ) ) ) * 0.5, intensity );
    }
    #else
    #define getShadowFar getShadow
    #endif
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
      if ( w > 0.0 ) s1 = getShadowFar( shadowMap, sl.shadowMapSize, sl.shadowIntensity, sl.shadowBias * 1.6, sl.shadowRadius * 0.8, sunShadowMatrix[ o + 1 ] * wp );
      return mix( s0, s1, w );
    }
` + S.shadowmap_pars_fragment.slice(b);
  }
  // penumbra: cuatro lecturas en cuadrícula girada (cada una ya promedia 2x2) en vez de cinco repartidas con ruido, senos y
  // cosenos por píxel: más barato y sin grano
  S.shadowmap_pars_fragment = S.shadowmap_pars_fragment.replace(/vec2 radius = shadowRadius \* texelSize;\s*float phi = interleaved[^;]*;\s*shadow = \(\s*texture\( shadowMap[\s\S]*?\) \* 0\.2;/g, `vec2 sr = shadowRadius * 0.62 * texelSize; vec2 sa = vec2( 0.92, 0.38 ) * sr, sb = vec2( - 0.38, 0.92 ) * sr;
      shadow = ( texture( shadowMap, vec3( shadowCoord.xy + sa, shadowCoord.z ) ) + texture( shadowMap, vec3( shadowCoord.xy - sa, shadowCoord.z ) ) + texture( shadowMap, vec3( shadowCoord.xy + sb, shadowCoord.z ) ) + texture( shadowMap, vec3( shadowCoord.xy - sb, shadowCoord.z ) ) ) * 0.25;`);
  const SL = 'getSunLightInfo( sunLight, directLight );';
  if (S.lights_fragment_begin.includes(SL)) S.lights_fragment_begin = S.lights_fragment_begin.replace(SL, SL + '\n #ifdef USE_FOG\n directLight.color *= vCloud;\n #endif');
  const L = 'getDirectionalLightInfo( directionalLight, directLight );';
  if (S.lights_fragment_begin.includes(L)) S.lights_fragment_begin = S.lights_fragment_begin.replace(L, L + '\n #ifdef USE_FOG\n directLight.color *= vCloud;\n #endif');
}

// rayos de sol a un tercio de resolución (en cada eje): lo brillante cerca del sol se difumina en dirección radial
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
          vec2 st = (sunUV - vUv) / 14.0, uv = vUv + st * h(vUv * 731.0 + time); float acc = 0.0, dec = 1.0;
          for (int i = 0; i < 14; i++) {
            uv += st; vec3 s = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb;
            acc += smoothstep(0.9, 1.0, dot(s, vec3(0.3, 0.55, 0.15))) * exp(-length((uv - sunUV) * vec2(aspect, 1.0)) * 4.0) * dec; dec *= 0.938;
          }
          gl_FragColor = vec4(acc / 14.0, 0.0, 0.0, 1.0);
        }`, depthTest: false, depthWrite: false });
    this.fsq = new FullScreenQuad(this.mat); grade.uniforms.tRays.value = this.rt.texture;
  }
  setSize(w, h) { this.rt.setSize(Math.max(1, Math.round(w / 3)), Math.max(1, Math.round(h / 3))); }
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
  uniforms: { tDiffuse: { value: null }, tRays: { value: null }, useRays: { value: 0 }, sunUV: { value: new THREE.Vector2(-9, -9) }, sunAmt: { value: 0 }, aspect: { value: 1.6 }, rays: { value: 1 }, rayAmt: { value: 0 }, texel: { value: new THREE.Vector2(1 / 1024, 1 / 576) }, sharp: { value: 0.3 }, upK: { value: 1 }, time: { value: 0 }, vig: { value: 0.35 }, grain: { value: 0 }, hurt: { value: 0 }, flash: { value: 0 }, sat: { value: 1.3 }, ca: { value: 0.0006 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse, tRays; uniform float useRays, upK; uniform vec2 sunUV; uniform float sunAmt, rayAmt, aspect, rays, sharp; uniform vec2 texel; uniform float time, vig, grain, hurt, flash, sat, ca; varying vec2 vUv;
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
      vec3 c = upK > 0.5 ? upscale(vUv) : texture2D(tDiffuse, vUv).rgb; // a la misma resolución no hay nada que reconstruir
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
      // contraste suave y tonos partidos: sombras hacia el azul, luces hacia el dorado
      c = max(c - 0.018, 0.0) * 1.018; c = mix(c, c * c * (3.0 - 2.0 * c), 0.55);
      { float lt = smoothstep(0.05, 0.75, l); c *= mix(vec3(0.975, 1.0, 1.04), vec3(1.035, 1.0, 0.945), lt); }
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
    r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 1.15;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    // para la sombra basta el cuerpo ligero: los soldados cambian de malla solo mientras se dibuja el mapa de sombras
    { const base = r.shadowMap.render, was = []; this.shadowSwap = new Set();
      r.shadowMap.render = (...a) => { was.length = 0; for (const m of this.shadowSwap) { was.push(m, m.geometry); m.geometry = m.userData.shadowGeo; } try { base.apply(r.shadowMap, a); } finally { for (let i = 0; i < was.length; i += 2) was[i].geometry = was[i + 1]; } }; }
    this.scene = new THREE.Scene(); this.scene.userData.shadowSwap = this.shadowSwap;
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
    const sky = new Sky(); sky.scale.setScalar(4000);
    // el disco solar del cielo llega a valores enormes: sin tope, el resplandor (bloom) lavaba media pantalla al mirar hacia el sol
    sky.material.fragmentShader = sky.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( min( texColor, vec3( 2.4 ) ), 1.0 );'); // por debajo del umbral del resplandor (2.6)
    const u = sky.material.uniforms;
    if (u.cloudCoverage) u.cloudCoverage.value = 0; // las nubes las pone sky.js
    u.turbidity.value = opts.turbidity ?? 4.5; u.rayleigh.value = opts.rayleigh ?? 2.0; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.86;
    const elev = THREE.MathUtils.degToRad(opts.elev ?? 13), az = THREE.MathUtils.degToRad(opts.az ?? 235);
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - elev, az);
    u.sunPosition.value.copy(this.sunDir);
    installAtmosphere(this.sunDir);
    s.add(this.sky = bakeSky(this.renderer, sky, this.sunDir, opts.size || 1024));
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
    s.environment = this.envRT.texture; s.environmentIntensity = 0.66;
    pm.dispose();
    // sol con sombras en cascada (ver FitSunShadow); la luz brilla desde su posición hacia el origen
    const sun = this.sun = new SunLight(0xffcf9c, 3.1);
    sun.shadow = new FitSunShadow(this.renderer);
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
    if (this.resScale > 1) this.resScale = 1; // (la subida extra era para la calidad anterior)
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
    // al cambiar de calidad se liberan también los búferes de cada efecto
    if (this.composer) this.composer.dispose();
    const q = this.q;
    this.grade = new ShaderPass(GradeShader); this.grade.uniforms.rays.value = q.rays || 0;
    this.composer = new Pipeline(this.renderer, this.scene, this.camera, q, this.grade, q.rays ? new RaysPass(this.grade) : null);
    if (this.dust) { this.dust.visible = !!q.dust; this.dust.geometry.setDrawRange(0, Math.round(600 * (q.dust || 0))); }
    this.applyCut();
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
      const up = out / sp; this.grade.uniforms.upK.value = up > 1.01 ? 1 : 0;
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
  // Si va muy justo, salta de golpe al nivel que toca en vez de bajar escalón a escalón durante segundos; y si al subir la
  // calidad vuelve a quedarse corto, espera cada vez más antes de reintentarlo (sin vaivenes ni tirones al redimensionar)
  adapt(dt) {
    if (!this.dynRes) { if (this.resScale !== 1 || this.detailCut) { this.resScale = 1; this.detailCut = 0; this.applyCut(); this.resize(); } return; }
    if (dt < 0.25) { this.ftSum = (this.ftSum || 0) + dt * 1000; this.ftN = (this.ftN || 0) + 1; } // un parón suelto (cambio de pestaña) no cuenta
    this.adaptT += dt; this.sinceUp = (this.sinceUp || 0) + dt;
    if (this.adaptT < 1 || this.ftN < 12) return;
    const pri = this.priority || 'equilibrio', q0 = this.q.minScale || 0.6;
    const min = pri === 'nitidez' ? Math.max(0.85, q0) : pri === 'fluidez' ? Math.max(0.5, q0 - 0.15) : q0, floor = pri === 'nitidez' ? 0.7 : 0.5;
    const ft = this.ftAvg = this.ftSum / this.ftN, tgt = this.frameTarget || 16.7, r = ft / tgt; this.ftSum = this.ftN = 0; // con límite de 30 fps el objetivo es 33 ms
    let s = this.resScale, d = this.detailCut || 0;
    // si sobra potencia, la escena sube por encima de la resolución base hasta la de salida (en móvil, bastante más
    // definida); a la mínima señal de que no llega, vuelve atrás y tarda cada vez más en reintentarlo
    const top = pri === 'fluidez' ? 1 : Math.max(1, (this.outPr || 1) / Math.min(devicePixelRatio || 1, this.q.pr));
    if (s > top + 0.001) { this.adaptT = 0; this.resScale = top; this.resize(); return; } // ha cambiado la prioridad o la pantalla
    if (s > 1 && r > 1.07) { this.supWait = Math.min(400, (this.supWait || 12) * (this.sinceUp < 20 ? 3 : 1.5)); this.sinceDown = this.adaptT = 0; this.resScale = r > 1.5 ? 1 : Math.max(1, s - 0.17); this.resize(); return; }
    // primero se recortan detalles poco visibles (sombras menos frecuentes, hierba más cerca); luego la resolución
    if (r > 1.26) {
      if (this.sinceUp < 8) this.upWait = Math.min(60, (this.upWait || 4) * 2);
      if (r > 1.7) { d = Math.max(d + 1, 2); s = Math.max(min, s * Math.max(0.7, 1.1 / Math.sqrt(r))); if (this.resScale <= min + 0.01) d = 3; if (this.detailCut >= 3) s = Math.max(floor, Math.min(s, this.resScale - 0.1)); }
      else if (d < 1) d = 1; else if (pri === 'nitidez' && d < 2) d = 2; else if (s > min + 0.001) s = Math.max(min, s - 0.08); else if (d < 3) d++; else if (s > floor) s = Math.max(floor, s - 0.08); else { this.adaptT = 0; return; }
      d = Math.min(3, d);
    } else if (r < 1.055 && this.adaptT > 1 && this.sinceUp > (this.upWait || 4) && this.sinceDown > (this.upWait || 4)) {
      if (s < min - 0.001) s = Math.min(min, s + 0.05); else if (d >= 3) d = 2; else if (pri === 'nitidez' && s < 1) s = Math.min(1, s + 0.05); else if (d >= 2) d = 1; else if (s < 1) s = Math.min(1, s + 0.05); else if (d > 0) d = 0; else if (s < top - 0.01 && Math.min(this.sinceUp, this.sinceDown) > (this.supWait || 12)) s = Math.min(top, s + 0.17); else { this.sinceDown += this.adaptT; this.adaptT = 0; return; }
      this.sinceUp = 0;
    } else { this.sinceDown = (this.sinceDown || 0) + this.adaptT; this.adaptT = 0; return; }
    if (r > 1.26) this.sinceDown = 0; else this.sinceDown += this.adaptT;
    this.adaptT = 0; this.detailCut = d; this.applyCut();
    if (Math.abs(s - this.resScale) > 0.01) { this.resScale = s; this.resize(); }
  }
  // nivel 3: ahorro máximo (sin oclusión, rayos ni polvo, y la mitad de muestras de suavizado)
  applyCut() {
    const lite = (this.detailCut || 0) >= 3; if (this.composer) this.composer.setLite(lite);
    if (this.grade) this.grade.uniforms.rays.value = lite ? 0 : this.q.rays || 0; if (this.dust) this.dust.visible = !!this.q.dust && !lite;
  }
  get grassDist() { return [105, 75, 50, 40][this.detailCut || 0]; }
  render(dt, fx) {
    this.frame++;
    // la sombra del sol se redibuja cada N fotogramas y una sola vez por fotograma (el pase de oclusión no la repite)
    if (this.sun) {
      const sh = this.sun.shadow; sh.autoUpdate = false;
      // la cercana cada N fotogramas; la lejana cada 2N, pero en un fotograma distinto de la cercana (si N > 1):
      // así ningún fotograma carga con las dos y el ritmo es regular (sin tirones alternos)
      const per = (this.q.shadowEvery || 1) + (this.detailCut || 0), f = this.frame;
      const jump = !sh.map || sh.want(1, _sp).distanceToSquared(sh.centers[1]) > 900; // reaparición: se rehace todo ya
      let near = f % per === 0, far = per > 1 ? f % (2 * per) === 1 : f % 2 === 0;
      if (jump) near = far = true;
      if (near || far) sh.begin(near, far); else sh.needsUpdate = false;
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
    this.composer.render(dt, fx.viewmodel && this.vmMask ? { mask: this.vmMask, scene: this.vmScene, cam: this.vmCam } : null);
    if (fx.viewmodel) {
      const r = this.renderer; r.autoClear = false; r.clearDepth();
      // el arma se dibuja directamente con su propio mapeo de tonos
      r.render(this.vmScene, this.vmCam); r.autoClear = true;
    }
  }
}
const _sp = new THREE.Vector3();
