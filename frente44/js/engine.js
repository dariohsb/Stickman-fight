// Motor gráfico: renderizador, cielo, sol con sombras, iluminación por imagen y posprocesado
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { Sky } from 'three/addons/objects/Sky.js';

// calidad: sombras, oclusión ambiental, hierba, resolución
export const QUALITY = {
  baja: { name: 'Baja', pr: 0.75, shadow: 1024, shadowSoft: false, ao: false, bloom: false, smaa: false, grass: 0, trees: 0.5, particles: 0.5, aniso: 2 },
  media: { name: 'Media', pr: 1, shadow: 2048, shadowSoft: true, ao: false, bloom: true, smaa: true, grass: 9000, trees: 0.8, particles: 0.8, aniso: 4 },
  alta: { name: 'Alta', pr: 1, shadow: 4096, shadowSoft: true, ao: true, bloom: true, smaa: true, grass: 22000, trees: 1, particles: 1, aniso: 8 },
  ultra: { name: 'Ultra', pr: 1.5, shadow: 4096, shadowSoft: true, ao: true, bloom: true, smaa: true, grass: 42000, trees: 1, particles: 1, aniso: 16 }
};

// gradación de color final: viñeta, grano de película, leve aberración y tinte cálido
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vig: { value: 0.35 }, grain: { value: 0.045 }, hurt: { value: 0 }, flash: { value: 0 }, sat: { value: 0.88 }, ca: { value: 0.0012 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, vig, grain, hurt, flash, sat, ca; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5; float r = length(d);
      vec2 o = d * ca * (1.0 + hurt * 6.0);
      vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
      float l = dot(c, vec3(0.299,0.587,0.114));
      c = mix(vec3(l), c, sat - hurt * 0.5);
      c *= vec3(1.03, 1.0, 0.94);
      c *= 1.0 - vig * smoothstep(0.32, 0.85, r);
      c = mix(c, vec3(0.45, 0.02, 0.02) * (0.4 + l), hurt * smoothstep(0.2, 0.75, r) * 0.85);
      c += (h(vUv * 1000.0 + time) - 0.5) * grain;
      c += flash;
      gl_FragColor = vec4(c, 1.0);
    }`
};

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.9;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 900);
    this.scene.add(this.camera);
    // arma en primera persona: escena aparte encima de todo (no atraviesa paredes)
    this.vmScene = new THREE.Scene();
    this.vmCam = new THREE.PerspectiveCamera(52, 1, 0.01, 10);
    this.vmScene.add(this.vmCam);
    this.q = QUALITY.alta;
    this.clock = new THREE.Clock();
    this.fovBase = 72;
  }
  // cielo físico al atardecer, luz solar y entorno para reflejos
  setupSky(opts = {}) {
    const s = this.scene;
    const sky = this.sky = new Sky(); sky.scale.setScalar(4000);
    const u = sky.material.uniforms;
    u.turbidity.value = opts.turbidity ?? 4.5; u.rayleigh.value = opts.rayleigh ?? 2.0; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.86;
    const elev = THREE.MathUtils.degToRad(opts.elev ?? 13), az = THREE.MathUtils.degToRad(opts.az ?? 235);
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - elev, az);
    u.sunPosition.value.copy(this.sunDir);
    s.add(sky);
    // entorno (IBL) generado a partir del propio cielo
    const pm = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.scale.setScalar(1000); sky2.material.uniforms.sunPosition.value.copy(this.sunDir);
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) sky2.material.uniforms[k].value = u[k].value;
    envScene.add(sky2);
    // suelo oscuro en el entorno para que los reflejos de abajo no sean cielo
    const gr = new THREE.Mesh(new THREE.CircleGeometry(900, 16), new THREE.MeshBasicMaterial({ color: 0x3a3428 })); gr.rotation.x = -Math.PI / 2; gr.position.y = -5; envScene.add(gr);
    this.envRT = pm.fromScene(envScene, 0.02);
    s.environment = this.envRT.texture; s.environmentIntensity = 0.4;
    pm.dispose();
    const sun = this.sun = new THREE.DirectionalLight(0xffd6aa, 2.3);
    sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035;
    const sc = sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 400;
    s.add(sun, sun.target);
    this.hemi = new THREE.HemisphereLight(0xa9b8cc, 0x3e3426, 0.38); s.add(this.hemi);
    s.fog = new THREE.FogExp2(0xa3a69c, 0.0052);
    this.fogBase = 0.0052;
  }
  setQuality(key) {
    const q = this.q = QUALITY[key] || QUALITY.alta; this.qKey = key;
    const r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, q.pr));
    r.shadowMap.type = q.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (this.sun) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    this.buildComposer(); this.resize();
  }
  buildComposer() {
    if (this.composer) this.composer.dispose();
    const q = this.q, r = this.renderer;
    const c = this.composer = new EffectComposer(r);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (q.ao) {
      const ao = this.ao = new GTAOPass(this.scene, this.camera, 1, 1);
      ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      ao.blendIntensity = 0.95;
      c.addPass(ao);
    } else this.ao = null;
    if (q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.35, 2.4); c.addPass(this.bloom); }
    c.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader); c.addPass(this.grade);
    if (q.smaa) c.addPass(new SMAAPass());
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.vmCam.aspect = w / h; this.vmCam.updateProjectionMatrix();
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
  }
  // la sombra del sol sigue al jugador (alineada a texel para que no tiemble)
  followSun(p) {
    const sun = this.sun; if (!sun) return;
    const ts = 140 / this.q.shadow;
    const x = Math.round(p.x / ts) * ts, z = Math.round(p.z / ts) * ts;
    sun.target.position.set(x, 0, z);
    sun.position.set(x + this.sunDir.x * 200, this.sunDir.y * 200, z + this.sunDir.z * 200);
  }
  render(dt, fx) {
    const g = this.grade;
    if (g) { g.uniforms.time.value = (g.uniforms.time.value + dt * 7.3) % 100; g.uniforms.hurt.value = fx.hurt || 0; g.uniforms.flash.value = fx.flash || 0; }
    this.composer.render(dt);
    if (fx.viewmodel) {
      const r = this.renderer; r.autoClear = false; r.clearDepth();
      // el arma se dibuja directamente con su propio mapeo de tonos
      r.render(this.vmScene, this.vmCam); r.autoClear = true;
    }
  }
}
