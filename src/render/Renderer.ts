import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as S from './shaders';
import { FIELD_H, FIELD_W, type LevelDef } from '../levels';
import { BALL_R, BRICK_T, BUCKET_Y, CANNON, PEG_R, type Game, type Peg } from '../game/Game';
import type { Settings } from '../storage';

export const PEG_COLORS: Record<string, THREE.Color> = {
  blue: new THREE.Color('#2a5cff'),
  orange: new THREE.Color('#ff4f0a'),
  green: new THREE.Color('#18d85a'),
  purple: new THREE.Color('#a43cff'),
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

/**
 * Glossy jewel shader for instanced pegs: deep saturated rim, bright inner
 * core, crisp specular glint, thin fresnel rim, per-instance hit glow and
 * optional colour-blind marks. Camera looks down -z, so the view vector is +z.
 */
function gemMaterial(round: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aGlow; attribute float aMark;${round ? '' : '\n      attribute float aAcross; varying float vAcross;'}
      varying vec3 vN; varying vec3 vCol; varying float vGlow; varying float vMark; varying vec3 vLocal;
      void main(){${round ? '' : '\n        vAcross = aAcross;'}
        mat4 im = instanceMatrix;
        vN = normalize(mat3(modelMatrix) * mat3(im) * normal);
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #else
          vCol = vec3(1.);
        #endif
        vGlow = aGlow; vMark = aMark; vLocal = position;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * im * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN; varying vec3 vCol; varying float vGlow; varying float vMark; varying vec3 vLocal;${round ? '' : '\n      varying float vAcross;'}
      void main(){
        vec3 n = normalize(vN);
        float ndv = clamp(n.z, 0., 1.);
        vec3 base = vCol;
        vec3 L = normalize(vec3(-.45, .65, .62));
        float dif = max(dot(n, L), 0.);
        vec3 c = base * (.18 + .62 * pow(ndv, 1.4)) * (.7 + .45 * dif);
        c += base * base * pow(ndv, 5.) * .55;                     // glowing core
        vec3 H = normalize(L + vec3(0., 0., 1.));
        c += vec3(pow(max(dot(n, H), 0.), 140.) * 1.5);           // crisp glint
        c += vec3(pow(max(dot(n, H), 0.), 18.) * .12);            // soft sheen around it
        float b2 = pow(max(dot(n, normalize(vec3(.55, -.6, .58))), 0.), 24.);
        c += (base * .6 + .15) * b2 * .35;                         // bounce light, lower right
        c += mix(base, vec3(1.), .4) * pow(1. - ndv, 3.) * .3;    // fresnel rim${round ? '' : `
        float top = pow(ndv, 8.);                                 // glassy tube shading across the brick
        c *= mix(1., .75 + .45 * (1. - abs(vAcross)), top);
        c += mix(base, vec3(1.), .55) * (smoothstep(.25, .05, abs(vAcross - .45))) * top * .45;`}
        c += base * vGlow * 1.7 + vec3(vGlow * .3);                // lit after a hit
        float mk = 0.;
        ${round
          ? `float rr = length(vLocal.xy) / ${(PEG_R * 0.84).toFixed(3)};
        if (vMark > .5 && vMark < 1.5) mk = smoothstep(.09, .03, abs(rr - .5));
        if (vMark > 1.5) mk = smoothstep(.3, .22, rr);`
          : `if (vMark > .5 && vMark < 1.5) mk = smoothstep(.045, .02, abs(abs(vLocal.x) - .17));
        if (vMark > 1.5) mk = smoothstep(.045, .02, abs(vLocal.x));`}
        c = mix(c, vec3(1.), mk * .85);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
}

/**
 * Outline of a brick peg: a capsule of the given total length and thickness,
 * bent along a circle of radius |bend| (centre on local +y when bend > 0).
 */
function brickShape(len: number, bend: number, thick: number) {
  const h = thick / 2;
  const rc = Math.min(h, 0.05); // end caps are flattened ellipses
  const L0 = Math.max(0.01, len - 2 * rc); // distance between the cap centres
  const shape = new THREE.Shape();
  const pts: THREE.Vector2[] = [];
  const N = 14;
  if (!bend || Math.abs(bend) > 60) {
    for (let i = 0; i <= N; i++) pts.push(new THREE.Vector2(-L0 / 2 + (L0 * i) / N, -h));
    for (let i = 1; i < N; i++) { const b = -Math.PI / 2 + (Math.PI * i) / N; pts.push(new THREE.Vector2(L0 / 2 + Math.cos(b) * rc, Math.sin(b) * h)); }
    for (let i = 0; i <= N; i++) pts.push(new THREE.Vector2(L0 / 2 - (L0 * i) / N, h));
    for (let i = 1; i < N; i++) { const b = Math.PI / 2 + (Math.PI * i) / N; pts.push(new THREE.Vector2(-L0 / 2 + Math.cos(b) * rc, Math.sin(b) * h)); }
  } else {
    const sg = Math.sign(bend), Rr = Math.abs(bend), th = L0 / Rr;
    const P = (rho: number, phi: number) => new THREE.Vector2(rho * Math.sin(phi), sg * Rr - sg * rho * Math.cos(phi));
    const U = (phi: number) => new THREE.Vector2(Math.sin(phi), -sg * Math.cos(phi)); // away from the centre
    const T = (phi: number) => new THREE.Vector2(Math.cos(phi), sg * Math.sin(phi)); // along increasing phi
    for (let i = 0; i <= N; i++) pts.push(P(Rr + h, -th / 2 + (th * i) / N));
    const e = P(Rr, th / 2), ue = U(th / 2), te = T(th / 2);
    for (let i = 1; i < N; i++) { const b = (Math.PI * i) / N; pts.push(new THREE.Vector2(e.x + h * ue.x * Math.cos(b) + rc * te.x * Math.sin(b), e.y + h * ue.y * Math.cos(b) + rc * te.y * Math.sin(b))); }
    for (let i = 0; i <= N; i++) pts.push(P(Rr - h, th / 2 - (th * i) / N));
    const st = P(Rr, -th / 2), us = U(-th / 2), ts = T(-th / 2);
    for (let i = 1; i < N; i++) { const b = (Math.PI * i) / N; pts.push(new THREE.Vector2(st.x - h * us.x * Math.cos(b) - rc * ts.x * Math.sin(b), st.y - h * us.y * Math.cos(b) - rc * ts.y * Math.sin(b))); }
  }
  shape.setFromPoints(pts);
  return shape;
}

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
  private brickGroups: { gem: THREE.InstancedMesh; bezel: THREE.InstancedMesh; pegs: Peg[] }[] = [];
  private shadowMesh: THREE.InstancedMesh | null = null;
  private haloMesh: THREE.InstancedMesh | null = null;
  private roundPegs: Peg[] = [];
  private pegMatRound: THREE.ShaderMaterial;
  private pegMatBrick: THREE.ShaderMaterial;
  private bezelMat: THREE.MeshStandardMaterial;
  private roundBezel: THREE.InstancedMesh | null = null;
  private shadowTex = shadowTexture();
  private glowTex = glowTexture();
  private ballMeshes: { ball: THREE.Mesh; glow: THREE.Sprite; shadow: THREE.Mesh }[] = [];
  private ballGeo = new THREE.SphereGeometry(BALL_R, 32, 24);
  private ballMat: THREE.MeshStandardMaterial;
  private fireMat: THREE.MeshStandardMaterial;
  private bucket = new THREE.Group();
  private bucketGlowMat: THREE.MeshBasicMaterial;
  private barrel = new THREE.Group();
  private cannonGroup = new THREE.Group();
  private cannonGemMat: THREE.MeshPhysicalMaterial;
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
  private parallax = 0;
  fieldRect = { x: 0, y: 0, w: 0, h: 0, scale: 1 };
  portrait = false;
  private settings: Settings;
  private accent = new THREE.Color(1, 1, 1);

  constructor(private canvas: HTMLCanvasElement, settings: Settings) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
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

    // ---------- cannon: antique bronze launcher with gold fittings and a jewel ----------
    const gold = new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: 0.3, envMapIntensity: 1 });
    const bronze = new THREE.MeshStandardMaterial({ color: 0x5a3e26, metalness: 0.85, roughness: 0.38, envMapIntensity: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15111a, metalness: 0.6, roughness: 0.5 });
    this.cannonGemMat = new THREE.MeshPhysicalMaterial({ color: 0x40c8ff, roughness: 0.05, clearcoat: 1, emissive: 0x0a3050 });
    const prof: THREE.Vector2[] = [];
    // barrel profile along -Y (pivot at origin, muzzle at y=-1.45)
    const pts = [[0.0, 0.0], [0.3, 0.0], [0.31, -0.08], [0.25, -0.2], [0.21, -1.0], [0.23, -1.06], [0.21, -1.12], [0.22, -1.3], [0.3, -1.38], [0.28, -1.46], [0.16, -1.46], [0.15, -1.3]];
    for (const [r, y] of pts) prof.push(new THREE.Vector2(r, y));
    const barrel = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), bronze);
    const bore = new THREE.Mesh(new THREE.CircleGeometry(0.15, 24).rotateX(Math.PI / 2), dark);
    bore.position.y = -1.44;
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.03, 12, 48).rotateX(Math.PI / 2), gold);
    lip.position.y = -1.42;
    const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.028, 12, 48).rotateX(Math.PI / 2), gold);
    band1.position.y = -0.62;
    const band2 = band1.clone();
    band2.position.y = -1.08;
    this.barrel.add(barrel, bore, lip, band1, band2);
    this.barrel.rotation.x = 0.35; // tilt muzzle slightly toward viewer for depth
    const pivot = new THREE.Group();
    pivot.add(this.barrel);
    this.barrel.userData.pivot = pivot;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), bronze);
    dome.scale.z = 0.6;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 16, 64), gold);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.02, 12, 48), gold);
    ring2.position.z = 0.3;
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 16), this.cannonGemMat);
    gem.position.z = 0.34;
    gem.scale.z = 0.6;
    this.cannonGroup.add(pivot, dome, ring, ring2, gem);
    this.cannonGroup.position.set(CANNON.x, CANNON.y, 1);
    this.scene.add(this.cannonGroup);

    // ---------- bucket: woven basket with brass rims ----------
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a6330, roughness: 0.75, metalness: 0, side: THREE.DoubleSide, map: this.wickerTexture() });
    const bprof = [[0.92, -0.3], [1.0, -0.12], [1.12, 0.2], [1.2, 0.38]].map(([r, y]) => new THREE.Vector2(r, y));
    const basket = new THREE.Mesh(new THREE.LatheGeometry(bprof, 48), wood);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.92, 32).rotateX(-Math.PI / 2), wood);
    bottom.position.y = -0.3;
    const rimTop = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.06, 12, 60).rotateX(Math.PI / 2), gold);
    rimTop.position.y = 0.38;
    const rimBot = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.05, 12, 60).rotateX(Math.PI / 2), gold);
    rimBot.position.y = -0.3;
    this.bucketGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe080, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const glowDisc = new THREE.Mesh(new THREE.CircleGeometry(1.15, 40).rotateX(-Math.PI / 2), this.bucketGlowMat);
    glowDisc.position.y = 0.36;
    const inner = new THREE.Group();
    inner.add(basket, bottom, rimTop, rimBot, glowDisc);
    inner.rotation.x = 0.42; // tilt to see inside
    this.bucket.add(inner);
    this.scene.add(this.bucket);

    // pegs
    this.pegMatRound = gemMaterial(true);
    this.pegMatBrick = gemMaterial(false);
    this.bezelMat = new THREE.MeshStandardMaterial({ color: 0xa8823e, metalness: 1, roughness: 0.32, envMapIntensity: 0.9 });

    // lily pad
    this.lilyMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.lilyFrag, transparent: true, uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } } });
    this.lily = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_W, 0.8), this.lilyMat);
    this.lily.position.set(FIELD_W / 2, 0.05, 0.5);
    this.lily.visible = false;
    this.scene.add(this.lily);

    // fever bins
    this.binsMat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.binsFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uHit: { value: -1 }, uAlpha: { value: 0 } } });
    this.bins = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_W, 1.4), this.binsMat);
    this.bins.position.set(FIELD_W / 2, 0.2, 0.4);
    this.bins.visible = false;
    this.scene.add(this.bins);

    // balls
    this.ballMat = new THREE.MeshStandardMaterial({ color: 0xf2f5fa, metalness: 1, roughness: 0.08 });
    this.fireMat = new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff5a00, emissiveIntensity: 2.2, roughness: 0.4 });

    // guide
    this.guideGeo = new THREE.BufferGeometry();
    this.guideGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(600 * 3), 3));
    this.guideGeo.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(600), 1));
    this.guideMat = new THREE.ShaderMaterial({ vertexShader: S.guideVert, fragmentShader: S.guideFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 1 }, uColor: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 } } });
    this.guide = new THREE.Points(this.guideGeo, this.guideMat);
    this.guide.renderOrder = 3;
    this.guide.frustumCulled = false;
    this.guide.position.z = 2;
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
    this.pMat = new THREE.ShaderMaterial({ vertexShader: S.particleVert, fragmentShader: S.particleFrag, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 1 } } });
    const points = new THREE.Points(this.pGeo, this.pMat);
    points.frustumCulled = false;
    points.renderOrder = 20;
    this.scene.add(points);

    // post processing
    this.composer = new EffectComposer(this.renderer);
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

  private wickerTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#7a4a1e';
    g.fillRect(0, 0, 256, 64);
    for (let row = 0; row < 8; row++) {
      for (let k = 0; k < 16; k++) {
        const x = k * 16 + (row % 2) * 8;
        const grd = g.createLinearGradient(x, row * 8, x + 16, row * 8 + 8);
        grd.addColorStop(0, '#c48a4a');
        grd.addColorStop(0.5, '#e0aa62');
        grd.addColorStop(1, '#8a5626');
        g.fillStyle = grd;
        g.beginPath();
        g.ellipse(x + 8, row * 8 + 4, 7.5, 3.4, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 1);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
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
    const dpr = Math.min(window.devicePixelRatio || 1, s.quality === 'high' ? 2 : s.quality === 'medium' ? 1.5 : 1);
    this.renderer.setPixelRatio(dpr);
    this.bloom.enabled = s.bloom && s.quality !== 'low';
    this.bloom.strength = s.quality === 'high' ? 0.6 : 0.45;
    this.resize();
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
    for (const m of [this.roundMesh, this.shadowMesh, this.haloMesh, this.roundBezel, ...this.brickGroups.flatMap((b) => [b.gem, b.bezel])]) if (m) m.count = 0;
    const t = level.theme;
    this.setBackdrop(t.bg, t.accent);
    const u = this.bgMat.uniforms;
    (u.uAccent.value as THREE.Color).setRGB(...t.accent);
    u.uVariant.value = t.variant;
    this.accent.setRGB(...t.accent);
    this.cannonGemMat.color.setRGB(...t.accent);
    this.cannonGemMat.emissive.setRGB(t.accent[0] * 0.08, t.accent[1] * 0.08, t.accent[2] * 0.08);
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

  /** Show a painting full-screen (menus use the title painting, stages their own). */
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
    for (const m of [this.roundMesh, this.shadowMesh, this.haloMesh, this.roundBezel, ...this.brickGroups.flatMap((b) => [b.gem, b.bezel])]) if (m) m.count = 0;
    this.setBackdrop('menu', [1, 0.9, 0.75], 0.72);
    this.bgMat.uniforms.uVariant.value = 0;
    (this.bgMat.uniforms.uAccent.value as THREE.Color).setRGB(1, 0.85, 0.6);
    this.fever = this.feverTarget = 0;
    this.particles.length = 0;
  }

  private buildPegMeshes(game: Game) {
    for (const m of [this.roundMesh, this.shadowMesh, this.haloMesh, this.roundBezel, ...this.brickGroups.flatMap((b) => [b.gem, b.bezel])]) {
      if (m) { this.scene.remove(m); m.geometry.dispose(); }
    }
    this.brickGroups = [];
    this.roundPegs = game.pegs.filter((p) => p.def.shape === 'round');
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
    const white = new THREE.Color();
    // round peg: a polished cabochon set in a gold bezel cup
    const gem = mkAttrs(new THREE.SphereGeometry(PEG_R * 0.84, 36, 20), nR);
    gem.scale(1, 1, 0.62);
    gem.translate(0, 0, 0.03);
    this.roundMesh = add(new THREE.InstancedMesh(gem, this.pegMatRound, nR), this.roundPegs.length);
    const R = PEG_R;
    const cup = [[0, -0.07], [R * 0.95, -0.07], [R, -0.03], [R * 1.0, 0.03], [R * 0.95, 0.075], [R * 0.86, 0.07], [R * 0.84, 0.02]].map(([x, y]) => new THREE.Vector2(x, y));
    this.roundBezel = add(new THREE.InstancedMesh(new THREE.LatheGeometry(cup, 40).rotateX(Math.PI / 2), this.bezelMat, nR), this.roundPegs.length);
    this.roundPegs.forEach((_, i) => this.roundMesh!.setColorAt(i, white));

    // bricks: curved (or straight) gem segments on gold plates, grouped by shape
    const groups = new Map<string, Peg[]>();
    for (const p of game.pegs) {
      if (p.def.shape !== 'brick') continue;
      const key = `${(p.def.len ?? 0.8).toFixed(3)}|${(p.def.bend ?? 0).toFixed(3)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(p);
    }
    for (const list of groups.values()) {
      const len = list[0].def.len ?? 0.8, bend = list[0].def.bend ?? 0;
      const gemT = BRICK_T * 0.86, bev = 0.045;
      const gemGeo = new THREE.ExtrudeGeometry(brickShape(len - bev * 2, bend, gemT - bev * 2), {
        depth: 0.05, bevelEnabled: true, bevelThickness: 0.075, bevelSize: bev, bevelSegments: 5, curveSegments: 6,
      });
      {
        // per-vertex position across the brick (-1 inner edge .. +1 outer edge) for the glass shading
        const pa = gemGeo.getAttribute('position') as THREE.BufferAttribute;
        const across = new Float32Array(pa.count);
        const hh = gemT / 2;
        for (let i = 0; i < pa.count; i++) {
          const x = pa.getX(i), y = pa.getY(i);
          const v = bend ? (Math.abs(bend) - Math.hypot(x, y - bend)) * Math.sign(bend) * -1 : y;
          across[i] = Math.max(-1, Math.min(1, -v / hh));
        }
        gemGeo.setAttribute('aAcross', new THREE.BufferAttribute(across, 1));
      }
      mkAttrs(gemGeo, list.length);
      const plateGeo = new THREE.ExtrudeGeometry(brickShape(len + 0.04, bend, BRICK_T - 0.02), {
        depth: 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.01, bevelSegments: 2, curveSegments: 6,
      });
      plateGeo.translate(0, 0, -0.1);
      const g = { gem: add(new THREE.InstancedMesh(gemGeo, this.pegMatBrick, list.length), list.length), bezel: add(new THREE.InstancedMesh(plateGeo, this.bezelMat, list.length), list.length), pegs: list };
      list.forEach((_, i) => g.gem.setColorAt(i, white));
      this.brickGroups.push(g);
    }

    const all = Math.max(1, game.pegs.length);
    this.shadowMesh = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.6 }), all), game.pegs.length);
    this.haloMesh = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), all), game.pegs.length);
    this.shadowMesh.renderOrder = -5;
    this.haloMesh.renderOrder = 5;
    game.pegs.forEach((_, i) => this.haloMesh!.setColorAt(i, white));
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    const aspect = w / h;
    this.portrait = aspect < 1.05;
    const req = this.portrait ? { x0: -0.6, x1: FIELD_W + 0.6, y0: -3.6, y1: FIELD_H + 4.8 } : { x0: -5.4, x1: FIELD_W + 5.4, y0: -0.9, y1: FIELD_H + 2.6 };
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
  cannonKick() { this.kick = 1; }
  bucketFlash() { this.bucketGlow = 1.5; }
  setSlowMo(on: boolean, x: number, y: number) {
    this.zoomTarget = on ? 2.1 : 1;
    this.focusTarget.set(on ? x : this.baseCenter.x, on ? y : this.baseCenter.y);
  }
  setFever(on: boolean) {
    this.feverTarget = on ? 1 : 0;
    this.bins.visible = on;
  }
  feverBinHit(i: number) { this.binsMat.uniforms.uHit.value = i; }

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

    // camera
    this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * 4);
    if (this.zoomTarget === 1) this.focusTarget.copy(this.baseCenter);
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

    for (const m of [this.lilyMat, this.binsMat, this.guideMat]) m.uniforms.uTime.value = t;
    this.binsMat.uniforms.uAlpha.value = this.fever;

    const inGame = !!g;
    this.cannonGroup.visible = this.frameGroup.visible = inGame;
    if (!g) { this.bucket.visible = false; this.lily.visible = false; this.bins.visible = false; for (const b of this.ballMeshes) { b.ball.visible = b.glow.visible = b.shadow.visible = false; } }
    if (g) this.renderGame(g, dt, t);

    this.kick = Math.max(0, this.kick - dt * 4);
    this.barrel.position.y = this.kick * 0.18;
    this.cannonGemMat.emissiveIntensity = 1 + this.kick * 12;

    // guide
    const gp = this.guideGeo.getAttribute('position') as THREE.BufferAttribute;
    const gt = this.guideGeo.getAttribute('aT') as THREE.BufferAttribute;
    let n = 0;
    if (opts.aiming && opts.guide.length) {
      const len = opts.guide.length;
      for (let i = 0; i < len && n < 600; i += 3) {
        const p = opts.guide[i];
        gp.setXYZ(n, p.x, p.y, 0);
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
    const setPegColor = (p: Peg) => {
      col.copy(PEG_COLORS[p.kind]);
      if (p.lit) col.lerp(WHITE, 0.25);
      return col;
    };
    const cb = this.settings.colorblind;
    const writeList = (mesh: THREE.InstancedMesh, bezel: THREE.InstancedMesh | null, list: Peg[], brick: boolean) => {
      const glow = mesh.geometry.getAttribute('aGlow') as THREE.InstancedBufferAttribute;
      const mark = mesh.geometry.getAttribute('aMark') as THREE.InstancedBufferAttribute;
      list.forEach((p, i) => {
        const s = hidden(p) ? 0 : popScale(p);
        pos.set(p.x, p.y, 0);
        q.setFromAxisAngle(zAxis, brick ? p.angle : 0);
        sc.set(s, s, s);
        m4.compose(pos, q, sc);
        mesh.setMatrixAt(i, m4);
        if (bezel) {
          // the gold setting fades a little faster than the gem when the peg dissolves
          const bs = p.removed ? s * s : s;
          sc.set(bs, bs, bs);
          m4.compose(pos, q, sc);
          bezel.setMatrixAt(i, m4);
        }
        mesh.setColorAt(i, setPegColor(p));
        const pulse = 0.85 + 0.15 * Math.sin(t * 8 + p.id);
        glow.setX(i, p.lit ? pulse * (p.removed ? 1.5 : 1) : p.kind === 'purple' ? 0.12 + 0.08 * Math.sin(t * 3) : 0);
        mark.setX(i, cb ? (p.kind === 'orange' ? 1 : p.kind === 'purple' ? 2 : 0) : 0);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (bezel) bezel.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      glow.needsUpdate = true;
      mark.needsUpdate = true;
    };
    if (this.roundMesh) writeList(this.roundMesh, this.roundBezel, this.roundPegs, false);
    for (const bg of this.brickGroups) writeList(bg.gem, bg.bezel, bg.pegs, true);

    // shadows + halos
    if (this.shadowMesh && this.haloMesh) {
      g.pegs.forEach((p, i) => {
        const s = hidden(p) ? 0 : popScale(p);
        const brick = p.def.shape === 'brick';
        const L = brick ? (p.def.len ?? 0.8) + 0.3 : PEG_R * 2.6;
        const W = brick ? BRICK_T * 2.2 : PEG_R * 2.6;
        pos.set(p.x + 0.09, p.y - 0.13, -2);
        q.setFromAxisAngle(zAxis, brick ? p.angle : 0);
        sc.set(L * s, W * s, 1);
        m4.compose(pos, q, sc);
        this.shadowMesh!.setMatrixAt(i, m4);
        const hs = p.lit && !hidden(p) ? s * (1.0 + 0.08 * Math.sin(t * 6 + p.id)) : 0;
        pos.set(p.x, p.y, -0.5);
        sc.set((brick ? (p.def.len ?? 0.8) * 1.5 + 0.6 : PEG_R * 6) * hs, (brick ? BRICK_T * 4.5 : PEG_R * 6) * hs, 1);
        m4.compose(pos, q, sc);
        this.haloMesh!.setMatrixAt(i, m4);
        this.haloMesh!.setColorAt(i, col.copy(PEG_COLORS[p.kind]).multiplyScalar(0.9));
      });
      this.shadowMesh.instanceMatrix.needsUpdate = true;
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
      this.ballMeshes.push({ ball, glow, shadow });
    }
    this.ballMeshes.forEach((m, i) => {
      const b = g.balls[i];
      m.ball.visible = m.shadow.visible = !!b;
      m.glow.visible = !!b && (b.fire || b.wisp);
      if (!b) return;
      const p = b.body.getPosition();
      m.ball.position.set(p.x, p.y, 0.6);
      m.ball.rotation.z += dt * 4;
      m.ball.material = b.fire ? this.fireMat : this.ballMat;
      m.shadow.position.set(p.x + 0.12, p.y - 0.16, -1.9);
      m.glow.position.set(p.x, p.y, 0.4);
      (m.glow.material as THREE.SpriteMaterial).color.set(b.fire ? 0xff7a1a : 0xfff0a0);
      if (b.fire) this.emit(p.x, p.y, 3, Math.random() < 0.5 ? '#ff7a1a' : '#ffd040', { speed: 0.8, life: 0.5, size: 0.38, grav: -2, drag: 2, shape: 0 });
      else if (b.wisp) this.emit(p.x, p.y, 1, '#ffe8a0', { speed: 0.3, life: 0.4, size: 0.22, grav: 0, shape: 1 });
      else if (Math.random() < 0.6) this.emit(p.x, p.y, 1, '#cfe6ff', { speed: 0.15, life: 0.35, size: 0.2, grav: 0, shape: 0 });
    });

    // vine links -> particle strands
    if (g.vineLinks.length > this.lastVineCount) {
      for (let i = this.lastVineCount; i < g.vineLinks.length; i++) {
        const v = g.vineLinks[i];
        for (let k = 0; k <= 10; k++) {
          const f = k / 10;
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
    this.bucket.position.set(g.bucketX, BUCKET_Y + 0.05, 0.2);
    this.bucketGlow = Math.max(0, this.bucketGlow - dt * 1.2);
    this.bucketGlowMat.opacity = Math.min(1, this.bucketGlow * 0.8);

    // lily
    this.lilyAlpha += ((g.lilyActive ? 1 : 0) - this.lilyAlpha) * Math.min(1, dt * 6);
    this.lily.visible = this.lilyAlpha > 0.01;
    this.lilyMat.uniforms.uAlpha.value = this.lilyAlpha;

    // cannon aim
    (this.barrel.userData.pivot as THREE.Group).rotation.z = g.aimAngle;
  }

  dispose() {
    this.renderer.dispose();
  }
}
