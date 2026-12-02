import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import * as S from './shaders';
import { FIELD_H, FIELD_W, type LevelDef } from '../levels';
import { BALL_R, BRICK_T, BUCKET_Y, CANNON, PEG_R, type Game, type Peg } from '../game/Game';
import type { Settings } from '../storage';

export const PEG_COLORS: Record<string, THREE.Color> = {
  blue: new THREE.Color('#2f7dff'),
  orange: new THREE.Color('#ff6a12'),
  green: new THREE.Color('#2bd94f'),
  purple: new THREE.Color('#b247ff'),
};
const KIND_NUM: Record<string, number> = { blue: 0, orange: 1, green: 2, purple: 3 };

const MAX_PARTICLES = 6000;

interface Particle {
  x: number; y: number; vx: number; vy: number; life: number; max: number; size: number;
  r: number; g: number; b: number; grav: number; drag: number; shape: number; grow: number;
}

export class Renderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.OrthographicCamera;
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  post: ShaderPass;
  private bgMat: THREE.ShaderMaterial;
  private bgMesh: THREE.Mesh;
  private frameMat: THREE.ShaderMaterial;
  private roundMesh!: THREE.InstancedMesh;
  private brickMesh!: THREE.InstancedMesh;
  private roundPegs: Peg[] = [];
  private brickPegs: Peg[] = [];
  private ballMeshes: THREE.Mesh[] = [];
  private ballMat: THREE.ShaderMaterial;
  private fireMat: THREE.ShaderMaterial;
  private bucketMat: THREE.ShaderMaterial;
  private bucket: THREE.Mesh;
  private barrel: THREE.Group;
  private cannonBase!: THREE.Mesh;
  private frame!: THREE.Mesh;
  private cannonBaseMat: THREE.ShaderMaterial;
  private barrelMat: THREE.ShaderMaterial;
  private lilyMat: THREE.ShaderMaterial;
  private lily: THREE.Mesh;
  private binsMat: THREE.ShaderMaterial;
  private bins: THREE.Mesh;
  private guide: THREE.Points;
  private guideGeo: THREE.BufferGeometry;
  private guideMat: THREE.ShaderMaterial;
  private particles: Particle[] = [];
  private pGeo: THREE.BufferGeometry;
  private pMat: THREE.ShaderMaterial;
  private pPos: Float32Array;
  private pCol: Float32Array;
  private pSize: Float32Array;
  private pShape: Float32Array;
  private time = 0;
  private shake = 0;
  private kick = 0;
  private bucketGlow = 0;
  private zoom = 1;
  private zoomTarget = 1;
  private focus = new THREE.Vector2(FIELD_W / 2, FIELD_H / 2);
  private focusTarget = new THREE.Vector2(FIELD_W / 2, FIELD_H / 2);
  private shock = new THREE.Vector4(0, 0, 0, 0);
  private viewW = 30;
  private viewH = 18;
  private baseCenter = new THREE.Vector2(FIELD_W / 2, FIELD_H / 2);
  private game: Game | null = null;
  private fever = 0;
  private feverTarget = 0;
  private lilyAlpha = 0;
  private lastVineCount = 0;
  fieldRect = { x: 0, y: 0, w: 0, h: 0, scale: 1 };
  portrait = false;
  private settings: Settings;
  private accent = new THREE.Color(1, 1, 1);

  constructor(private canvas: HTMLCanvasElement, settings: Settings) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 1);
    this.camera = new THREE.OrthographicCamera(-10, 10, 10, -10, -10, 10);
    this.camera.position.z = 5;

    // background
    this.bgMat = new THREE.ShaderMaterial({
      vertexShader: S.bgVert, fragmentShader: S.bgFrag, depthWrite: false,
      uniforms: {
        uTime: { value: 0 }, uSky1: { value: new THREE.Color() }, uSky2: { value: new THREE.Color() },
        uHill: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uMoon: { value: 0 },
        uVariant: { value: 0 }, uFever: { value: 0 }, uView: { value: new THREE.Vector2() }, uBounds: { value: new THREE.Vector4() },
      },
    });
    this.bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.bgMat);
    this.bgMesh.renderOrder = -10;
    this.scene.add(this.bgMesh);

    // play-field frame
    const fw = FIELD_W + 0.9, fh = FIELD_H + 1.6;
    this.frameMat = new THREE.ShaderMaterial({
      vertexShader: S.simpleVert, fragmentShader: S.frameFrag, transparent: true, depthWrite: false,
      uniforms: { uSize: { value: new THREE.Vector2(fw, fh) }, uTime: { value: 0 }, uAccent: { value: new THREE.Color() }, uFever: { value: 0 } },
    });
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), this.frameMat);
    frame.position.set(FIELD_W / 2, FIELD_H / 2 - 0.1, 0);
    frame.renderOrder = -5;
    this.frame = frame;
    this.scene.add(frame);

    // cannon
    this.cannonBaseMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.cannonBaseFrag, transparent: true, uniforms: { uTime: { value: 0 }, uAccent: { value: new THREE.Color() }, uKick: { value: 0 } } });
    this.barrelMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.cannonBarrelFrag, transparent: true, uniforms: { uTime: { value: 0 }, uAccent: { value: new THREE.Color() }, uKick: { value: 0 } } });
    this.barrel = new THREE.Group();
    const barrelGeo = new THREE.PlaneGeometry(0.78, 1.6);
    barrelGeo.translate(0, -0.8, 0);
    const barrelMesh = new THREE.Mesh(barrelGeo, this.barrelMat);
    barrelMesh.renderOrder = 5;
    this.barrel.add(barrelMesh);
    this.barrel.position.set(CANNON.x, CANNON.y, 0);
    this.scene.add(this.barrel);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), this.cannonBaseMat);
    this.cannonBase = base;
    base.position.set(CANNON.x, CANNON.y, 0.1);
    base.renderOrder = 6;
    this.scene.add(base);

    // bucket
    this.bucketMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.bucketFrag, transparent: true, uniforms: { uTime: { value: 0 }, uGlow: { value: 0 }, uAccent: { value: new THREE.Color() } } });
    this.bucket = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.2), this.bucketMat);
    this.bucket.renderOrder = 4;
    this.scene.add(this.bucket);

    // lily pad
    this.lilyMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.lilyFrag, transparent: true, uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } } });
    this.lily = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_W, 0.8), this.lilyMat);
    this.lily.position.set(FIELD_W / 2, 0.05, 0);
    this.lily.visible = false;
    this.scene.add(this.lily);

    // fever bins
    this.binsMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.binsFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uHit: { value: -1 }, uAlpha: { value: 0 } } });
    this.bins = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_W, 1.4), this.binsMat);
    this.bins.position.set(FIELD_W / 2, 0.2, 0);
    this.bins.visible = false;
    this.scene.add(this.bins);

    // balls
    const sharedUniforms = () => ({ uTime: { value: 0 }, uFire: { value: 0 }, uSky1: { value: new THREE.Color() }, uSky2: { value: new THREE.Color() } });
    this.ballMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.ballFrag, transparent: true, uniforms: sharedUniforms() });
    this.fireMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.ballFrag, transparent: true, uniforms: sharedUniforms() });
    this.fireMat.uniforms.uFire.value = 1;

    // guide
    this.guideGeo = new THREE.BufferGeometry();
    this.guideGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(600 * 3), 3));
    this.guideGeo.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(600), 1));
    this.guideMat = new THREE.ShaderMaterial({ vertexShader: S.guideVert, fragmentShader: S.guideFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 1 }, uColor: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 } } });
    this.guide = new THREE.Points(this.guideGeo, this.guideMat);
    this.guide.renderOrder = 3;
    this.guide.frustumCulled = false;
    this.scene.add(this.guide);

    // particles
    this.pGeo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(MAX_PARTICLES * 3);
    this.pCol = new Float32Array(MAX_PARTICLES * 4);
    this.pSize = new Float32Array(MAX_PARTICLES);
    this.pShape = new Float32Array(MAX_PARTICLES);
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.pGeo.setAttribute('aColor', new THREE.BufferAttribute(this.pCol, 4).setUsage(THREE.DynamicDrawUsage));
    this.pGeo.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.pGeo.setAttribute('aShape', new THREE.BufferAttribute(this.pShape, 1).setUsage(THREE.DynamicDrawUsage));
    this.pMat = new THREE.ShaderMaterial({ vertexShader: S.particleVert, fragmentShader: S.particleFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 1 } } });
    const points = new THREE.Points(this.pGeo, this.pMat);
    points.frustumCulled = false;
    points.renderOrder = 20;
    this.scene.add(points);

    // post processing
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.6, 0.35, 0.92);
    this.composer.addPass(this.bloom);
    this.post = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null }, uTime: { value: 0 }, uShock: { value: this.shock }, uAberr: { value: 0 },
        uVignette: { value: 0.55 }, uFever: { value: 0 }, uSlow: { value: 0 }, uAspect: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: S.postFrag,
    });
    this.composer.addPass(this.post);
    this.composer.addPass(new OutputPass());

    this.applySettings(settings);
    this.resize();
  }

  applySettings(s: Settings) {
    this.settings = s;
    const dpr = Math.min(window.devicePixelRatio || 1, s.quality === 'high' ? 2 : s.quality === 'medium' ? 1.5 : 1);
    this.renderer.setPixelRatio(dpr);
    this.bloom.enabled = s.bloom && s.quality !== 'low';
    this.bloom.strength = s.quality === 'high' ? 0.65 : 0.5;
    this.resize();
  }

  /** Set up level visuals (theme + peg meshes). */
  setLevel(level: LevelDef, game: Game) {
    this.setTheme(level);
    this.game = game;
    this.buildPegMeshes(game);
  }

  /** Apply a level's colour theme only (used for menu backdrops); clears gameplay objects. */
  setTheme(level: LevelDef) {
    this.game = null;
    for (const m of [this.roundMesh, this.brickMesh]) if (m) m.count = 0;
    const t = level.theme;
    const u = this.bgMat.uniforms;
    (u.uSky1.value as THREE.Color).setRGB(...t.sky1);
    (u.uSky2.value as THREE.Color).setRGB(...t.sky2);
    (u.uHill.value as THREE.Color).setRGB(...t.hill);
    (u.uAccent.value as THREE.Color).setRGB(...t.accent);
    u.uMoon.value = t.moon;
    u.uVariant.value = t.variant;
    this.accent.setRGB(...t.accent);
    for (const m of [this.frameMat, this.bucketMat, this.cannonBaseMat, this.barrelMat]) (m.uniforms.uAccent.value as THREE.Color).copy(this.accent);
    for (const m of [this.ballMat, this.fireMat]) {
      (m.uniforms.uSky1.value as THREE.Color).setRGB(...t.sky1);
      (m.uniforms.uSky2.value as THREE.Color).setRGB(...t.sky2);
    }
    this.fever = this.feverTarget = 0;
    this.bins.visible = false;
    this.binsMat.uniforms.uHit.value = -1;
    this.zoom = this.zoomTarget = 1;
    this.particles.length = 0;
    this.lastVineCount = 0;
    this.shake = 0;
    this.focus.copy(this.baseCenter);
    this.focusTarget.copy(this.baseCenter);
  }

  private buildPegMeshes(game: Game) {
    for (const m of [this.roundMesh, this.brickMesh]) {
      if (m) { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    }
    this.roundPegs = game.pegs.filter((p) => p.def.shape === 'round');
    this.brickPegs = game.pegs.filter((p) => p.def.shape === 'brick');
    const mk = (count: number, frag: string) => {
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aState', new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 4), 4).setUsage(THREE.DynamicDrawUsage));
      const mat = new THREE.ShaderMaterial({ vertexShader: S.pegVert, fragmentShader: frag, transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uCB: { value: 0 } } });
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      return mesh;
    };
    this.roundMesh = mk(this.roundPegs.length, S.roundPegFrag);
    this.brickMesh = mk(this.brickPegs.length, S.brickPegFrag);
    this.roundMesh.count = this.roundPegs.length;
    this.brickMesh.count = this.brickPegs.length;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    const aspect = w / h;
    this.portrait = aspect < 1.05;
    // required world rect (room for HUD)
    const req = this.portrait ? { x0: -0.35, x1: FIELD_W + 0.35, y0: -3.6, y1: FIELD_H + 4.6 } : { x0: -5.2, x1: FIELD_W + 5.2, y0: -0.9, y1: FIELD_H + 2.0 };
    let vw = req.x1 - req.x0, vh = req.y1 - req.y0;
    if (vw / vh > aspect) vh = vw / aspect; else vw = vh * aspect;
    this.viewW = vw; this.viewH = vh;
    this.baseCenter.set((req.x0 + req.x1) / 2, (req.y0 + req.y1) / 2);
    const scale = w / vw; // css px per world unit
    const toScreen = (x: number, y: number) => ({ x: (x - (this.baseCenter.x - vw / 2)) * scale, y: (this.baseCenter.y + vh / 2 - y) * scale });
    const tl = toScreen(0, FIELD_H);
    this.fieldRect = { x: tl.x, y: tl.y, w: FIELD_W * scale, h: FIELD_H * scale, scale };
    const pr = this.renderer.getPixelRatio();
    this.pMat.uniforms.uScale.value = scale * pr;
    this.guideMat.uniforms.uScale.value = scale * pr;
    (this.post.uniforms.uAspect.value as THREE.Vector2).set(aspect, 1);
    this.bloom.resolution.set(w * pr * 0.5, h * pr * 0.5);
  }

  /** World → CSS pixel position, taking current camera zoom into account. */
  worldToScreen(x: number, y: number) {
    const v = new THREE.Vector3(x, y, 0).project(this.camera);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
  }
  screenToWorld(px: number, py: number) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const v = new THREE.Vector3((px / w) * 2 - 1, -(py / h) * 2 + 1, 0).unproject(this.camera);
    return { x: v.x, y: v.y };
  }

  // ---------- effects API ----------
  addShake(a: number) {
    if (this.settings.screenShake) this.shake = Math.min(1.2, this.shake + a);
  }
  shockwave(x: number, y: number, strength = 1) {
    const s = this.worldToScreen(x, y);
    this.shock.set(s.x / this.canvas.clientWidth, 1 - s.y / this.canvas.clientHeight, 0, strength);
  }
  cannonKick() {
    this.kick = 1;
  }
  bucketFlash() {
    this.bucketGlow = 1.5;
  }
  setSlowMo(on: boolean, x: number, y: number) {
    this.zoomTarget = on ? 2.1 : 1;
    this.focusTarget.set(on ? x : this.baseCenter.x, on ? y : this.baseCenter.y);
  }
  setFever(on: boolean) {
    this.feverTarget = on ? 1 : 0;
    this.bins.visible = on;
  }
  feverBinHit(i: number) {
    this.binsMat.uniforms.uHit.value = i;
  }

  emit(x: number, y: number, n: number, color: THREE.Color | string, opts: Partial<{ speed: number; life: number; size: number; grav: number; drag: number; shape: number; spread: number; dir: number; grow: number }> = {}) {
    const c = typeof color === 'string' ? new THREE.Color(color) : color;
    const q = this.settings.quality === 'low' ? 0.4 : this.settings.quality === 'medium' ? 0.7 : 1;
    const count = Math.ceil(n * q);
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const spread = opts.spread ?? Math.PI * 2;
      const a = (opts.dir ?? 0) + (Math.random() - 0.5) * spread;
      const sp = (opts.speed ?? 3) * (0.3 + Math.random() * 0.9);
      const life = (opts.life ?? 0.8) * (0.6 + Math.random() * 0.6);
      const jitter = 0.15;
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life, max: life, size: (opts.size ?? 0.25) * (0.6 + Math.random() * 0.8),
        r: Math.min(1, c.r + (Math.random() - 0.5) * jitter), g: Math.min(1, c.g + (Math.random() - 0.5) * jitter), b: Math.min(1, c.b + (Math.random() - 0.5) * jitter),
        grav: opts.grav ?? 4, drag: opts.drag ?? 1.5, shape: opts.shape ?? (Math.random() < 0.3 ? 1 : 0), grow: opts.grow ?? 0,
      });
    }
  }

  firework(x: number, y: number) {
    const hues = ['#ff5a5a', '#ffd84a', '#5affb0', '#5ab0ff', '#d75aff', '#ffffff'];
    const c = hues[Math.floor(Math.random() * hues.length)];
    this.emit(x, y, 90, c, { speed: 7, life: 1.6, size: 0.28, grav: 3, drag: 1.6, shape: 1 });
    this.emit(x, y, 30, '#ffffff', { speed: 3, life: 0.6, size: 0.4, grav: 0, drag: 3 });
  }

  // ---------- frame ----------
  render(dt: number, opts: { aiming: boolean; guide: { x: number; y: number }[]; guideExtended: boolean }) {
    this.time += dt;
    const g = this.game;
    const t = this.time;

    // camera zoom/focus
    this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * 4);
    if (this.zoomTarget === 1) this.focusTarget.copy(this.baseCenter);
    this.focus.lerp(this.focusTarget, Math.min(1, dt * 4));
    let fx = this.focus.x, fy = this.focus.y;
    // keep zoomed view near the field
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * this.shake * 0.35;
    fx += (Math.random() - 0.5) * sh;
    fy += (Math.random() - 0.5) * sh;
    const hw = this.viewW / 2 / this.zoom, hh = this.viewH / 2 / this.zoom;
    this.camera.left = fx - hw; this.camera.right = fx + hw; this.camera.top = fy + hh; this.camera.bottom = fy - hh;
    this.camera.updateProjectionMatrix();
    // background covers full view
    this.bgMesh.position.set(fx, fy, -1);
    this.bgMesh.scale.set(hw * 2 + 1, hh * 2 + 1, 1);
    const bu = this.bgMat.uniforms;
    bu.uTime.value = t;
    (bu.uBounds.value as THREE.Vector4).set(fx - hw, fy - hh, fx + hw, fy + hh);
    this.fever += (this.feverTarget - this.fever) * Math.min(1, dt * 2);
    bu.uFever.value = this.fever;

    for (const m of [this.frameMat, this.bucketMat, this.cannonBaseMat, this.barrelMat, this.lilyMat, this.binsMat, this.ballMat, this.fireMat, this.guideMat]) m.uniforms.uTime.value = t;
    this.binsMat.uniforms.uAlpha.value = this.fever;

    const inGame = !!g;
    this.barrel.visible = this.cannonBase.visible = this.frame.visible = inGame;
    if (!g) { this.bucket.visible = false; this.lily.visible = false; this.bins.visible = false; for (const m of this.ballMeshes) m.visible = false; }
    if (g) {
      // pegs
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const sc = new THREE.Vector3();
      const pos = new THREE.Vector3();
      const zAxis = new THREE.Vector3(0, 0, 1);
      const writePeg = (mesh: THREE.InstancedMesh, list: Peg[], brick: boolean) => {
        const col = mesh.geometry.getAttribute('aColor') as THREE.InstancedBufferAttribute;
        const st = mesh.geometry.getAttribute('aState') as THREE.InstancedBufferAttribute;
        list.forEach((p, i) => {
          const visible = !p.removed || p.removing > 0;
          pos.set(p.x, p.y, 0);
          q.setFromAxisAngle(zAxis, brick ? p.angle : 0);
          if (!visible) sc.set(0, 0, 0);
          else if (brick) sc.set((p.def.len ?? 0.8) * 1.25, BRICK_T * 2.4, 1);
          else sc.set(PEG_R * 2 * 1.7, PEG_R * 2 * 1.7, 1);
          // pop-in bounce when lit
          if (p.lit && visible && !p.removed) {
            const k = Math.max(0, 1 - (g.time - p.litAt) * 5);
            sc.multiplyScalar(1 + Math.sin(k * Math.PI) * 0.25);
          }
          m4.compose(pos, q, sc);
          mesh.setMatrixAt(i, m4);
          const c = PEG_COLORS[p.kind];
          col.setXYZ(i, c.r, c.g, c.b);
          st.setXYZW(i, p.lit ? 1 : 0, p.removed ? p.removing : 0, KIND_NUM[p.kind], (p.id * 0.618) % 1);
        });
        mesh.instanceMatrix.needsUpdate = true;
        col.needsUpdate = true;
        st.needsUpdate = true;
        const mat = mesh.material as THREE.ShaderMaterial;
        mat.uniforms.uTime.value = t;
        mat.uniforms.uCB.value = this.settings.colorblind ? 1 : 0;
      };
      writePeg(this.roundMesh, this.roundPegs, false);
      writePeg(this.brickMesh, this.brickPegs, true);

      // balls
      while (this.ballMeshes.length < g.balls.length) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(BALL_R * 2 * 1.8, BALL_R * 2 * 1.8), this.ballMat);
        m.renderOrder = 10;
        this.scene.add(m);
        this.ballMeshes.push(m);
      }
      this.ballMeshes.forEach((m, i) => {
        const b = g.balls[i];
        m.visible = !!b;
        if (!b) return;
        const p = b.body.getPosition();
        m.position.set(p.x, p.y, 0.5);
        m.material = b.fire ? this.fireMat : this.ballMat;
        // trails
        if (b.fire) this.emit(p.x, p.y, 3, Math.random() < 0.5 ? '#ff7a1a' : '#ffd040', { speed: 0.8, life: 0.5, size: 0.38, grav: -2, drag: 2, shape: 0 });
        else if (b.wisp) this.emit(p.x, p.y, 1, '#ffe8a0', { speed: 0.3, life: 0.4, size: 0.22, grav: 0, shape: 1 });
        else if (Math.random() < 0.5) this.emit(p.x, p.y, 1, '#cfe6ff', { speed: 0.2, life: 0.3, size: 0.18, grav: 0, shape: 0 });
      });

      // vine links -> particle strands
      if (g.vineLinks.length > this.lastVineCount) {
        for (let i = this.lastVineCount; i < g.vineLinks.length; i++) {
          const v = g.vineLinks[i];
          const steps = 10;
          for (let k = 0; k <= steps; k++) {
            const f = k / steps;
            const wob = Math.sin(f * Math.PI) * 0.25;
            const nx = -(v.by - v.ay), ny = v.bx - v.ax;
            const l = Math.hypot(nx, ny) || 1;
            this.emit(v.ax + (v.bx - v.ax) * f + (nx / l) * wob, v.ay + (v.by - v.ay) * f + (ny / l) * wob, 2, '#9aff6a', { speed: 0.3, life: 0.6, size: 0.22, grav: 0, shape: 1 });
          }
        }
      }
      this.lastVineCount = g.vineLinks.length;

      // bucket
      this.bucket.visible = !g.feverActive;
      this.bucket.position.set(g.bucketX, BUCKET_Y + 0.2, 0);
      this.bucketGlow = Math.max(0, this.bucketGlow - dt * 1.2);
      this.bucketMat.uniforms.uGlow.value = this.bucketGlow;

      // lily
      this.lilyAlpha += ((g.lilyActive ? 1 : 0) - this.lilyAlpha) * Math.min(1, dt * 6);
      this.lily.visible = this.lilyAlpha > 0.01;
      this.lilyMat.uniforms.uAlpha.value = this.lilyAlpha;

      // cannon
      this.barrel.rotation.z = g.aimAngle;
    }
    this.kick = Math.max(0, this.kick - dt * 4);
    this.cannonBaseMat.uniforms.uKick.value = this.kick;
    this.barrelMat.uniforms.uKick.value = this.kick;
    this.barrel.scale.y = 1 - this.kick * 0.15;

    // guide
    const gp = this.guideGeo.getAttribute('position') as THREE.BufferAttribute;
    const gt = this.guideGeo.getAttribute('aT') as THREE.BufferAttribute;
    let n = 0;
    if (opts.aiming && opts.guide.length) {
      const stepN = 3;
      const len = opts.guide.length;
      for (let i = 0; i < len && n < 600; i += stepN) {
        const p = opts.guide[i];
        gp.setXYZ(n, p.x, p.y, 0.2);
        gt.setX(n, opts.guideExtended ? (i / len) * 0.7 : i / len);
        n++;
      }
    }
    this.guideGeo.setDrawRange(0, n);
    gp.needsUpdate = true;
    gt.needsUpdate = true;
    (this.guideMat.uniforms.uColor.value as THREE.Color).set(opts.guideExtended ? '#9cd0ff' : '#ffffff');

    // particles
    let pi = 0;
    const live: Particle[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.grav * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt;
      live.push(p);
      const f = p.life / p.max;
      this.pPos[pi * 3] = p.x; this.pPos[pi * 3 + 1] = p.y; this.pPos[pi * 3 + 2] = 1;
      this.pCol[pi * 4] = p.r; this.pCol[pi * 4 + 1] = p.g; this.pCol[pi * 4 + 2] = p.b; this.pCol[pi * 4 + 3] = Math.min(1, f * 1.5);
      this.pSize[pi] = p.size * (p.grow ? 1 + (1 - f) * p.grow : 0.5 + f * 0.5);
      this.pShape[pi] = p.shape;
      pi++;
    }
    this.particles = live;
    this.pGeo.setDrawRange(0, pi);
    for (const k of ['position', 'aColor', 'aSize', 'aShape']) (this.pGeo.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;

    // post
    const pu = this.post.uniforms;
    pu.uTime.value = t;
    if (this.shock.w > 0) {
      this.shock.z += dt * 0.9;
      if (this.shock.z > 1.2) this.shock.w = 0;
    }
    pu.uFever.value = this.fever;
    pu.uSlow.value = (this.zoom - 1) / 1.1;
    pu.uAberr.value = this.shake * 1.5 + this.fever * 0.5;

    this.composer.render(dt);
  }

  dispose() {
    this.renderer.dispose();
  }
}
