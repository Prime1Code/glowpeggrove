import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as S from './shaders';
import { HERO_ANIM, type HeroAnim } from './heroAnim';
import { FIELD_H, FIELD_W, type LevelDef } from '../levels';
import { type Game } from '../game/Game';
import { ARROW_SPEED, BALL_R, FIRE_R, BRICK_T, BUCKET_HALF, BUCKET_Y, CANNON, type FlipperGeom, LAUNCHER_SCALE, PEG_R, type Peg } from '../game/rules';
import type { Settings } from '../storage';


export const PEG_COLORS: Record<string, THREE.Color> = {
  blue: new THREE.Color('#2a5cff'),
  orange: new THREE.Color('#ff4f0a'),
  green: new THREE.Color('#18d85a'),
  purple: new THREE.Color('#a43cff'),
  gold: new THREE.Color('#ffc83a'),
  bomb: new THREE.Color('#ff5a2a'),
  ice: new THREE.Color('#aef0ff'),
  portal: new THREE.Color('#ff5ae6'),
  red: new THREE.Color('#be0032'),
  boss: new THREE.Color('#ffffff'),
};

const MAX_PARTICLES = 6000;
const WHITE = new THREE.Color(1, 1, 1);
const BASE = import.meta.env.BASE_URL;

interface Particle {
  x: number; y: number; vx: number; vy: number; life: number; max: number; size: number;
  r: number; g: number; b: number; grav: number; drag: number; shape: number; grow: number;
}

