import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as S from './shaders';
import { type HeroAnim } from './heroAnim';
import { FIELD_H, FIELD_W, type LevelDef } from '../levels';
import { type Game } from '../game/Game';
import { BALL_R, BUCKET_HALF, BUCKET_Y, CANNON, type FlipperGeom, LAUNCHER_SCALE, type Peg } from '../game/rules';
import type { Settings } from '../storage';
import { MAX_PARTICLES, BASE, Particle, shadowTexture, clipAtMuzzle, glowTexture, shieldTexture, spriteMaterial, PATH_MAX } from './materials';
import { meshMethods } from './meshes';
import { effectMethods } from './effects';
import { trailMethods } from './trails';
import type { Mote, TrailId } from './trailfx';
import { fieldViewMethods } from './fieldview';
import { addMethods } from '../methods';
import { isTouch } from '../viewshared';

export class Renderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.OrthographicCamera;
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  post: ShaderPass;
  texLoader = new THREE.TextureLoader();
  private texCache = new Map<string, THREE.Texture>();
  private paintMat: THREE.ShaderMaterial;
  private paintMesh: THREE.Mesh;
  private paintAspect = 1.6;
  private paintExposure = 0.7;
  private paintExposureTarget = 0.7;
  private bgMat: THREE.ShaderMaterial; // overlay effects (fireflies, rays, Grand Finale)
  private bgMesh: THREE.Mesh;
  private panelMat: THREE.ShaderMaterial;
  private frameGroup = new THREE.Group();
  roundMesh: THREE.InstancedMesh | null = null;
  /** Pegs turning colour (Blossom Seed, the red wheel's Orange Bloom and Orange Shuffle): per peg id the kind it showed
   *  before, the render time its second starts and whether its petals have burst */
  pegTurns = new Map<number, { from: string; start: number; burst: boolean }>();
  /** Shows pegs turning from the kind they had (`from`) to the one they have now, `delay` seconds from now. */
  turnPegs(list: { id: number; from: string }[], delay = 0) {
    for (const x of list) this.pegTurns.set(x.id, { from: x.from, start: this.time + delay, burst: false });
  }
  shieldMesh: THREE.InstancedMesh | null = null;
  shieldPegs: Peg[] = [];
  shieldMat = new THREE.MeshBasicMaterial({ map: shieldTexture(), transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
  flippers: THREE.Group[] = [];
  flipGeom: FlipperGeom | null = null;
  flipAlpha = 0;
  flipMats: THREE.Material[] = [];
  brickGroups: { gem: THREE.InstancedMesh; bezel: THREE.InstancedMesh; pegs: Peg[] }[] = [];
  shadowMesh: THREE.InstancedMesh | null = null;
  haloMesh: THREE.InstancedMesh | null = null;
  roundPegs: Peg[] = [];
  pegMatRound: THREE.ShaderMaterial;
  pegMatBrick: THREE.ShaderMaterial;
  shadowMatRound: THREE.ShaderMaterial;
  shadowMatBrick: THREE.ShaderMaterial;
  roundBezel: THREE.InstancedMesh | null = null;
  shadowTex = shadowTexture();
  glowTex = glowTexture();
  ballMeshes: { ball: THREE.Mesh; glow: THREE.Sprite; shadow: THREE.Mesh; px: number; py: number }[] = [];
  /** Grand Finale: a short animated rainbow ribbon behind each ball */
  trails: { mesh: THREE.Mesh; geo: THREE.BufferGeometry; hist: { x: number; y: number; t: number; s: number }[]; style: string | null }[] = [];
  trailMats = new Map<string, THREE.ShaderMaterial>();
  /** the ball trail the player wears (src/balltrails.ts; null: none), set when a game starts */
  ballTrail: TrailId = 'standard';
  /** online duel or co-op: the other player's side and the trail they wear (their balls show it; null: every ball wears
   *  `ballTrail`), set when a game starts */
  peerTrail: { side: number; trail: () => TrailId } | null = null;
  motes: Mote[] = [];
  motePts: THREE.Points | null = null;
  moteStyle: TrailId | null = null;
  moteAcc = 0;
  rainbowCol = new THREE.Color();
  // the ball waiting in the muzzle, dressed up when a hero power is charged for this shot
  loaded!: { muzzle: { value: THREE.Vector3 }; ball: THREE.Mesh; glow: THREE.Sprite; halo: THREE.Sprite; plain: THREE.MeshStandardMaterial; fire: THREE.ShaderMaterial };
  ballGeo = new THREE.SphereGeometry(BALL_R, 32, 24);
  ballMat: THREE.MeshStandardMaterial;
  fireMat: THREE.ShaderMaterial;
  /** Piercing Arrow: glowing arrows flying along their line (animated on game time) */
  arrowMat!: THREE.ShaderMaterial;
  arrows: { mesh: THREE.Mesh; ax: number; ay: number; dx: number; dy: number; len: number; t0: number; sparked: number }[] = [];
  /** Shadow Step: swirling rifts where the ball sinks in and drops out again */
  portals: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; t0: number; x: number; y: number; out: boolean }[] = [];
  shadowFx = 0;
  bucket = new THREE.Group();
  bucketGlowMat: THREE.MeshBasicMaterial;
  barrel = new THREE.Group();
  private cannonGroup = new THREE.Group();
  heroMat!: THREE.MeshBasicMaterial;
  heroMesh!: THREE.Mesh;
  heroAnim: HeroAnim | null = null;
  heroId = '';
  heroT = 0;
  heroAttack = -1; // time since the attack animation started, -1 = idle
  heroFacing = 1;
  lilyMat: THREE.ShaderMaterial;
  lily: THREE.Mesh;
  private bowlsMat: THREE.ShaderMaterial;
  bowls: THREE.Mesh;
  bowlGroup = new THREE.Group();
  private bowlHolders: THREE.Group[] = [];
  private bowlPillars: THREE.Mesh[] = [];
  private bowlHitT = -1;
  bowlsIn = 0;
  private guide: THREE.Points;
  /** Far Sight: the predicted path as one continuous line (a ribbon in field units) */
  pathGeo!: THREE.BufferGeometry;
  pathMesh!: THREE.Mesh;
  private pathMat!: THREE.ShaderMaterial;
  private guideGeo: THREE.BufferGeometry;
  private guideMat: THREE.ShaderMaterial;
  particles: Particle[] = [];
  private pGeo: THREE.BufferGeometry;
  pMat: THREE.ShaderMaterial;
  private pPos: Float32Array;
  private pCol: Float32Array;
  private pSize: Float32Array;
  private pShape: Float32Array;
  time = 0;
  shake = 0;
  private kick = 0;
  bucketGlow = 0;
  private zoom = 1;
  get camZoom() { return this.zoom; }
  zoomTarget = 1;
  private finaleFollow = false;
  private focus = new THREE.Vector2(FIELD_W / 2, FIELD_H / 2);
  focusTarget = new THREE.Vector2(FIELD_W / 2, FIELD_H / 2);
  shock = new THREE.Vector4(0, 0, 0, 0);
  private viewW = 30;
  private viewH = 18;
  baseCenter = new THREE.Vector2(FIELD_W / 2, FIELD_H / 2);
  private game: Game | null = null;
  private finale = 0;
  finaleTarget = 0;
  lilyAlpha = 0;
  /** links already drawn: a count would miss new ones when old ones fade in the same frame */
  seenLinks = new WeakSet<object>();
  private parallax = 0;
  fieldRect = { x: 0, y: 0, w: 0, h: 0, scale: 1 };
  portrait = false;
  settings: Settings;
  private accent = new THREE.Color(1, 1, 1);

  constructor(readonly canvas: HTMLCanvasElement, settings: Settings) {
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
        uExposure: { value: 0.7 }, uFieldDim: { value: 0.3 }, uTime: { value: 0 }, uFinale: { value: 0 },
      },
    });
    this.paintMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.paintMat);
    this.paintMesh.renderOrder = -20;
    this.paintMesh.position.z = -40;
    this.paintMesh.frustumCulled = false;
    this.scene.add(this.paintMesh);

    // shader overlay on top of the painting (fireflies, light shafts, Grand Finale rays)
    this.bgMat = new THREE.ShaderMaterial({
      vertexShader: S.bgVert, fragmentShader: S.overlayFrag, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uAccent: { value: new THREE.Color() }, uVariant: { value: 0 }, uFinale: { value: 0 }, uBounds: { value: new THREE.Vector4() },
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
      uniforms: { uSize: { value: new THREE.Vector2(pw, ph) }, uPad: { value: new THREE.Vector2(pad, pad) }, uTime: { value: 0 }, uFinale: { value: 0 } },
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
      // hub: 420x300 px of art with room for its glow all round (50 px at the sides, 30 above and below)
      const hub = new THREE.Mesh(new THREE.PlaneGeometry(520 / PX, 360 / PX), mat(tex('hub.png')));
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
      // 600x230 px of art with 50 px of room for its glow all round
      const bowl = new THREE.Mesh(new THREE.PlaneGeometry(700 / PX, 330 / PX), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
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

    // Grand Finale bowls: five enamel bowls in the catch bowl's style, gold pillars between them,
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
      // pillar: 90x330 px of art with 30 px of room for its glow all round
      const pg = new THREE.PlaneGeometry(150 / PXB, 390 / PXB), pm = spriteMat('bowl_pillar.png');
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
      // it peeks half out of the barrel
      const muzzle = { value: new THREE.Vector3() };
      for (const m of [plain, fire]) { m.transparent = true; m.depthTest = false; clipAtMuzzle(m, muzzle, LAUNCHER_SCALE); }
      const ball = new THREE.Mesh(this.ballGeo, plain);
      ball.renderOrder = 12;
      const sprite = (o: number) => {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false }));
        sp.renderOrder = o;
        return sp;
      };
      const glow = sprite(11), halo = sprite(13);
      this.scene.add(glow, ball, halo);
      this.loaded = { muzzle, ball, glow, halo, plain, fire };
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
        uVignette: { value: 0.6 }, uFinale: { value: 0 }, uSlow: { value: 0 }, uAspect: { value: new THREE.Vector2(1, 1) },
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
    this.publishBallPicture();
  }

  /**
   * The game ball as a picture for the HUD's ball tube: drawn once with the ball's own geometry, material, lights,
   * environment and tone mapping, read back and cut round. Handed to CSS as --ball-img; without it (WebGL refused
   * to draw or read back) the tube keeps its painted fallback ball.
   */
  private publishBallPicture(size = 96) {
    const r = this.renderer;
    const pr = r.getPixelRatio();
    const big = Math.min(size * 2, Math.floor(r.domElement.width), Math.floor(r.domElement.height));
    if (big < 16) return;
    const prevViewport = r.getViewport(new THREE.Vector4()), prevScissor = r.getScissor(new THREE.Vector4());
    const prevScissorTest = r.getScissorTest(), prevTarget = r.getRenderTarget();
    try {
      const scene = new THREE.Scene();
      scene.environment = this.scene.environment;
      scene.environmentIntensity = this.scene.environmentIntensity;
      for (const o of this.scene.children) if (o instanceof THREE.Light) scene.add(o.clone());
      scene.add(new THREE.Mesh(this.ballGeo, this.ballMat));
      const cam = new THREE.OrthographicCamera(-BALL_R, BALL_R, BALL_R, -BALL_R, 0.1, 200);
      cam.position.z = 50;
      r.setRenderTarget(null);
      r.setViewport(0, 0, big / pr, big / pr);
      r.setScissor(0, 0, big / pr, big / pr);
      r.setScissorTest(true);
      r.render(scene, cam);
      const gl = r.getContext(), px = new Uint8Array(big * big * 4);
      gl.readPixels(0, 0, big, big, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const raw = document.createElement('canvas');
      raw.width = raw.height = big;
      const rg = raw.getContext('2d')!, img = rg.createImageData(big, big);
      for (let y = 0; y < big; y++) img.data.set(px.subarray((big - 1 - y) * big * 4, (big - y) * big * 4), y * big * 4); // GL rows run bottom up
      rg.putImageData(img, 0, 0);
      const out = document.createElement('canvas');
      out.width = out.height = size;
      const og = out.getContext('2d')!;
      og.beginPath();
      og.arc(size / 2, size / 2, size / 2 - 0.5, 0, Math.PI * 2);
      og.clip();
      og.drawImage(raw, 0, 0, size, size);
      document.documentElement.style.setProperty('--ball-img', `url(${out.toDataURL('image/png')})`);
    } catch (e) {
      console.warn('ball picture for the HUD failed', e);
    } finally {
      r.setScissorTest(prevScissorTest);
      r.setScissor(prevScissor);
      r.setViewport(prevViewport);
      r.setRenderTarget(prevTarget);
    }
  }

  /** Render resolution: the device pixel ratio, capped by quality and by a pixel budget
   *  (a big high-density tablet screen in fullscreen is 4+ megapixels), times the adaptive scale.
   *  A PC on High gets every pixel of its screen up to 4K, and no adaptive scale. */
  private applyResolution(w: number, h: number) {
    const s = this.settings;
    const full = this.fullRes();
    const scale = full ? 1 : this.resScale;
    const cap = full ? Infinity : s.quality === 'high' ? 2 : s.quality === 'medium' ? 1.5 : 1;
    const budget = full ? 8.5e6 : s.quality === 'high' ? 3.2e6 : s.quality === 'medium' ? 2e6 : 1.1e6;
    let dpr = Math.min(window.devicePixelRatio || 1, cap, Math.sqrt(budget / Math.max(1, w * h)));
    dpr = Math.max(0.5, dpr * scale);
    this.renderer.setPixelRatio(dpr);
    // anti-aliasing: 4x MSAA on the scene targets (off on low quality, or once the adaptive
    // scale had to step down a lot, to spare weak GPUs)
    const samples = s.antialias !== false && s.quality !== 'low' && scale > 0.7 ? 4 : 0;
    for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (t.samples !== samples) { t.samples = samples; t.dispose(); }
    }
  }

  /** Always sharp: a PC (its main pointer is a mouse or touchpad) with graphics quality High. */
  private fullRes() { return this.settings.quality === 'high' && !isTouch(); }

  /** Adaptive resolution (not on a PC with High, see fullRes): frames that take too long lower the render scale; a device that
   *  keeps up again gets one careful step back up. */
  private resScale = 1;
  private perf = { sum: 0, n: 0, holdUntil: 0, upFailed: false, lastUp: 0 };
  adapt(ms: number, targetMs = 1000 / 60) {
    const P = this.perf, now = performance.now();
    if (this.fullRes()) return;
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
    this.pegTurns.clear();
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
    this.finale = this.finaleTarget = 0;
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
    this.finale = this.finaleTarget = 0;
    this.particles.length = 0;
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

  cannonKick() { this.kick = 1; this.heroAttack = 0; }

  bucketFlash() { this.bucketGlow = 1.5; }

  finaleBowlHit(i: number) { this.bowlsMat.uniforms.uHit.value = i; this.bowlHitT = 0; }

  // ---------- frame ----------

  render(dt: number, opts: { aiming: boolean; guide: { x: number; y: number }[]; guideExtended: boolean; guideHits?: { x: number; y: number }[] }) {
    this.time += dt;
    const g = this.game;
    const t = this.time;

    // camera
    // after the winning hit the camera stays close and rides along with the ball down to the Grand Finale bowls
    const follow = !!g && g.finaleActive && g.balls.length > 0 && !g.slowMoActive;
    if (follow) this.zoomTarget = 2.1;
    else if (this.finaleFollow) this.zoomTarget = 1;
    this.finaleFollow = follow;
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
    pu0.uFinale.value = this.finale;
    this.bgMesh.position.set(fx, fy, -30);
    this.bgMesh.scale.set(hw * 2 + 1, hh * 2 + 1, 1);
    const bu = this.bgMat.uniforms;
    bu.uTime.value = t;
    (bu.uBounds.value as THREE.Vector4).set(fx - hw, fy - hh, fx + hw, fy + hh);
    this.finale += (this.finaleTarget - this.finale) * Math.min(1, dt * 2);
    bu.uFinale.value = this.finale;
    this.panelMat.uniforms.uTime.value = t;
    this.panelMat.uniforms.uFinale.value = this.finale;

    for (const m of [this.lilyMat, this.bowlsMat, this.guideMat, this.pathMat, this.fireMat, this.arrowMat]) m.uniforms.uTime.value = t;
    this.bowlsMat.uniforms.uAlpha.value = this.finale;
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
    if (this.bowls.visible && this.finale > 0.5) {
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
    pu.uFinale.value = this.finale;
    pu.uSlow.value = (this.zoom - 1) / 1.1;
    pu.uAberr.value = this.shake * 1.5 + this.finale * 0.4;

    // hidden page: everything above goes on, only the picture nobody sees is not drawn
    if (!document.hidden) this.composer.render(dt);
  }

  m4 = new THREE.Matrix4();
  q = new THREE.Quaternion();
  sc = new THREE.Vector3();
  pos = new THREE.Vector3();
  col = new THREE.Color();
  zAxis = new THREE.Vector3(0, 0, 1);

  // ---------- boss ----------
  /** one face and shadow per boss (a twin map has two), each with its own copy of the material */
  bossViews: { mesh: THREE.Mesh; shadow: THREE.Mesh; mat: THREE.ShaderMaterial; shield: THREE.Mesh }[] = [];
  bossMat = new THREE.ShaderMaterial({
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

  dispose() {
    this.renderer.dispose();
  }
}

// ---- the Renderer's methods kept in files of their own ----
// Meshes built per level, effects, trails and the aim path, and a game's frame on the field are objects of methods
// that work on the Renderer as `this` (see src/methods.ts). Members those files use are not `private`.
type FieldViewMethods = typeof fieldViewMethods;
type TrailMethods = typeof trailMethods;
type EffectMethods = typeof effectMethods;
type MeshMethods = typeof meshMethods;
export interface Renderer extends MeshMethods, EffectMethods, TrailMethods, FieldViewMethods {}
addMethods(Renderer, meshMethods);
addMethods(Renderer, effectMethods);
addMethods(Renderer, trailMethods);
addMethods(Renderer, fieldViewMethods);
