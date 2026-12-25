// Cielo horneado: la atmósfera y unas nubes de varias capas se dibujan una sola vez en un mapa cúbico al cargar.
// Durante la partida el cielo cuesta una lectura de textura por píxel.
import * as THREE from 'three';

const cloudMat = (sun) => new THREE.ShaderMaterial({
  side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, uniforms: { S: { value: sun.clone() } },
  vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }',
  fragmentShader: `varying vec3 vD; uniform vec3 S;
    float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p, int o) { float s = 0.0, a = 0.5; for (int i = 0; i < 8; i++) { if (i >= o) break; s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; } return s; }
    // cúmulos: masas grandes recortadas por ruido fino
    float cum(vec2 p, int o) { vec2 w = vec2(fbm(p * 0.9 + 4.0, 3), fbm(p * 0.9 + 9.0, 3)); float big = fbm(p * 0.55 + w * 0.7 + 2.3, 4); return smoothstep(0.535, 0.74, big * 0.62 + fbm(p * 2.1 + w, o) * 0.45); }
    void main() {
      vec3 d = normalize(vD); if (d.y < 0.0) discard;
      float mu = max(dot(d, S), 0.0), hz = smoothstep(0.02, 0.2, d.y);
      vec3 sunC = mix(vec3(1.0, 0.82, 0.62), vec3(1.0, 0.72, 0.46), 1.0 - d.y);
      // cirros altos: hebras estiradas
      vec2 q = d.xz / (d.y + 0.22); vec2 r = mat2(0.86, 0.5, -0.5, 0.86) * q;
      float ci = smoothstep(0.42, 0.95, fbm(vec2(r.x * 0.9, r.y * 4.2) + fbm(r * 1.3, 4) * 1.4, 7) * 1.25) * smoothstep(0.4, 0.7, fbm(r * 0.7 + 20.0, 3)) * 0.45;
      // cúmulos con luz propia: se mira cuánta nube hay hacia el sol
      vec2 p = d.xz / (d.y + 0.16) * 0.8 + vec2(1.7, 0.4); float c = cum(p, 7), occ = 0.0;
      vec2 L = normalize(S.xz) * 0.07; for (int i = 1; i <= 6; i++) occ += cum(p + L * float(i), 4);
      float lit = exp(-occ * 0.42), pow1 = 1.0 - exp(-c * 3.0);
      vec3 shade = mix(vec3(0.36, 0.41, 0.5), vec3(0.62, 0.56, 0.52), 1.0 - hz);
      vec3 col = shade * 0.6 + sunC * (lit * 0.72 + pow(mu, 8.0) * (1.0 - c) * 1.4);
      float a = c * mix(0.35, 0.95, hz) * smoothstep(0.0, 0.07, d.y);
      vec3 cc = sunC * (0.6 + pow(mu, 6.0) * 0.8); float ca = ci * hz;
      float A = a + ca * (1.0 - a); vec3 C = (col * a * pow1 / max(pow1, 0.01) + cc * ca * (1.0 - a)) / max(A, 1e-3);
      gl_FragColor = vec4(min(C, vec3(2.2)), A);
    }`
});

export function bakeSky(renderer, sky, sunDir, size) {
  const r11 = renderer.extensions.has('EXT_color_buffer_float');
  const rt = new THREE.WebGLCubeRenderTarget(size, r11 ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type } : { type: THREE.HalfFloatType });
  const sc = new THREE.Scene(), box = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100), cloudMat(sunDir)); box.renderOrder = 1; box.frustumCulled = false; sky.renderOrder = 0;
  sc.add(sky, box); const cc = new THREE.CubeCamera(1, 9000, rt); sc.add(cc);
  const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; cc.update(renderer, sc); renderer.toneMapping = tm;
  sky.material.dispose(); sky.geometry.dispose(); box.material.dispose(); box.geometry.dispose();
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: rt.texture } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: 'varying vec3 vD; uniform samplerCube t; void main(){ gl_FragColor = vec4(textureCube(t, vD).rgb, 1.0); }'
  }));
  m.frustumCulled = false; m.renderOrder = 2; // el último de los opacos: solo se calcula donde no hay nada delante
  m.userData.noAO = true; return m;
}