/** Soft round shadow texture generated on a canvas. */
function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(0,0,0,0.75)');
  grd.addColorStop(0.5, 'rgba(0,0,0,0.35)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  return t;
}
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Crystal shield bubble drawn over shield pegs: a faceted glassy ring. */
function shieldTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const hex = (r: number) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i / 6) * Math.PI * 2; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.closePath(); };
  const fill = g.createRadialGradient(64, 64, 30, 64, 64, 62);
  fill.addColorStop(0, 'rgba(190,235,255,0.05)');
  fill.addColorStop(0.75, 'rgba(170,225,255,0.28)');
  fill.addColorStop(1, 'rgba(230,248,255,0.65)');
  hex(60); g.fillStyle = fill; g.fill();
  g.lineWidth = 5; g.strokeStyle = 'rgba(235,250,255,0.95)'; hex(58); g.stroke();
  g.lineWidth = 2; g.strokeStyle = 'rgba(120,200,255,0.9)'; hex(51); g.stroke();
  // facet lines and a highlight
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i / 6) * Math.PI * 2; g.beginPath(); g.moveTo(64 + Math.cos(a) * 51, 64 + Math.sin(a) * 51); g.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.beginPath(); g.ellipse(44, 36, 14, 6, -0.6, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Outline of a flipper paddle pointing along +x (pivot at the origin). */
function flipperShape(F: FlipperGeom, grow = 0) {
  const r0 = F.r0 + grow, r1 = F.r1 + grow, L = F.len;
  const sh = new THREE.Shape();
  const a = Math.asin((r0 - r1) / L); // tangent angle between the two end circles
  sh.absarc(0, 0, r0, Math.PI / 2 - a, Math.PI * 1.5 + a, false);
  sh.absarc(L, 0, r1, -Math.PI / 2 + a, Math.PI / 2 - a, false);
  sh.closePath();
  return new THREE.ShapeGeometry(sh, 24);
}

const KIND_INDEX: Record<string, number> = { blue: 0, orange: 1, green: 2, purple: 3, gold: 4, bomb: 5, ice: 6, portal: 7, red: 8 };

/** The hero standing on the launcher (left out for now: the score plate sits over the cannon). */
const SHOW_HERO = false;

/**
 * Sprite shader for instanced pegs. The atlas holds the six peg colours
 * (round: side by side, bricks: stacked). `shadow` renders the same sprite as a
 * soft dark silhouette for the drop shadow. Lit pegs brighten and bloom.
 */
function spriteMaterial(round: boolean, shadow: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: null as THREE.Texture | null } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aGlow; attribute float aMark; attribute float aKind;
      varying vec2 vUv; varying float vGlow; varying float vMark; varying float vKind;
      void main(){
        vUv = uv; vGlow = aGlow; vMark = aMark; vKind = aKind;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv; varying float vGlow; varying float vMark; varying float vKind;
      void main(){
        // the atlas holds six painted pegs: blue, orange, green, purple, gold, red;
        // bomb, ice and portal are still the blue gem, recoloured
        float kk = vKind < 3.5 ? vKind : vKind < 4.5 ? 4. : vKind > 7.5 ? 5. : 0.;
        vec2 uv = ${round ? 'vec2((vUv.x + kk) / 6., vUv.y)' : 'vec2(vUv.x, (vUv.y + 5. - kk) / 6.)'};
        vec4 t = texture2D(uMap, uv);
        ${shadow
          ? 'gl_FragColor = vec4(0., 0., 0., t.a * .42); return;'
          : `vec3 c = t.rgb;
        if (vKind > 4.5 && vKind < 7.5) {
          float l = dot(c, vec3(.3, .5, .2)) * 1.9;
          vec3 tint = vKind < 5.5 ? vec3(.36, .3, .34) : vKind < 6.5 ? vec3(.72, .96, 1.05) : vec3(1., .32, .9);
          c = tint * l;
          ${round ? `float q = length(vUv - .5) * 2.;
          if (vKind > 4.5 && vKind < 5.5) c = mix(c, vec3(1.3, .42, .08), smoothstep(.34, .2, q) * t.a);      // bomb: glowing fuse core
          if (vKind > 6.5 && vKind < 7.5) c = mix(c, vec3(.16, .0, .26), smoothstep(.3, .18, q) * t.a);     // portal: a dark hole
          if (vKind > 5.5 && vKind < 6.5) c = mix(c, vec3(1.), smoothstep(.05, .0, abs(q - .5)) * .6 * t.a);  // ice: frosty ring
` : ''}
        }
        c = c * (1. + vGlow * 1.1) + vGlow * .35 * t.a;        // lit after a hit
        float mk = 0.;
        ${round
          ? `float rr = length(vUv - .5) * 2.;
        if (vMark > .5 && vMark < 1.5) mk = smoothstep(.09, .03, abs(rr - .42));
        if (vMark > 1.5) mk = smoothstep(.24, .18, rr);`
          : `if (vMark > .5 && vMark < 1.5) mk = smoothstep(.035, .015, abs(abs(vUv.x - .5) - .14)) * step(abs(vUv.y - .5), .2);
        if (vMark > 1.5) mk = smoothstep(.035, .015, abs(vUv.x - .5)) * step(abs(vUv.y - .5), .2);`}
        c = mix(c, vec3(1.), mk * .85);
        gl_FragColor = vec4(c, t.a);`}
      }`,
  });
}

/**
 * Brick sprite strip: a quad strip of the given length and thickness, bent along
 * a circle of radius |bend| (centre on local +y when bend > 0). The pill sprite
 * is nine-sliced along its length so the rounded caps never stretch.
 */
function brickStrip(len: number, bend: number, thick: number, capU: number) {
  const cap = Math.min(thick * 0.5, len * 0.45);
  const N = 12;
  const ss: number[] = [0, cap];
  for (let i = 1; i < N; i++) ss.push(cap + ((len - 2 * cap) * i) / N);
  ss.push(len - cap, len);
  const uOf = (s: number) => (s <= cap ? (s / cap) * capU : s >= len - cap ? 1 - ((len - s) / cap) * capU : capU + ((s - cap) / (len - 2 * cap)) * (1 - 2 * capU));
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const curved = bend && Math.abs(bend) <= 60;
  const sg = Math.sign(bend), R = Math.abs(bend);
  for (const s0 of ss) {
    const s = s0 - len / 2;
    for (const k of [0, 1]) {
      const a = (k - 0.5) * thick;
      if (curved) {
        const phi = s / R, rho = R - sg * a;
        pos.push(rho * Math.sin(phi), sg * R - sg * rho * Math.cos(phi), 0);
      } else pos.push(s, a, 0);
      uv.push(uOf(s0), k);
    }
  }
  for (let i = 0; i < ss.length - 1; i++) {
    const o = i * 2;
    idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Far Sight path: most ribbon points (2 vertices each) */
const PATH_MAX = 1200;

export class Renderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.OrthographicCamera;
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  post: ShaderPass;
  private texLoader = new THREE.TextureLoader();
  private texCache = new Map<string, THREE.Texture>();
  private paintMat: THREE.ShaderMaterial;
  private paintMesh: THREE.Mesh;
  private paintAspect = 1.6;
  private paintExposure = 0.7;
  private paintExposureTarget = 0.7;
  private inMenu = true;
  private bgMat: THREE.ShaderMaterial; // overlay effects (fireflies, rays, fever)
  private bgMesh: THREE.Mesh;
  private panelMat: THREE.ShaderMaterial;
  private frameGroup = new THREE.Group();
  private roundMesh: THREE.InstancedMesh | null = null;
  private shieldMesh: THREE.InstancedMesh | null = null;
  private shieldPegs: Peg[] = [];
  private shieldMat = new THREE.MeshBasicMaterial({ map: shieldTexture(), transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
  private flippers: THREE.Group[] = [];
  private flipGeom: FlipperGeom | null = null;
  /** The paddles' size and place differ per level: (re)build them for this one. */
  private buildFlippers(F: FlipperGeom) {
    for (const g of this.flippers) {
      this.scene.remove(g);
      g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    }
    this.flippers = [];
    this.flipGeom = F;
    const [rim, gold, wood, stripe] = this.flipMats;
    const outline = flipperShape(F, 0.07), trim = flipperShape(F, 0.025), body = flipperShape(F, -0.035);
    for (const side of [1, -1]) {
      const grp = new THREE.Group();
      const o = new THREE.Mesh(outline, rim), t2 = new THREE.Mesh(trim, gold), b = new THREE.Mesh(body, wood);
      const st = new THREE.Mesh(new THREE.PlaneGeometry(F.len * 0.62, 0.07), stripe);
      st.position.set(F.len * 0.52, 0, 0.03);
      const cap = new THREE.Mesh(new THREE.CircleGeometry(F.r0 * 0.62, 24), gold);
      cap.position.z = 0.04;
      o.renderOrder = 3; t2.renderOrder = 4; b.renderOrder = 4; st.renderOrder = 4; cap.renderOrder = 4;
      o.position.z = -0.02; t2.position.z = 0; b.position.z = 0.01;
      grp.add(o, t2, b, st, cap);
      grp.position.set(side > 0 ? F.px : FIELD_W - F.px, F.py, 0.7);
      grp.scale.set(side, 1, 1);
      grp.visible = false;
      this.scene.add(grp);
      this.flippers.push(grp);
    }
  }
  private flipAlpha = 0;
  private flipMats: THREE.Material[] = [];
  private brickGroups: { gem: THREE.InstancedMesh; bezel: THREE.InstancedMesh; pegs: Peg[] }[] = [];
  private shadowMesh: THREE.InstancedMesh | null = null;
  private haloMesh: THREE.InstancedMesh | null = null;
  private roundPegs: Peg[] = [];
  private pegMatRound: THREE.ShaderMaterial;
  private pegMatBrick: THREE.ShaderMaterial;
  private shadowMatRound: THREE.ShaderMaterial;
  private shadowMatBrick: THREE.ShaderMaterial;
  private roundBezel: THREE.InstancedMesh | null = null;
  private shadowTex = shadowTexture();
  private glowTex = glowTexture();
  private ballMeshes: { ball: THREE.Mesh; glow: THREE.Sprite; shadow: THREE.Mesh; px: number; py: number }[] = [];
  /** Extreme Fever: a short animated rainbow ribbon behind each ball */
  private trails: { mesh: THREE.Mesh; geo: THREE.BufferGeometry; hist: { x: number; y: number; t: number }[] }[] = [];
  private trailMat: THREE.ShaderMaterial | null = null;
  private rainbowCol = new THREE.Color();
  // the ball waiting in the muzzle, dressed up when a hero power is charged for this shot
  private loaded!: { ball: THREE.Mesh; glow: THREE.Sprite; halo: THREE.Sprite; plain: THREE.MeshStandardMaterial; fire: THREE.ShaderMaterial };
  private ballGeo = new THREE.SphereGeometry(BALL_R, 32, 24);
  private ballMat: THREE.MeshStandardMaterial;
  private fireMat: THREE.ShaderMaterial;
  /** Piercing Arrow: glowing arrows flying along their line (animated on game time) */
  private arrowMat!: THREE.ShaderMaterial;
  private arrows: { mesh: THREE.Mesh; ax: number; ay: number; dx: number; dy: number; len: number; t0: number; sparked: number }[] = [];
  /** Shadow Step: swirling rifts where the ball sinks in and drops out again */
  private portals: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; t0: number; x: number; y: number; out: boolean }[] = [];
  private shadowFx = 0;
  private bucket = new THREE.Group();
  private bucketGlowMat: THREE.MeshBasicMaterial;
  private barrel = new THREE.Group();
  private cannonGroup = new THREE.Group();
  private heroMat!: THREE.MeshBasicMaterial;
  private heroMesh!: THREE.Mesh;
  private heroAnim: HeroAnim | null = null;
  private heroId = '';
  private heroT = 0;
  private heroAttack = -1; // time since the attack animation started, -1 = idle
  private heroFacing = 1;
  private lilyMat: THREE.ShaderMaterial;
  private lily: THREE.Mesh;
  private bowlsMat: THREE.ShaderMaterial;
  private bowls: THREE.Mesh;
  private bowlGroup = new THREE.Group();
  private bowlHolders: THREE.Group[] = [];
  private bowlPillars: THREE.Mesh[] = [];
  private bowlHitT = -1;
  private bowlsIn = 0;
  private guide: THREE.Points;
  /** Far Sight: the predicted path as one continuous line (a ribbon in field units) */
  private pathGeo!: THREE.BufferGeometry;
  private pathMesh!: THREE.Mesh;
  private pathMat!: THREE.ShaderMaterial;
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
  get camZoom() { return this.zoom; }
  private zoomTarget = 1;
  private feverFollow = false;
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
  /** links already drawn: a count would miss new ones when old ones fade in the same frame */
  private seenLinks = new WeakSet<object>();
  private parallax = 0;
  fieldRect = { x: 0, y: 0, w: 0, h: 0, scale: 1 };
  portrait = false;
  private settings: Settings;
  private accent = new THREE.Color(1, 1, 1);

  constructor(private canvas: HTMLCanvasElement, settings: Settings) {
    this.settings = settings;
    // no canvas antialiasing: the scene is drawn into the composer's multisampled targets, and a
    // multisampled canvas would only add a full-screen resolve every frame
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x0b0716, 1);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
    this.camera.position.z = 50;

    // Image based lighting for glossy pegs & metal
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    const key = new THREE.DirectionalLight(0xfff2dd, 1.6);
    key.position.set(-6, 9, 12);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xa8c8ff, 0.8);
    rim.position.set(8, -4, 6);
    this.scene.add(rim);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.25));

    // painted backdrop (public-domain oil painting, graded in the shader)
    this.paintMat = new THREE.ShaderMaterial({
      vertexShader: S.simpleVert, fragmentShader: S.paintFrag, depthWrite: false, depthTest: false,
      uniforms: {
        uMap: { value: null }, uUvRect: { value: new THREE.Vector4(0.5, 0.5, 1, 1) }, uCam: { value: new THREE.Vector4() },
        uField: { value: new THREE.Vector4() }, uTint: { value: new THREE.Color(0.625, 0.625, 0.625) },
        uExposure: { value: 0.7 }, uFieldDim: { value: 0.3 }, uTime: { value: 0 }, uFever: { value: 0 },
      },
    });
    this.paintMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.paintMat);
    this.paintMesh.renderOrder = -20;
    this.paintMesh.position.z = -40;
    this.paintMesh.frustumCulled = false;
    this.scene.add(this.paintMesh);

    // shader overlay on top of the painting (fireflies, light shafts, fever rays)
    this.bgMat = new THREE.ShaderMaterial({
      vertexShader: S.bgVert, fragmentShader: S.overlayFrag, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uAccent: { value: new THREE.Color() }, uVariant: { value: 0 }, uFever: { value: 0 }, uBounds: { value: new THREE.Vector4() },
      },
    });
    this.bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.bgMat);
    this.bgMesh.renderOrder = -15;
    this.bgMesh.position.z = -30;
    this.scene.add(this.bgMesh);

    // play-field frame: slim gold hairlines with small diamond ornaments (the
    // frosted glass itself is done in the backdrop shader)
    const pw = FIELD_W, ph = FIELD_H + 0.6, pad = 0.9;
    this.panelMat = new THREE.ShaderMaterial({
      vertexShader: S.simpleVert, fragmentShader: S.panelFrag, transparent: true, depthWrite: false,
      uniforms: { uSize: { value: new THREE.Vector2(pw, ph) }, uPad: { value: new THREE.Vector2(pad, pad) }, uTime: { value: 0 }, uFever: { value: 0 } },
    });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(pw + pad * 2, ph + pad * 2), this.panelMat);
    panel.position.set(FIELD_W / 2, FIELD_H / 2 + 0.3, -10);
    panel.renderOrder = -10;
    this.frameGroup.add(panel);
    this.scene.add(this.frameGroup);

    // ---------- launcher: painted barrel on a crystal hub, the hero rides on top ----------
    {
      const PX = 250; // sprite pixels per world unit
      const tex = (f: string) => {
        const t = this.texLoader.load(`${BASE}sprites/${f}`);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        return t;
      };
      const mat = (map: THREE.Texture | null) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
      // barrel: 220x470 px, pivot at (110, 50)
      const barrel = new THREE.Mesh(new THREE.PlaneGeometry(220 / PX, 470 / PX), mat(tex('barrel.png')));
      barrel.position.y = -(235 - 50) / PX;
      barrel.renderOrder = 7;
      this.barrel.add(barrel);
      const pivot = new THREE.Group();
      pivot.add(this.barrel);
      this.barrel.userData.pivot = pivot;
      const hub = new THREE.Mesh(new THREE.PlaneGeometry(420 / PX, 300 / PX), mat(tex('hub.png')));
      hub.renderOrder = 8;
      this.heroMat = mat(null);
      this.heroMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.heroMat);
      this.heroMesh.renderOrder = 6;
      this.cannonGroup.add(this.heroMesh, pivot, hub);
      this.cannonGroup.position.set(CANNON.x, CANNON.y, 1);
      this.cannonGroup.scale.setScalar(LAUNCHER_SCALE);
      this.scene.add(this.cannonGroup);
    }

    // ---------- bucket: enamel catch bowl (sprite, same style as the launcher) ----------
    {
      const PX = 296 / (BUCKET_HALF + 0.12); // sprite px per world unit: outer rim = physical rim
      const t = this.texLoader.load(`${BASE}sprites/bucket.png`);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      const bowl = new THREE.Mesh(new THREE.PlaneGeometry(600 / PX, 230 / PX), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
      bowl.position.y = 0.75 - (BUCKET_Y + 0.05) - (115 - 62) / PX; // rim ellipse centre at y 0.75 (rim posts reach 0.97)
      bowl.renderOrder = 9;
      this.bucketGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe080, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, map: this.glowTex });
      const glowDisc = new THREE.Mesh(new THREE.PlaneGeometry(BUCKET_HALF * 2.6, 1.6), this.bucketGlowMat);
      glowDisc.position.y = bowl.position.y + (115 - 62) / PX;
      glowDisc.renderOrder = 10;
      this.bucket.add(bowl, glowDisc);
      this.scene.add(this.bucket);
    }

    // pegs
    this.pegMatRound = spriteMaterial(true, false);
    this.pegMatBrick = spriteMaterial(false, false);
    this.shadowMatRound = spriteMaterial(true, true);
    this.shadowMatBrick = spriteMaterial(false, true);
    {
      const sprite = (f: string) => {
        const t = this.texLoader.load(`${BASE}sprites/${f}`);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        return t;
      };
      const round = sprite('peg_round.png'), brick = sprite('peg_brick.png');
      this.pegMatRound.uniforms.uMap.value = this.shadowMatRound.uniforms.uMap.value = round;
      this.pegMatBrick.uniforms.uMap.value = this.shadowMatBrick.uniforms.uMap.value = brick;
    }

    // lily pad
    this.lilyMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.lilyFrag, transparent: true, uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } } });
    this.lily = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_W, 0.8), this.lilyMat);
    this.lily.position.set(FIELD_W / 2, 0.05, 0.5);
    this.lily.visible = false;
    this.scene.add(this.lily);

    // Captain Brine's flippers: polished wooden paddles with a gold rim and a gold pivot cap
    {
      const rim = new THREE.MeshBasicMaterial({ color: 0x3a1a06, transparent: true, depthWrite: false, toneMapped: false });
      const gold = new THREE.MeshStandardMaterial({ color: 0xffc84a, metalness: 0.85, roughness: 0.25, transparent: true, depthWrite: false });
      const wood = new THREE.MeshStandardMaterial({ color: 0xb8692a, metalness: 0.15, roughness: 0.45, transparent: true, depthWrite: false, emissive: 0x2a0e00 });
      const stripe = new THREE.MeshBasicMaterial({ color: 0x5fd0ff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
      this.flipMats = [rim, gold, wood, stripe];
    }

    // fever bowls: five enamel bowls in the catch bowl's style, gold pillars between them,
    // light beams rising behind (shader)
    const RIM = 1.2, BH = 4.2;
    this.bowlsMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.bowlsFrag, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uHit: { value: -1 }, uAlpha: { value: 0 }, uSize: { value: new THREE.Vector2(FIELD_W, BH) } } });
    this.bowls = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_W, BH), this.bowlsMat);
    this.bowls.position.set(FIELD_W / 2, RIM - 0.35 + BH / 2, 0.4);
    this.bowls.renderOrder = 5;
    this.bowls.visible = false;
    this.scene.add(this.bowls);
    {
      const PXB = 460 / 3.55;
      const spriteMat = (f: string) => {
        const t = this.texLoader.load(`${BASE}sprites/${f}`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
        return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
      };
      const files = ['bowl_10k.png', 'bowl_25k.png', 'bowl_100k.png', 'bowl_25k.png', 'bowl_10k.png'];
      const geo = new THREE.PlaneGeometry(460 / PXB, 250 / PXB);
      files.forEach((f, i) => {
        const m = new THREE.Mesh(geo, spriteMat(f));
        m.material = (m.material as THREE.MeshBasicMaterial).clone();
        const holder = new THREE.Group();
        holder.position.set((i + 0.5) * (FIELD_W / 5), RIM + 52 / PXB - 125 / PXB, 0.5);
        m.renderOrder = 14;
        holder.add(m);
        this.bowlGroup.add(holder);
        this.bowlHolders.push(holder);
      });
      const pg = new THREE.PlaneGeometry(90 / PXB, 330 / PXB), pm = spriteMat('bowl_pillar.png');
      for (let k = 0; k <= 5; k++) {
        const p = new THREE.Mesh(pg, pm);
        p.position.set(k * (FIELD_W / 5), -0.42 + 165 / PXB, 0.55);
        p.renderOrder = 15;
        this.bowlGroup.add(p);
        this.bowlPillars.push(p);
      }
      this.bowlGroup.visible = false;
      this.scene.add(this.bowlGroup);
    }

    // balls
    this.ballMat = new THREE.MeshStandardMaterial({ color: 0xf2f5fa, metalness: 1, roughness: 0.08 });
    this.fireMat = new THREE.ShaderMaterial({ vertexShader: S.meteorVert, fragmentShader: S.meteorFrag, toneMapped: false, uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 } } });
    this.arrowMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.arrowFrag, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 } } });
    {
      const plain = this.ballMat.clone(), fire = this.fireMat.clone();
      fire.uniforms = this.fireMat.uniforms;
      for (const m of [plain, fire]) { m.transparent = true; m.depthTest = false; }
      const ball = new THREE.Mesh(this.ballGeo, plain);
      ball.renderOrder = 12;
      const sprite = (o: number) => {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false }));
        sp.renderOrder = o;
        return sp;
      };
      const glow = sprite(11), halo = sprite(13);
      this.scene.add(glow, ball, halo);
      this.loaded = { ball, glow, halo, plain, fire };
    }

    // guide
    this.guideGeo = new THREE.BufferGeometry();
    this.guideGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(600 * 3), 3));
    this.guideGeo.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(600), 1));
    this.guideMat = new THREE.ShaderMaterial({ vertexShader: S.guideVert, fragmentShader: S.guideFrag, transparent: true, depthWrite: false, uniforms: { uScale: { value: 1 }, uColor: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 } } });
    this.guide = new THREE.Points(this.guideGeo, this.guideMat);
    this.guide.renderOrder = 3;
    this.guide.frustumCulled = false;
    this.guide.position.z = 2;
    this.scene.add(this.guide);
    {
      const N = PATH_MAX;
      this.pathGeo = new THREE.BufferGeometry();
      this.pathGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
      this.pathGeo.setAttribute('aSide', new THREE.BufferAttribute(new Float32Array(N * 2).map((_, i) => (i % 2 ? 1 : -1)), 1));
      this.pathGeo.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(N * 2), 1));
      this.pathGeo.setAttribute('aDist', new THREE.BufferAttribute(new Float32Array(N * 2), 1));
      this.pathGeo.setAttribute('aAlong', new THREE.BufferAttribute(new Float32Array(N * 2), 1));
      const idx: number[] = [];
      for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      this.pathGeo.setIndex(idx);
      const mat = new THREE.ShaderMaterial({ vertexShader: S.pathVert, fragmentShader: S.pathFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } } });
      this.pathMat = mat;
      this.pathMesh = new THREE.Mesh(this.pathGeo, mat);
      this.pathMesh.renderOrder = 3;
      this.pathMesh.frustumCulled = false;
      this.pathMesh.position.z = 2;
      this.pathMesh.visible = false;
      this.scene.add(this.pathMesh);
    }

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
    this.pMat = new THREE.ShaderMaterial({ vertexShader: S.particleVert, fragmentShader: S.particleFrag, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 1 } } });
    const points = new THREE.Points(this.pGeo, this.pMat);
    points.frustumCulled = false;
    points.renderOrder = 20;
    this.scene.add(points);

    // post processing
    // The scene is drawn into the composer's own render targets, where the canvas' built-in
    // antialiasing does not apply, so the targets themselves are multisampled (MSAA).
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.4, 1.0);
    this.composer.addPass(this.bloom);
    this.post = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null }, uTime: { value: 0 }, uShock: { value: this.shock }, uAberr: { value: 0 },
        uVignette: { value: 0.6 }, uFever: { value: 0 }, uSlow: { value: 0 }, uAspect: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: S.postFrag,
    });
    this.composer.addPass(this.post);
    this.composer.addPass(new OutputPass());

    this.applySettings(settings);
    this.resize();
  }

  private tex(url: string) {
    let t = this.texCache.get(url);
    if (!t) {
      t = this.texLoader.load(url);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.texCache.set(url, t);
    }
    return t;
  }

  applySettings(s: Settings) {
    this.settings = s;
    this.bloom.enabled = s.bloom && s.quality !== 'low';
    this.bloom.strength = s.quality === 'high' ? 0.6 : 0.45;
    this.resScale = 1;
    this.perf = { sum: 0, n: 0, holdUntil: 0, upFailed: false, lastUp: 0 };
    this.resize();
  }

  /** Render resolution: the device pixel ratio, capped by quality and by a pixel budget
   *  (a big high-density tablet screen in fullscreen is 4+ megapixels), times the adaptive scale. */
  private applyResolution(w: number, h: number) {
    const s = this.settings;
    const cap = s.quality === 'high' ? 2 : s.quality === 'medium' ? 1.5 : 1;
    const budget = s.quality === 'high' ? 3.2e6 : s.quality === 'medium' ? 2e6 : 1.1e6;
    let dpr = Math.min(window.devicePixelRatio || 1, cap, Math.sqrt(budget / Math.max(1, w * h)));
    dpr = Math.max(0.5, dpr * this.resScale);
    this.renderer.setPixelRatio(dpr);
    // anti-aliasing: 4x MSAA on the scene targets (off on low quality, or once the adaptive
    // scale had to step down a lot, to spare weak GPUs)
    const samples = s.antialias !== false && s.quality !== 'low' && this.resScale > 0.7 ? 4 : 0;
    for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (t.samples !== samples) { t.samples = samples; t.dispose(); }
    }
  }

  /** Adaptive resolution: frames that take too long lower the render scale; a device that
   *  keeps up again gets one careful step back up. */
  private resScale = 1;
  private perf = { sum: 0, n: 0, holdUntil: 0, upFailed: false, lastUp: 0 };
  adapt(ms: number, targetMs = 1000 / 60) {
    const P = this.perf, now = performance.now();
    if (ms > 1000 || now < P.holdUntil || (window as { __fixedRes?: boolean }).__fixedRes) return; // hidden tab or just resized
    P.sum += Math.min(ms, 100); P.n++; // a single hitch (loading, GC) must not count for much
    if (P.n < 60 && P.sum < 1500) return;
    const avg = P.sum / P.n;
    P.sum = 0; P.n = 0;
    // too slow: under ~50 FPS, or clearly under a lower frame rate limit (30 FPS)
    const slow = Math.max(20, targetMs * 1.2), fine = Math.max(17.4, targetMs * 1.05);
    if (avg > slow && this.resScale > 0.5) {
      if (now - P.lastUp < 6000) P.upFailed = true; // the last step up was too much
      this.resScale = Math.max(0.5, this.resScale * 0.8);
      this.resize();
      P.holdUntil = now + 1500;
    } else if (avg < fine && this.resScale < 1 && !P.upFailed && now - P.lastUp > 15000) {
      this.resScale = Math.min(1, this.resScale * 1.15);
      P.lastUp = now;
      this.resize();
      P.holdUntil = now + 1500;
    }
  }

  /** Set up level visuals (theme + peg meshes). */
  setLevel(level: LevelDef, game: Game) {
    this.setTheme(level);
    this.game = game;
    this.paintExposureTarget = 0.92;
    this.buildPegMeshes(game);
  }

  /** Apply a level's backdrop/theme only (used for menus); clears gameplay objects. */
  setTheme(level: LevelDef) {
    this.game = null;
    for (const m of [this.roundMesh, this.shadowMesh, this.haloMesh, this.roundBezel, this.shieldMesh, ...this.brickGroups.flatMap((b) => [b.gem, b.bezel])]) if (m) m.count = 0;
    for (const b of this.bossViews) b.mesh.visible = b.shadow.visible = b.shield.visible = false;
    const t = level.theme;
    this.setBackdrop(t.bg, t.accent);
    const u = this.bgMat.uniforms;
    (u.uAccent.value as THREE.Color).setRGB(...t.accent);
    u.uVariant.value = t.variant;
    this.accent.setRGB(...t.accent);
    this.fever = this.feverTarget = 0;
    this.bowls.visible = this.bowlGroup.visible = false;
    this.bowlsMat.uniforms.uHit.value = -1;
    this.bowlHitT = -1;
    this.zoom = this.zoomTarget = 1;
    this.particles.length = 0;
    this.seenLinks = new WeakSet();
    this.shake = 0;
    this.focus.copy(this.baseCenter);
    this.focusTarget.copy(this.baseCenter);
  }

  /** Show a painting full-screen (menus use the title painting, levels their own). */
  setBackdrop(name: string, accent: [number, number, number] = [1, 0.85, 0.6], exposure = 0.66) {
    const map = this.tex(`${BASE}bg/${name}.webp`);
    this.paintMat.uniforms.uMap.value = map;
    const tint = this.paintMat.uniforms.uTint.value as THREE.Color;
    const m = Math.max(...accent, 0.01);
    tint.setRGB(0.625 * (0.5 + 0.5 * accent[0] / m), 0.625 * (0.5 + 0.5 * accent[1] / m), 0.625 * (0.5 + 0.5 * accent[2] / m));
    this.paintExposureTarget = exposure;
  }
  /** Menu backdrop with no level loaded. */
  showMenu() {
    this.game = null;
    for (const b of this.bossViews) b.mesh.visible = b.shadow.visible = b.shield.visible = false;
    for (const m of [this.roundMesh, this.shadowMesh, this.haloMesh, this.roundBezel, this.shieldMesh, ...this.brickGroups.flatMap((b) => [b.gem, b.bezel])]) if (m) m.count = 0;
    this.setBackdrop('menu', [1, 0.9, 0.75], 0.72);
    this.bgMat.uniforms.uVariant.value = 0;
    (this.bgMat.uniforms.uAccent.value as THREE.Color).setRGB(1, 0.85, 0.6);
    this.fever = this.feverTarget = 0;
    this.particles.length = 0;
  }

  private buildPegMeshes(game: Game) {
    for (const m of [this.roundMesh, this.shadowMesh, this.haloMesh, this.roundBezel, this.shieldMesh, ...this.brickGroups.flatMap((b) => [b.gem, b.bezel])]) {
      if (m) { this.scene.remove(m); m.geometry.dispose(); }
    }
    this.shieldMesh = null;
    this.brickGroups = [];
    this.roundPegs = game.pegs.filter((p) => p.def.shape === 'round' && !p.def.boss);
    const nR = Math.max(1, this.roundPegs.length);
    const mkAttrs = (geo: THREE.BufferGeometry, n: number) => {
      geo.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aMark', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
      return geo;
    };
    const add = (m: THREE.InstancedMesh, count: number) => {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.count = count;
      this.scene.add(m);
      return m;
    };
    const kindAttr = (geo: THREE.BufferGeometry, list: Peg[]) => {
      geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(list.map((p) => KIND_INDEX[p.kind] ?? 0)), 1).setUsage(THREE.DynamicDrawUsage));
      return mkAttrs(geo, Math.max(1, list.length));
    };
    // round pegs: glossy gem sprites with a matching drop shadow underneath
    const D = PEG_R * 2 * 1.16;
    const rGeo = kindAttr(new THREE.PlaneGeometry(D, D), this.roundPegs);
    this.roundMesh = add(new THREE.InstancedMesh(rGeo, this.pegMatRound, nR), this.roundPegs.length);
    this.roundBezel = add(new THREE.InstancedMesh(rGeo, this.shadowMatRound, nR), this.roundPegs.length);
    this.roundMesh.renderOrder = 2;
    this.roundBezel.renderOrder = -4;

    // bricks: glossy pill sprites laid along a straight or curved strip
    const groups = new Map<string, Peg[]>();
    for (const p of game.pegs) {
      if (p.def.shape !== 'brick') continue;
      const key = `${(p.def.len ?? 0.8).toFixed(3)}|${(p.def.bend ?? 0).toFixed(3)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(p);
    }
    for (const list of groups.values()) {
      const len = list[0].def.len ?? 0.8, bend = list[0].def.bend ?? 0;
      const geo = kindAttr(brickStrip(len * 1.06, bend, BRICK_T * 1.22, 0.215), list);
      const g = { gem: add(new THREE.InstancedMesh(geo, this.pegMatBrick, list.length), list.length), bezel: add(new THREE.InstancedMesh(geo, this.shadowMatBrick, list.length), list.length), pegs: list };
      g.gem.renderOrder = 2;
      g.bezel.renderOrder = -4;
      this.brickGroups.push(g);
    }

    // any round peg can come to wear a shield (a curse, an ice peg, a raging boss)
    this.shieldPegs = game.pegs.filter((p) => p.def.shape === 'round' && !p.def.boss);
    if (this.shieldPegs.length) {
      this.shieldMesh = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(PEG_R * 3.1, PEG_R * 3.1), this.shieldMat, this.shieldPegs.length), this.shieldPegs.length);
      this.shieldMesh.renderOrder = 4;
    }

    this.buildBoss(game);
    const all = Math.max(1, game.pegs.length);
    this.haloMesh = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), all), game.pegs.length);
    this.haloMesh.renderOrder = 5;
    game.pegs.forEach((_, i) => this.haloMesh!.setColorAt(i, new THREE.Color()));
  }

  /** Extra room (field units) the view keeps above the field, for HUD rows a level adds there (boss bars). */
  topExtra = { port: 0, land: 0 };
  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.applyResolution(w, h);
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    const aspect = w / h;
    this.portrait = aspect < 1.05;
    const up = this.portrait ? this.topExtra.port : this.topExtra.land;
    const req = this.portrait ? { x0: -0.6, x1: FIELD_W + 0.6, y0: -6.2, y1: FIELD_H + 7.8 + up } : { x0: -5.4, x1: FIELD_W + 5.4, y0: -0.9, y1: FIELD_H + 2.6 + up };
    let vw = req.x1 - req.x0, vh = req.y1 - req.y0;
    if (vw / vh > aspect) vh = vw / aspect; else vw = vh * aspect;
    this.viewW = vw; this.viewH = vh;
    this.baseCenter.set((req.x0 + req.x1) / 2, (req.y0 + req.y1) / 2);
    const scale = w / vw;
    const toScreen = (x: number, y: number) => ({ x: (x - (this.baseCenter.x - vw / 2)) * scale, y: (this.baseCenter.y + vh / 2 - y) * scale });
    const tl = toScreen(0, FIELD_H);
    this.fieldRect = { x: tl.x, y: tl.y, w: FIELD_W * scale, h: FIELD_H * scale, scale };
    const pr = this.renderer.getPixelRatio();
    this.pMat.uniforms.uScale.value = scale * pr;
    this.guideMat.uniforms.uScale.value = scale * pr;
    (this.post.uniforms.uAspect.value as THREE.Vector2).set(aspect, 1);
    this.bloom.resolution.set(w * pr * 0.5, h * pr * 0.5);
  }

  /** Field point to screen in the resting view (no zoom, shake or follow), from the latest resize: for the HUD's
   *  layout, which runs right after a resize, before the camera has caught up with the new size. */
  fieldToScreen(x: number, y: number) {
    const f = this.fieldRect;
    return { x: f.x + x * f.scale, y: f.y + (FIELD_H - y) * f.scale };
  }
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
  cannonKick() { this.kick = 1; this.heroAttack = 0; }

  private setHero(id: string) {
    if (id === this.heroId) return;
    this.heroId = id;
    this.heroAnim = HERO_ANIM[id] ?? null;
    const t = this.texLoader.load(`${BASE}heroes/${id}_anim.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    this.heroMat.map?.dispose();
    this.heroMat.map = t;
    this.heroMat.needsUpdate = true;
  }

  /** Picks the hero's animation frame and places it standing on the launcher hub. */
  private updateHero(dt: number, aim: number) {
    this.heroMesh.visible = SHOW_HERO;
    if (!SHOW_HERO) return;
    const a = this.heroAnim, tex = this.heroMat.map;
    if (!a || !tex) return;
    this.heroT += dt;
    let r: number[];
    if (this.heroAttack >= 0) {
      this.heroAttack += dt;
      const f = Math.floor(this.heroAttack * 16);
      if (f >= a.attack.length) { this.heroAttack = -1; r = a.idle[0]; }
      else r = a.attack[f];
    } else {
      const n = a.idle.length, f = Math.floor(this.heroT * 7) % (n * 2 - 2 || 1);
      r = a.idle[f < n ? f : n * 2 - 2 - f]; // ping-pong idle loop
    }
    if (aim < -0.2) this.heroFacing = -1; else if (aim > 0.2) this.heroFacing = 1;
    const k = 1.8 / a.px; // atlas px -> launcher units (idle frame 1.8 units tall)
    const [x, y, w, h] = r;
    tex.repeat.set(w / a.w, h / a.h);
    tex.offset.set(x / a.w, 1 - (y + h) / a.h);
    const flip = this.heroFacing;
    this.heroMesh.scale.set(w * k * flip, h * k, 1);
    // bottom-left registered frames: put the feet anchor on the hub's top edge
    const left = -a.anchor * k;
    this.heroMesh.position.set(flip * (left + (w * k) / 2), 0.3 + (h * k) / 2 + Math.sin(this.heroT * 2.2) * 0.03, -0.1);
  }
  bucketFlash() { this.bucketGlow = 1.5; }

  /** Ball resting in the muzzle while aiming; shows which hero power this shot carries. */
  private updateLoadedBall(g: Game, t: number) {
    const L = this.loaded;
    const show = g.state === 'aim' && g.ballsLeft > 0;
    L.ball.visible = L.glow.visible = L.halo.visible = show;
    if (!show) return;
    const p = g.launchPos();
    const power = g.powerCharges > 0 ? g.chargePower : null;
    L.ball.position.set(p.x, p.y, 1.3);
    L.glow.position.set(p.x, p.y, 1.2);
    L.halo.position.set(p.x, p.y, 1.4);
    L.ball.rotation.z = t * 2;
    const gm = L.glow.material as THREE.SpriteMaterial, hm = L.halo.material as THREE.SpriteMaterial;
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    L.ball.material = power === 'emberball' ? L.fire : L.plain;
    L.ball.scale.setScalar(power === 'emberball' ? 1.6 : 1);
    L.halo.visible = !!power;
    const style: Record<string, [string, number]> = { emberball: ['#ff6a10', 4.4], farsight: ['#7fd8ff', 2.4], lilypad: ['#6ef0b0', 2.4], vinechain: ['#9aff6a', 2.4], arrow: ['#d8ff8a', 2.4] };
    const [col, size] = power && style[power] ? style[power] : ['#fff0c0', 1.0];
    gm.color.set(col); gm.opacity = power ? 0.75 + pulse * 0.25 : 0.35;
    L.glow.scale.setScalar(size * (power ? 1 + pulse * 0.12 : 1));
    hm.color.set(col); hm.opacity = 0.35 + pulse * 0.25;
    L.halo.scale.setScalar(size * 0.55);
    if (!power || (power !== 'emberball' && Math.random() > 0.7)) return;
    if (power === 'emberball') {
      this.emit(p.x, p.y, 3, Math.random() < 0.5 ? '#ff7a1a' : '#ffd040', { speed: 0.7, life: 0.55, size: 0.5, grav: -3, drag: 2, shape: 0, grow: -0.5 });
      if (Math.random() < 0.3) this.emit(p.x, p.y, 1, '#ffe080', { speed: 1.6, life: 0.45, size: 0.14, grav: 2, shape: 1 });
    } else if (power === 'farsight') this.emit(p.x, p.y, 1, '#bfeaff', { speed: 1.1, life: 0.6, size: 0.18, grav: 0, drag: 2, shape: 1 });
    else if (power === 'lilypad') this.emit(p.x, p.y, 1, '#a8ffe0', { speed: 0.6, life: 0.8, size: 0.2, grav: -1.2, drag: 1.5, shape: 0 });
    else if (power === 'vinechain') this.emit(p.x, p.y, 1, '#b6ff8a', { speed: 0.9, life: 0.7, size: 0.2, grav: 0.8, drag: 2, shape: 1 });
    else if (power === 'arrow') this.emit(p.x, p.y, 1, '#e8ffb0', { speed: 1.4, life: 0.5, size: 0.16, grav: 0, drag: 3, shape: 1 });
  }
  /** Piercing Arrow: an arrow shoots from (ax, ay) to (bx, by), starting at game time t0. */
  private spawnArrow(ax: number, ay: number, bx: number, by: number, t0: number) {
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), this.arrowMat);
    mesh.renderOrder = 20; mesh.frustumCulled = false;
    mesh.rotation.z = Math.atan2(by - ay, bx - ax);
    this.scene.add(mesh);
    this.arrows.push({ mesh, ax, ay, dx: (bx - ax) / len, dy: (by - ay) / len, len, t0, sparked: 0 });
    // the bow twangs: a ring of green sparks where the ball touched
    this.emit(ax, ay, 22, '#d8ff9a', { speed: 4, life: 0.4, size: 0.18, grav: 0, drag: 4, shape: 1 });
    this.emit(ax, ay, 1, '#ffffff', { speed: 0, life: 0.18, size: 1.6, grav: 0, shape: 0 });
  }
  private updateArrows(g: Game) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      // flies as fast as the pegs it lights go off (see Game.arrowFrom), then fades at the wall
      const age = g.time - a.t0, dist = Math.min(a.len, age * ARROW_SPEED);
      const fade = age * ARROW_SPEED > a.len ? 1 - (age - a.len / ARROW_SPEED) / 0.18 : 1;
      if (fade <= 0) { this.scene.remove(a.mesh); a.mesh.geometry.dispose(); this.arrows.splice(i, 1); continue; }
      const hx = a.ax + a.dx * dist, hy = a.ay + a.dy * dist;
      a.mesh.position.set(hx - a.dx * 1.15, hy - a.dy * 1.15, 1.2);
      this.arrowMat.uniforms.uAlpha.value = fade;
      // a streak of sparks left in the air behind the arrow
      while (a.sparked < dist) {
        const f = a.sparked;
        this.emit(a.ax + a.dx * f, a.ay + a.dy * f, 1, '#d8ff9a', { speed: 0.35, life: 0.45, size: 0.2, grav: 0, shape: 1 });
        a.sparked += 0.3;
      }
      if (dist >= a.len && fade === 1) this.emit(hx, hy, 14, '#eaffb8', { speed: 3, life: 0.4, size: 0.16, grav: 0, drag: 3, shape: 1 });
    }
  }
  /** Shadow Step: the ball sinks into a rift at (x0, y0) and drops out of another at (x1, y1). */
  shadowStep(x0: number, y0: number, x1: number, y1: number) {
    const mk = (x: number, y: number, out: boolean) => {
      const mat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.portalFrag, transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
        uniforms: { uTime: { value: 0 }, uOpen: { value: 0 }, uAlpha: { value: 1 }, uDir: { value: out ? -1 : 1 } } });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), mat);
      mesh.renderOrder = out ? 3 : 14; mesh.position.set(x, y, out ? 0.3 : 1.0);
      this.scene.add(mesh);
      this.portals.push({ mesh, mat, t0: this.time, x, y, out });
    };
    mk(x0, y0, false);
    mk(x1, y1, true);
    // sucked in at the bottom ...
    for (let k = 0; k < 26; k++) {
      const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 0.8;
      this.emit(x0 + Math.cos(a) * r, y0 + Math.sin(a) * r * 0.5, 1, '#a07aff', { speed: r * 2.4, dir: a + Math.PI, spread: 0.2, life: 0.4, size: 0.3, grav: 0, drag: 0, shape: 0 });
    }
    // ... and burst out at the top
    this.emit(x1, y1, 46, '#c8a8ff', { speed: 4.5, life: 0.8, size: 0.32, grav: 1.5, drag: 1.5 });
    this.emit(x1, y1, 16, '#ffffff', { speed: 6, life: 0.35, size: 0.16, grav: 0, drag: 2, shape: 1 });
    this.shockwave(x1, y1, 0.6);
    this.shadowFx = 1;
  }
  private updatePortals(t: number) {
    for (let i = this.portals.length - 1; i >= 0; i--) {
      const p = this.portals[i], age = t - p.t0, life = 0.95;
      if (age > life) { this.scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mat.dispose(); this.portals.splice(i, 1); continue; }
      const open = Math.min(1, age / 0.14), close = Math.max(0, (age - (life - 0.35)) / 0.35);
      const e = 1 - Math.pow(1 - open, 3);
      p.mat.uniforms.uOpen.value = e * (1 - close * close) * (1 + 0.05 * Math.sin(t * 20));
      p.mat.uniforms.uAlpha.value = 1 - close;
      p.mat.uniforms.uTime.value = t;
      // the rifts breathe dark violet sparks
      if (Math.random() < 0.7 && close < 0.5) {
        const a = Math.random() * Math.PI * 2;
        this.emit(p.x + Math.cos(a) * 0.9, p.y + Math.sin(a) * 0.45, 1, '#b48cff', { speed: 0.8, dir: p.out ? a : a + Math.PI, spread: 0.3, life: 0.4, size: 0.2, grav: 0, shape: 1 });
      }
    }
  }
  setSlowMo(on: boolean, x: number, y: number) {
    this.zoomTarget = on ? 3.4 : 1;
    this.focusTarget.set(on ? x : this.baseCenter.x, on ? y : this.baseCenter.y);
  }
  setFever(on: boolean, bowls = true) {
    this.feverTarget = on ? 1 : 0;
    if (on && bowls && !this.bowls.visible) this.bowlsIn = 0;
    this.bowls.visible = this.bowlGroup.visible = on && bowls;
  }
  feverBowlHit(i: number) { this.bowlsMat.uniforms.uHit.value = i; this.bowlHitT = 0; }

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

  firework(x: number, y: number, big = false) {
    const hues = ['#ff5a5a', '#ffd84a', '#5affb0', '#5ab0ff', '#d75aff', '#ff9a3a', '#ffffff'];
    const c = hues[Math.floor(Math.random() * hues.length)];
    const c2 = hues[Math.floor(Math.random() * hues.length)];
    const k = big ? 1.35 : 1;
    this.emit(x, y, 90 * k, c, { speed: 7.5 * k, life: 1.7, size: big ? 0.42 : 0.32, grav: 2.6, drag: 1.5, shape: 1 });
    this.emit(x, y, 45 * k, c2, { speed: 4.5 * k, life: 1.4, size: big ? 0.32 : 0.24, grav: 2.6, drag: 1.5, shape: 0 });
    if (big) this.emit(x, y, 6, c, { speed: 0.5, life: 0.35, size: 1.6, grav: 0, drag: 4 });
    // glitter that hangs and drifts down
    this.emit(x, y, 26 * k, '#fff6d0', { speed: 5 * k, life: 2.6, size: 0.14, grav: 1.2, drag: 2.4, shape: 1 });
    this.emit(x, y, 16, '#ffffff', { speed: 2.5, life: 0.5, size: 0.55, grav: 0, drag: 3 });
  }

  // ---------- frame ----------
  /** Extreme Fever rainbow trail for ball `i`: the last 0.4 s of its flight as a tapering ribbon
   *  whose colours cycle along it (null clears and hides it). */
  private updateTrail(i: number, p: { x: number; y: number } | null, t: number) {
    const MAX = 64;
    if (!this.trailMat) {
      this.trailMat = new THREE.ShaderMaterial({ vertexShader: S.trailVert, fragmentShader: S.trailFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } } });
    }
    while (this.trails.length <= i) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 2 * 3), 3));
      geo.setAttribute('aSide', new THREE.BufferAttribute(new Float32Array(MAX * 2).map((_, k) => (k % 2 ? 1 : -1)), 1));
      geo.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(MAX * 2), 1));
      const idx: number[] = [];
      for (let k = 0; k < MAX - 1; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, this.trailMat);
      mesh.renderOrder = 4; mesh.frustumCulled = false; mesh.position.z = 0.5; mesh.visible = false;
      this.scene.add(mesh);
      this.trails.push({ mesh, geo, hist: [] });
    }
    const tr = this.trails[i];
    if (!p) { tr.hist.length = 0; tr.mesh.visible = false; return; }
    const h = tr.hist;
    // a jump (shadow step, a new ball in this slot) starts a fresh trail
    if (h.length && Math.hypot(h[0].x - p.x, h[0].y - p.y) > 2) h.length = 0;
    if (!h.length || Math.hypot(h[0].x - p.x, h[0].y - p.y) > 0.02) h.unshift({ x: p.x, y: p.y, t });
    else h[0].t = t;
    while (h.length > MAX || (h.length > 1 && t - h[h.length - 1].t > 0.4)) h.pop();
    tr.mesh.visible = h.length > 1;
    if (h.length < 2) return;
    this.trailMat.uniforms.uTime.value = t;
    const pos = tr.geo.getAttribute('position') as THREE.BufferAttribute, at = tr.geo.getAttribute('aT') as THREE.BufferAttribute;
    const n = h.length;
    for (let k = 0; k < n; k++) {
      const a = h[Math.max(0, k - 1)], b = h[Math.min(n - 1, k + 1)];
      let tx = b.x - a.x, ty = b.y - a.y;
      const l = Math.hypot(tx, ty) || 1;
      tx /= l; ty /= l;
      const f = k / (n - 1), w = BALL_R * 0.85 * Math.pow(1 - f, 0.6);
      pos.setXYZ(k * 2, h[k].x + ty * w, h[k].y - tx * w, 0);
      pos.setXYZ(k * 2 + 1, h[k].x - ty * w, h[k].y + tx * w, 0);
      at.setX(k * 2, f); at.setX(k * 2 + 1, f);
    }
    tr.geo.setDrawRange(0, (n - 1) * 6);
    pos.needsUpdate = true;
    at.needsUpdate = true;
  }

  /** Far Sight path: a ribbon of constant width along the predicted path (null hides it). */
  private updatePath(pts: { x: number; y: number }[] | null) {
    this.pathMesh.visible = !!pts && pts.length > 1;
    if (!pts || pts.length < 2) return;
    // every 2nd simulation sample is smooth enough (the path is sampled at 120 Hz)
    const src: { x: number; y: number }[] = [];
    // (points closer than 0.03 are dropped: their direction would be noise and could look like a bounce)
    const add = (q: { x: number; y: number }) => {
      const l = src[src.length - 1];
      if (!l || Math.hypot(q.x - l.x, q.y - l.y) > 0.03) src.push(q);
    };
    for (let i = 0; i < pts.length; i += 2) add(pts[i]);
    add(pts[pts.length - 1]);
    let m = Math.min(src.length, PATH_MAX - 2);
    // the path stops at the last contact; a bounce in its very last step would leave a stub
    if (m >= 3) {
      const [a, b, c] = [src[m - 3], src[m - 2], src[m - 1]];
      const ux = b.x - a.x, uy = b.y - a.y, wx = c.x - b.x, wy = c.y - b.y;
      if (ux * wx + uy * wy < 0.7 * Math.hypot(ux, uy) * Math.hypot(wx, wy)) m--;
    }
    const pos = this.pathGeo.getAttribute('position') as THREE.BufferAttribute;
    const at = this.pathGeo.getAttribute('aT') as THREE.BufferAttribute;
    const ad = this.pathGeo.getAttribute('aDist') as THREE.BufferAttribute;
    const al = this.pathGeo.getAttribute('aAlong') as THREE.BufferAttribute;
    // half width in field units, glow included (the ball's radius is 0.19); the core is much thinner
    const W = 0.4;
    let dist = 0, v = 0;
    // `along` > 0 marks the rounded end cap: the shader measures the distance from the end point
    const put = (x: number, y: number, nx: number, ny: number, k: number, t: number, along = 0) => {
      if (v >= PATH_MAX) return;
      pos.setXYZ(v * 2, x - nx * W * k, y - ny * W * k, 0);
      pos.setXYZ(v * 2 + 1, x + nx * W * k, y + ny * W * k, 0);
      at.setX(v * 2, t); at.setX(v * 2 + 1, t);
      ad.setX(v * 2, dist); ad.setX(v * 2 + 1, dist);
      al.setX(v * 2, along); al.setX(v * 2 + 1, along);
      v++;
    };
    for (let i = 0; i < m; i++) {
      const p = src[i];
      if (i > 0) dist += Math.hypot(p.x - src[i - 1].x, p.y - src[i - 1].y);
      // mitred join: the normal of the bisector, stretched so the band keeps its width at a bounce
      const a = src[Math.max(0, i - 1)], b = src[Math.min(m - 1, i + 1)];
      let d0x = p.x - a.x, d0y = p.y - a.y, d1x = b.x - p.x, d1y = b.y - p.y;
      const l0 = Math.hypot(d0x, d0y), l1 = Math.hypot(d1x, d1y);
      if (l0 < 1e-6) { d0x = d1x; d0y = d1y; } else { d0x /= l0; d0y /= l0; }
      if (l1 < 1e-6) { d1x = d0x; d1y = d0y; } else { d1x /= l1; d1y /= l1; }
      const t = i / (m - 1);
      if (i === m - 1 && i > 0) {
        // the end: a round cap one half width beyond the last point
        put(p.x, p.y, -d0y, d0x, 1, t);
        put(p.x + d0x * W, p.y + d0y * W, -d0y, d0x, 1, t, 1);
        continue;
      }
      if (d0x * d1x + d0y * d1y < 0.7) {
        // a bounce: a round join, the band's cross-section swung around the bounce point in
        // small steps (a mitre would shoot out a long spike)
        const n0x = -d0y, n0y = d0x, n1x = -d1y, n1y = d1x;
        const turn = Math.atan2(n0x * n1y - n0y * n1x, n0x * n1x + n0y * n1y);
        const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.2));
        for (let k = 0; k <= steps; k++) {
          const ang = (turn * k) / steps, c = Math.cos(ang), sn = Math.sin(ang);
          put(p.x, p.y, n0x * c - n0y * sn, n0x * sn + n0y * c, 1, t);
        }
        continue;
      }
      let nx = -(d0y + d1y), ny = d0x + d1x;
      const nl = Math.hypot(nx, ny);
      nx /= nl; ny /= nl;
      put(p.x, p.y, nx, ny, Math.min(1.4, 1 / Math.max(0.5, nx * -d0y + ny * d0x)), t);
    }
    this.pathGeo.setDrawRange(0, Math.max(0, v - 1) * 6);
    pos.needsUpdate = true;
    at.needsUpdate = true;
    ad.needsUpdate = true;
    al.needsUpdate = true;
  }

  render(dt: number, opts: { aiming: boolean; guide: { x: number; y: number }[]; guideExtended: boolean; guideHits?: { x: number; y: number }[] }) {
    this.time += dt;
    const g = this.game;
    const t = this.time;

    // camera
    // after the winning hit the camera stays close and rides along with the ball down to the fever buckets
    const follow = !!g && g.feverActive && g.balls.length > 0 && !g.slowMoActive;
    if (follow) this.zoomTarget = 2.1;
    else if (this.feverFollow) this.zoomTarget = 1;
    this.feverFollow = follow;
    this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * (follow ? 2.5 : 4));
    if (follow) {
      const b = g!.ballDrawPos(g!.balls[0]);
      const hw = this.viewW / 2 / this.zoomTarget, hh = this.viewH / 2 / this.zoomTarget;
      const cx = hw * 2 >= FIELD_W ? FIELD_W / 2 : Math.max(hw - 0.4, Math.min(FIELD_W - hw + 0.4, b.x));
      const cy = Math.max(-1.6 + hh, Math.min(FIELD_H - hh + 0.4, b.y - 0.6));
      this.focusTarget.set(cx, cy);
    } else if (this.zoomTarget === 1) this.focusTarget.copy(this.baseCenter);
    else if (g?.slowMoActive && g.balls.length && g.slowMoTarget) {
      // follow the ball closely as it closes in on the last orange peg
      const b = g.ballDrawPos(g.balls[0]), pg = g.slowMoTarget;
      this.focusTarget.set(b.x * 0.7 + pg.x * 0.3, b.y * 0.7 + pg.y * 0.3);
    }
    this.focus.lerp(this.focusTarget, Math.min(1, dt * 4));
    let fx = this.focus.x, fy = this.focus.y;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * this.shake * 0.35;
    fx += (Math.random() - 0.5) * sh;
    fy += (Math.random() - 0.5) * sh;
    const hw = this.viewW / 2 / this.zoom, hh = this.viewH / 2 / this.zoom;
    this.camera.left = fx - hw; this.camera.right = fx + hw; this.camera.top = fy + hh; this.camera.bottom = fy - hh;
    this.camera.updateProjectionMatrix();

    // painted backdrop: cover-fit the base view, drift slowly, follow the camera at a reduced rate
    const aim = g ? g.aimAngle : 0;
    this.parallax += (aim - this.parallax) * Math.min(1, dt * 2);
    const pm = this.paintMesh;
    pm.position.set(fx, fy, -40);
    pm.scale.set(hw * 2, hh * 2, 1);
    const pu0 = this.paintMat.uniforms;
    const map = pu0.uMap.value as THREE.Texture | null;
    const img = map?.image as { width?: number; height?: number } | undefined;
    if (img?.width && img.height) this.paintAspect = img.width / img.height;
    const viewAspect = this.viewW / this.viewH;
    const margin = 1.1;
    let uw: number, uh: number;
    if (viewAspect > this.paintAspect) { uw = 1 / margin; uh = this.paintAspect / viewAspect / margin; }
    else { uh = 1 / margin; uw = viewAspect / this.paintAspect / margin; }
    const zb = 1 + (this.zoom - 1) * 0.35;
    const slackX = (1 - uw) / 2, slackY = (1 - uh) / 2;
    const cx = 0.5 + Math.sin(t * 0.021) * slackX * 0.55 - this.parallax * slackX * 0.3 + ((fx - this.baseCenter.x) / this.viewW) * uw * 0.35;
    const cy = 0.5 + Math.sin(t * 0.017 + 1.3) * slackY * 0.5 + ((fy - this.baseCenter.y) / this.viewH) * uh * 0.35;
    (pu0.uUvRect.value as THREE.Vector4).set(cx, cy, uw / zb, uh / zb);
    (pu0.uCam.value as THREE.Vector4).set(fx - hw, fy - hh, fx + hw, fy + hh);
    (pu0.uField.value as THREE.Vector4).set(0, 0, g ? FIELD_W : 0, g ? FIELD_H + 0.6 : 0);
    this.paintExposure += (this.paintExposureTarget - this.paintExposure) * Math.min(1, dt * 3);
    pu0.uExposure.value = this.paintExposure;
    pu0.uTime.value = t;
    pu0.uFever.value = this.fever;
    this.bgMesh.position.set(fx, fy, -30);
    this.bgMesh.scale.set(hw * 2 + 1, hh * 2 + 1, 1);
    const bu = this.bgMat.uniforms;
    bu.uTime.value = t;
    (bu.uBounds.value as THREE.Vector4).set(fx - hw, fy - hh, fx + hw, fy + hh);
    this.fever += (this.feverTarget - this.fever) * Math.min(1, dt * 2);
    bu.uFever.value = this.fever;
    this.panelMat.uniforms.uTime.value = t;
    this.panelMat.uniforms.uFever.value = this.fever;

    for (const m of [this.lilyMat, this.bowlsMat, this.guideMat, this.pathMat, this.fireMat, this.arrowMat]) m.uniforms.uTime.value = t;
    this.bowlsMat.uniforms.uAlpha.value = this.fever;
    if (this.bowlGroup.visible) {
      // bowls rise into place one after another, then bob gently; the hit bowl jumps and glows
      this.bowlsIn += dt;
      if (this.bowlHitT >= 0) this.bowlHitT += dt;
      const hit = this.bowlsMat.uniforms.uHit.value as number;
      this.bowlHolders.forEach((b, i) => {
        const k = Math.min(1, Math.max(0, (this.bowlsIn - Math.abs(i - 2) * 0.12) / 0.55));
        const back = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2); // ease-out-back
        let y = (1 - back) * -2.6 + Math.sin(t * 2.2 + i * 1.3) * 0.04, sc = 1;
        const mat = (b.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
        if (i === hit && this.bowlHitT >= 0) {
          const h = this.bowlHitT;
          y += Math.sin(Math.min(h * 9, Math.PI)) * 0.35;
          sc = 1 + 0.12 * Math.exp(-h * 3) * Math.abs(Math.sin(h * 14));
          mat.color.setScalar(1 + 0.9 * Math.exp(-h * 1.2) * (0.6 + 0.4 * Math.sin(h * 20)));
        } else mat.color.setScalar(i === 2 ? 1 + 0.12 * Math.sin(t * 4) : 1);
        b.position.y = 1.2 + 52 / (460 / 3.55) - 125 / (460 / 3.55) + y;
        b.scale.setScalar(sc);
      });
      this.bowlPillars.forEach((p, k) => {
        const kk = Math.min(1, Math.max(0, (this.bowlsIn - 0.25 - Math.abs(k - 2.5) * 0.08) / 0.45));
        p.scale.set(1, kk, 1);
        p.position.y = -0.42 + (165 / (460 / 3.55)) * kk;
      });
    }
    if (this.bowls.visible && this.fever > 0.5) {
      // motes of light drift up out of the chalices
      const BC = ['#5fe0ff', '#c88aff', '#ffd45a', '#c88aff', '#5fe0ff'];
      for (let i = 0; i < 5; i++) if (Math.random() < dt * (i === 2 ? 14 : 8)) {
        const bw = FIELD_W / 5, x = (i + 0.5) * bw + (Math.random() - 0.5) * (bw - 1.2);
        this.emit(x, 1.1, 1, BC[i], { speed: 0.6, life: 1.4, size: 0.22, grav: -1.6, drag: 0.5, shape: 1, dir: Math.PI / 2, spread: 0.5 });
      }
    }

    const inGame = !!g;
    this.cannonGroup.visible = this.frameGroup.visible = inGame;
    if (!g) { for (const f of this.flippers) f.visible = false; }
    if (!g) { this.bucket.visible = false; this.lily.visible = false; this.bowls.visible = this.bowlGroup.visible = false; for (const b of this.ballMeshes) { b.ball.visible = b.glow.visible = b.shadow.visible = false; } }
    if (g) this.renderGame(g, dt, t);

    this.kick = Math.max(0, this.kick - dt * 4);
    this.barrel.position.y = this.kick * 0.18;

    // guide
    const gp = this.guideGeo.getAttribute('position') as THREE.BufferAttribute;
    const gt = this.guideGeo.getAttribute('aT') as THREE.BufferAttribute;
    let n = 0;
    if (opts.aiming && opts.guide.length && !opts.guideExtended) {
      const len = opts.guide.length;
      for (let i = 0; i < len && n < 590; i += 6) {
        const p = opts.guide[i];
        gp.setXYZ(n, p.x, p.y, 0);
        gt.setX(n, i / len);
        n++;
      }
    }
    this.updatePath(opts.aiming && opts.guideExtended ? opts.guide : null);
    this.guideGeo.setDrawRange(0, n);
    gp.needsUpdate = true;
    gt.needsUpdate = true;
    (this.guideMat.uniforms.uColor.value as THREE.Color).set(opts.guideExtended ? '#b8f0ff' : '#ffffff');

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
      this.pPos[pi * 3] = p.x; this.pPos[pi * 3 + 1] = p.y; this.pPos[pi * 3 + 2] = 3;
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
    pu.uAberr.value = this.shake * 1.5 + this.fever * 0.4;

    this.composer.render(dt);
  }

  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private sc = new THREE.Vector3();
  private pos = new THREE.Vector3();
  private col = new THREE.Color();
  private zAxis = new THREE.Vector3(0, 0, 1);

  private renderGame(g: Game, dt: number, t: number) {
    const { m4, q, sc, pos, col, zAxis } = this;
    const hidden = (p: Peg) => p.removed && p.removing <= 0;
    const popScale = (p: Peg) => {
      if (p.removed) return p.removing * (1 + (1 - p.removing) * 0.6); // swell then vanish
      if (!p.lit) return 1;
      const k = Math.max(0, 1 - (g.time - p.litAt) * 5);
      return 1 + Math.sin(k * Math.PI) * 0.28;
    };
    const cb = this.settings.colorblind;
    const writeList = (mesh: THREE.InstancedMesh, bezel: THREE.InstancedMesh | null, list: Peg[], brick: boolean) => {
      const glow = mesh.geometry.getAttribute('aGlow') as THREE.InstancedBufferAttribute;
      const mark = mesh.geometry.getAttribute('aMark') as THREE.InstancedBufferAttribute;
      const kind = mesh.geometry.getAttribute('aKind') as THREE.InstancedBufferAttribute;
      list.forEach((p, i) => {
        const s = hidden(p) ? 0 : popScale(p);
        pos.set(p.x, p.y, -0.05);
        kind.setX(i, KIND_INDEX[p.kind] ?? 0);
        q.setFromAxisAngle(zAxis, brick ? p.angle : 0);
        sc.set(s, s, s);
        m4.compose(pos, q, sc);
        mesh.setMatrixAt(i, m4);
        if (bezel) {
          // drop shadow: same sprite, offset down-right
          pos.set(p.x + 0.07, p.y - 0.1, -0.2);
          m4.compose(pos, q, sc);
          bezel.setMatrixAt(i, m4);
        }
        const pulse = 0.85 + 0.15 * Math.sin(t * 8 + p.id);
        glow.setX(i, p.lit ? pulse * (p.removed ? 1.5 : 1) : p.kind === 'purple' ? 0.12 + 0.08 * Math.sin(t * 3) : 0);
        mark.setX(i, cb ? (p.kind === 'orange' ? 1 : p.kind === 'purple' ? 2 : 0) : 0);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (bezel) bezel.instanceMatrix.needsUpdate = true;
      glow.needsUpdate = true;
      mark.needsUpdate = true;
      kind.needsUpdate = true;
    };
    if (this.roundMesh) writeList(this.roundMesh, this.roundBezel, this.roundPegs, false);
    for (const bg of this.brickGroups) writeList(bg.gem, bg.bezel, bg.pegs, true);

    // shadows + halos
    if (this.haloMesh) {
      g.pegs.forEach((p, i) => {
        const s = hidden(p) || p.def.boss ? 0 : popScale(p);
        const brick = p.def.shape === 'brick';
        const L = brick ? (p.def.len ?? 0.8) + 0.3 : PEG_R * 2.6;
        const W = brick ? BRICK_T * 2.2 : PEG_R * 2.6;
        pos.set(p.x + 0.09, p.y - 0.13, -2);
        q.setFromAxisAngle(zAxis, brick ? p.angle : 0);
        sc.set(L * s, W * s, 1);
        m4.compose(pos, q, sc);
        this.shadowMesh?.setMatrixAt(i, m4);
        const hs = p.lit && !hidden(p) ? s * (1.0 + 0.08 * Math.sin(t * 6 + p.id)) : 0;
        pos.set(p.x, p.y, -0.5);
        sc.set((brick ? (p.def.len ?? 0.8) * 1.5 + 0.6 : PEG_R * 6) * hs, (brick ? BRICK_T * 4.5 : PEG_R * 6) * hs, 1);
        m4.compose(pos, q, sc);
        this.haloMesh!.setMatrixAt(i, m4);
        this.haloMesh!.setColorAt(i, col.copy(PEG_COLORS[p.kind]).multiplyScalar(0.9));
      });

      this.haloMesh.instanceMatrix.needsUpdate = true;
      if (this.haloMesh.instanceColor) this.haloMesh.instanceColor.needsUpdate = true;
    }

    // balls
    while (this.ballMeshes.length < g.balls.length) {
      const ball = new THREE.Mesh(this.ballGeo, this.ballMat);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xff8a20, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      glow.scale.set(1.6, 1.6, 1);
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(BALL_R * 3, BALL_R * 3), new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.5 }));
      this.scene.add(ball, glow, shadow);
      this.ballMeshes.push({ ball, glow, shadow, px: NaN, py: NaN });
    }
    this.ballMeshes.forEach((m, i) => {
      const b = g.balls[i];
      m.ball.visible = m.shadow.visible = !!b;
      m.glow.visible = !!b && (b.fire || b.wisp);
      if (!b) return;
      const p = g.ballDrawPos(b);
      m.ball.position.set(p.x, p.y, 0.6);
      m.ball.rotation.z += dt * 4;
      m.ball.material = b.fire ? this.fireMat : this.ballMat;
      const rs = (b.fire ? FIRE_R : b.r ?? BALL_R) / BALL_R;
      m.ball.scale.setScalar(rs);
      m.shadow.scale.setScalar(rs);
      m.shadow.position.set(p.x + 0.12, p.y - 0.16, -1.9);
      m.glow.position.set(p.x, p.y, 0.4);
      m.glow.scale.setScalar(b.fire ? 3.4 + Math.sin(t * 30) * 0.25 : 1.6);
      (m.glow.material as THREE.SpriteMaterial).opacity = b.fire ? 0.4 : 1;
      (m.glow.material as THREE.SpriteMaterial).color.set(b.fire ? 0xff7a1a : 0xfff0a0);
      if (b.fire) {
        // comet: a dense flame tail laid along the path travelled this frame
        const fx0 = Number.isNaN(m.px) ? p.x : m.px, fy0 = Number.isNaN(m.py) ? p.y : m.py;
        const seg = Math.hypot(p.x - fx0, p.y - fy0), n = Math.min(6, 1 + Math.floor(seg / 0.12));
        // flames stream off the back half of the meteor so its molten face stays visible
        const hx = seg > 1e-4 ? (fx0 - p.x) / seg : 0, hy = seg > 1e-4 ? (fy0 - p.y) / seg : -1;
        for (let k = 0; k < n; k++) {
          const f = k / n, x = fx0 + (p.x - fx0) * f + hx * FIRE_R, y = fy0 + (p.y - fy0) * f + hy * FIRE_R;
          const a = Math.atan2(hy, hx) + (Math.random() - 0.5) * 2.4, rx = x + Math.cos(a) * FIRE_R * 0.5, ry = y + Math.sin(a) * FIRE_R * 0.5;
          this.emit(x, y, 1, '#ff9a30', { speed: 0.2, life: 0.2, size: 0.5, grav: 0, drag: 4, shape: 0 });
          this.emit(rx, ry, 1, Math.random() < 0.5 ? '#e8560a' : '#f08a14', { speed: 0.7, life: 0.55, size: 0.75, grav: -1.5, drag: 3, shape: 0, grow: -0.6 });
          this.emit(rx, ry, 1, '#b02a06', { speed: 1.0, life: 0.85, size: 0.65, grav: -2.5, drag: 2.5, shape: 0, grow: -0.4 });
          if (Math.random() < 0.35) this.emit(rx, ry, 1, '#5a2410', { speed: 0.5, life: 1.1, size: 0.7, grav: -1.2, drag: 2, shape: 0, grow: 0.5 });
        }
        if (Math.random() < 0.8) this.emit(p.x, p.y, 1, '#ffe080', { speed: 3, life: 0.55, size: 0.18, grav: 3, drag: 1, shape: 1 });
      }
      this.updateTrail(i, g.feverActive ? p : null, t);
      if (g.feverActive) {
        // rainbow sparkles spraying off the trail, their hue running through the colours
        for (let k = 0; k < 2; k++) {
          this.rainbowCol.setHSL((t * 0.9 + k * 0.5 + Math.random() * 0.15) % 1, 1, 0.66);
          this.emit(p.x, p.y, 1, this.rainbowCol, { speed: 1.8, life: 0.75, size: 0.2, grav: 1.6, drag: 1.2, shape: 1 });
        }
      }
      if (this.shadowFx > 0) {
        // fresh out of the rift: violet smoke curls off the ball for a moment
        const k = this.shadowFx;
        this.emit(p.x, p.y, 2, Math.random() < 0.5 ? '#9a6cff' : '#d6b8ff', { speed: 0.9 * k, life: 0.6, size: 0.45 * k + 0.1, grav: 0.6, drag: 2, shape: 0, grow: 0.4 });
        if (Math.random() < 0.4) this.emit(p.x, p.y, 1, '#f0e0ff', { speed: 2, life: 0.4, size: 0.14, grav: 0, drag: 2, shape: 1 });
      }
      if (b.wisp) this.emit(p.x, p.y, 1, '#ffe8a0', { speed: 0.3, life: 0.4, size: 0.22, grav: 0, shape: 1 });
      else if (!b.fire && Math.random() < 0.6) this.emit(p.x, p.y, 1, '#cfe6ff', { speed: 0.15, life: 0.35, size: 0.2, grav: 0, shape: 0 });
      m.px = p.x; m.py = p.y;
    });
    for (let i = g.balls.length; i < this.ballMeshes.length; i++) { this.ballMeshes[i].px = this.ballMeshes[i].py = NaN; this.updateTrail(i, null, t); }
    this.updateLoadedBall(g, t);
    this.updateArrows(g);
    this.updatePortals(t);

    // vine links -> particle strands
    {
      for (const v of g.vineLinks) {
        if (this.seenLinks.has(v)) continue;
        this.seenLinks.add(v);
        const len = Math.hypot(v.bx - v.ax, v.by - v.ay);
        if (v.kind === 'arrow') { this.spawnArrow(v.ax, v.ay, v.bx, v.by, v.t); continue; }
        if (v.kind === 'buddy') {
          // Orange Buddy: a comet of sparks flies from peg to peg over a glowing orange trail, and bursts at the buddy
          const n = Math.max(16, Math.round(len * 7));
          const nx = -(v.by - v.ay) / (len || 1), ny = (v.bx - v.ax) / (len || 1);
          for (let k = 0; k <= n; k++) {
            const f = k / n, wob = Math.sin(f * Math.PI) * 0.3;
            this.emit(v.ax + (v.bx - v.ax) * f + nx * wob, v.ay + (v.by - v.ay) * f + ny * wob, 1, k % 3 ? '#ffa040' : '#fff0b0', { speed: 0.25, life: 0.55 + f * 0.6, size: 0.38, grav: 0, drag: 0, shape: 1 });
          }
          this.emit(v.ax, v.ay, 26, '#fff0b0', { dir: Math.atan2(v.by - v.ay, v.bx - v.ax), spread: 0.06, speed: len / 0.3, drag: 0, grav: 0, life: 0.22, size: 0.45, shape: 1 });
          this.emit(v.bx, v.by, 24, '#ffc060', { speed: 4, life: 0.7, size: 0.32, grav: 0, shape: 1 });
          continue;
        }
        if (v.kind === 'star') {
          // Starfall streak from the sky / Piercing Arrow trail: a straight line of sparks
          const n = Math.max(8, Math.round(len * 3));
          const col = v.kind === 'star' ? '#fff1a0' : '#d8ff9a';
          for (let k = 0; k <= n; k++) {
            const f = k / n;
            this.emit(v.ax + (v.bx - v.ax) * f, v.ay + (v.by - v.ay) * f, 1, col, { speed: 0.4, life: 0.35 + f * 0.45, size: v.kind === 'star' ? 0.26 : 0.2, grav: 0, shape: 1 });
          }
          if (v.kind === 'star') this.emit(v.bx, v.by, 18, '#ffe680', { speed: 4, life: 0.6, size: 0.26, grav: 2, shape: 1 });
          continue;
        }
        const col = v.kind === 'spark' ? '#d8ff9a' : v.kind === 'blast' ? '#ffb050' : '#9aff6a';
        for (let k = 0; k <= 10; k++) {
          const f = k / 10;
          const wob = Math.sin(f * Math.PI) * 0.25;
          const nx = -(v.by - v.ay), ny = v.bx - v.ax;
          const l = Math.hypot(nx, ny) || 1;
          this.emit(v.ax + (v.bx - v.ax) * f + (nx / l) * wob, v.ay + (v.by - v.ay) * f + (ny / l) * wob, 2, col, { speed: 0.3, life: 0.6, size: 0.22, grav: 0, shape: 1 });
        }
      }
    }
    this.shadowFx = Math.max(0, this.shadowFx - dt * 1.4);

    // bucket
    this.bucket.visible = !g.feverActive;
    this.bucket.position.set(g.bucketDrawX, BUCKET_Y + 0.05, 0.2);
    // Big Bucket: wider (eases there and back)
    this.bucket.scale.x += (g.bucketHalf / BUCKET_HALF - this.bucket.scale.x) * Math.min(1, dt * 6);
    this.bucketGlow = Math.max(0, this.bucketGlow - dt * 1.2);
    this.bucketGlowMat.opacity = Math.min(1, this.bucketGlow * 0.8);

    this.updateBoss(g, t);

    // crystal shields
    if (this.shieldMesh) {
      this.shieldPegs.forEach((p, i) => {
        const on = p.shield > 0 && !p.lit && !p.removed;
        const s = on ? 1 + 0.04 * Math.sin(t * 3 + p.id) : 0;
        pos.set(p.x, p.y, 0.1);
        q.setFromAxisAngle(zAxis, Math.sin(t * 0.7 + p.id) * 0.15);
        sc.set(s, s, 1);
        m4.compose(pos, q, sc);
        this.shieldMesh!.setMatrixAt(i, m4);
      });
      this.shieldMesh.instanceMatrix.needsUpdate = true;
    }

    // flippers
    if (this.flipGeom !== g.flip) this.buildFlippers(g.flip);
    this.flipAlpha += ((g.flippersVisible ? 1 : 0) - this.flipAlpha) * Math.min(1, dt * 7);
    const fa = g.flipperAngle;
    this.flippers.forEach((f, i) => {
      f.visible = this.flipAlpha > 0.01;
      f.rotation.z = i === 0 ? fa : -fa;
      const k = 0.6 + 0.4 * this.flipAlpha;
      f.scale.set((i === 0 ? 1 : -1) * k, k, 1);
    });
    for (const m of this.flipMats) m.opacity = this.flipAlpha * (m === this.flipMats[3] ? 0.85 : 1);

    // lily
    this.lilyAlpha += ((g.lilyActive ? 1 : 0) - this.lilyAlpha) * Math.min(1, dt * 6);
    this.lily.visible = this.lilyAlpha > 0.01;
    this.lilyMat.uniforms.uAlpha.value = this.lilyAlpha;

    // cannon aim
    (this.barrel.userData.pivot as THREE.Group).rotation.z = g.aimAngle;
    this.setHero(g.hero.id);
    this.updateHero(dt, g.aimAngle);
  }

  // ---------- boss ----------
  /** one face and shadow per boss (a twin map has two), each with its own copy of the material */
  private bossViews: { mesh: THREE.Mesh; shadow: THREE.Mesh; mat: THREE.ShaderMaterial; shield: THREE.Mesh }[] = [];
  private bossMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color() }, uHp: { value: 1 }, uFlash: { value: 0 }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uHp, uFlash, uTime;
      varying vec2 vUv;
      void main(){
        vec2 p = (vUv - .5) * 2.;
        float r = length(p), body = .72;
        float a = atan(p.y, p.x);
        float inside = smoothstep(body, body - .03, r);
        // a faceted, slowly turning gem: seven facets with their own shade, dark seams and a dark rim
        float seg = 6.2831853 / 7., aa = a + uTime * .12;
        float fi = floor(aa / seg), fu = fract(aa / seg);
        float shade = .62 + .38 * fract(sin(fi * 12.9898) * 43758.5453);
        vec3 c = pow(uColor, vec3(1.35)) * shade * (1.1 - r * .55);
        c *= 1. - .55 * smoothstep(.08, .0, min(fu, 1. - fu) * r * 2.2) * step(.3, r);
        c = mix(c, uColor * .22, smoothstep(body - .16, body - .02, r));
        // a beating core and a highlight
        c += uColor * (.5 + .5 * sin(uTime * 3.2)) * smoothstep(.34, .0, r) * .35;
        c += vec3(.9) * smoothstep(.2, .0, length((p - vec2(-.3, .38)) * vec2(1., 1.6))) * .45;
        // angry eyes: dark slanted sockets with glowing pupils that blink now and then
        float blink = step(.05, fract(uTime * .23));
        vec2 e1 = (p - vec2(-.25, .04)) * vec2(1., 1.9), e2 = (p - vec2(.25, .04)) * vec2(1., 1.9);
        float brow1 = step(p.y - .1, -(p.x + .25) * .7), brow2 = step(p.y - .1, (p.x - .25) * .7);
        float sock = max(smoothstep(.2, .17, length(e1)) * brow1, smoothstep(.2, .17, length(e2)) * brow2);
        c = mix(c, vec3(.06, .02, .05), sock);
        float pup = (smoothstep(.075, .04, length(e1 - vec2(.04, -.07))) + smoothstep(.075, .04, length(e2 - vec2(-.04, -.07)))) * blink;
        c = mix(c, vec3(1.25, 1.1, .7), pup * sock);
        // a jagged frown
        float mx = p.x / .26;
        float mouth = step(abs(mx), 1.) * smoothstep(.035, .0, abs(p.y + .3 + .09 * mx * mx - .05 * abs(fract(mx * 2.5) - .5)));
        c = mix(c, vec3(.06, .02, .05), mouth);
        c = mix(c, vec3(1.4), uFlash * .65);
        // the hit point ring: full ring = full health, clockwise from the top
        float ring = smoothstep(.03, .0, abs(r - .87) - .05);
        float ang = fract(atan(p.x, p.y) / 6.2831853 + 1.);
        vec3 rc = ang < uHp ? mix(vec3(1.2, .25, .15), vec3(.45, 1.15, .5), uHp) : vec3(.16, .13, .2);
        c = mix(c, rc, ring * (1. - inside));
        float glow = smoothstep(1., body, r) * (1. - inside) * (1. - ring) * .3;
        gl_FragColor = vec4(c + uColor * glow, max(max(inside, ring * .95), glow));
      }`,
  });

  private buildBoss(game: Game) {
    for (const b of this.bossViews) {
      this.scene.remove(b.mesh, b.shadow, b.shield);
      b.mesh.geometry.dispose(); b.shadow.geometry.dispose(); b.shield.geometry.dispose(); b.mat.dispose(); (b.shadow.material as THREE.Material).dispose();
    }
    this.bossViews = game.bosses.map((B) => {
      const size = (B.def.r * 2) / 0.72;
      const mat = this.bossMat.clone();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      mesh.renderOrder = 3;
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(B.def.r * 2.4, B.def.r * 2.4), new THREE.MeshBasicMaterial({ map: this.glowTex, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
      shadow.renderOrder = -4;
      (mat.uniforms.uColor.value as THREE.Color).setRGB(...B.def.color);
      // Crystal Armor: the peg shield's glassy ring, boss-sized
      const shield = new THREE.Mesh(new THREE.PlaneGeometry(B.def.r * 2.75, B.def.r * 2.75), this.shieldMat);
      shield.renderOrder = 4;
      shield.visible = false;
      this.scene.add(mesh, shadow, shield);
      return { mesh, shadow, mat, shield };
    });
  }

  private updateBoss(g: Game, t: number) {
    g.bosses.forEach((B, i) => {
      const v = this.bossViews[i];
      if (!v) return;
      const { mesh: m, shadow } = v;
      // a fallen boss shrinks away
      m.visible = shadow.visible = B.hp > 0 || g.time - B.flash < 0.6;
      const hitK = Math.max(0, 1 - (g.time - B.flash) * 5);
      const s = (B.hp <= 0 ? Math.max(0.01, 1 - (g.time - B.flash) * 1.6) : 1) * (1 + hitK * 0.12) * (1 + 0.025 * Math.sin(t * 2.4 + i * 1.7));
      m.position.set(B.peg.x, B.peg.y, -0.04);
      m.scale.set(s, s, 1);
      shadow.position.set(B.peg.x + 0.14, B.peg.y - 0.2, -2.1);
      shadow.scale.set(s, s, 1);
      const u = v.mat.uniforms;
      u.uHp.value += (B.hp / B.max - u.uHp.value) * 0.2;
      u.uFlash.value = hitK;
      u.uTime.value = t + i * 3.1;
      v.shield.visible = B.hp > 0 && B.peg.shield > 0;
      if (v.shield.visible) {
        v.shield.position.set(B.peg.x, B.peg.y, 0.1);
        v.shield.rotation.z = Math.sin(t * 0.7 + i) * 0.15;
        v.shield.scale.setScalar(1 + 0.03 * Math.sin(t * 3 + i));
      }
    });
  }

  dispose() {
    this.renderer.dispose();
  }
}
