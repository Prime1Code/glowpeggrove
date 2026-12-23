// What the renderer draws with: peg colours, the textures it paints itself (shadow, glow, crystal shield), the
// sprite material of round pegs, the shapes of flippers and curved bricks, and a few limits.

import * as THREE from 'three';
import { type FlipperGeom } from '../game/rules';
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

export const MAX_PARTICLES = 6000;
export const BASE = import.meta.env.BASE_URL;

export interface Particle {
  x: number; y: number; vx: number; vy: number; life: number; max: number; size: number;
  r: number; g: number; b: number; grav: number; drag: number; shape: number; grow: number;
}

/** Soft round shadow texture generated on a canvas. */
export function shadowTexture() {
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
/** Hides the part of the waiting ball that is still inside the barrel: everything above the near rim of the muzzle's
 *  opening. `muzzle`: x, y of the ball's place and the barrel's angle. The opening is measured on barrel.png (250 px per
 *  unit): its middle 2 px below the ball's place, 44 px half wide, 10 px half high. */
export function clipAtMuzzle(m: THREE.Material, muzzle: { value: THREE.Vector3 }, scale: number) {
  const px = (n: number) => ((n / 250) * scale).toFixed(5);
  const atEnd = (src: string, code: string) => { const i = src.lastIndexOf('}'); return `${src.slice(0, i)}${code}\n}`; };
  m.onBeforeCompile = (s) => {
    s.uniforms.uMuzzle = muzzle;
    s.vertexShader = 'uniform vec3 uMuzzle; varying vec2 vMuzzle;\n' + atEnd(s.vertexShader, `
  vec2 mzD = (modelMatrix * vec4(position, 1.)).xy - uMuzzle.xy;
  float mzC = cos(uMuzzle.z), mzS = sin(uMuzzle.z);
  vMuzzle = vec2(mzC * mzD.x + mzS * mzD.y, mzC * mzD.y - mzS * mzD.x);`);
    s.fragmentShader = 'varying vec2 vMuzzle;\n' + atEnd(s.fragmentShader, `
  float mzX = vMuzzle.x / ${px(44)};
  float mzRim = ${px(10)} * sqrt(max(0., 1. - mzX * mzX)) - ${px(2)};
  gl_FragColor.a *= 1. - smoothstep(-${px(1.5)}, ${px(1.5)}, vMuzzle.y - mzRim);`);
  };
}

export function glowTexture() {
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
export function shieldTexture() {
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
export function flipperShape(F: FlipperGeom, grow = 0) {
  const r0 = F.r0 + grow, r1 = F.r1 + grow, L = F.len;
  const sh = new THREE.Shape();
  const a = Math.asin((r0 - r1) / L); // tangent angle between the two end circles
  sh.absarc(0, 0, r0, Math.PI / 2 - a, Math.PI * 1.5 + a, false);
  sh.absarc(L, 0, r1, -Math.PI / 2 + a, Math.PI / 2 - a, false);
  sh.closePath();
  return new THREE.ShapeGeometry(sh, 24);
}

export const KIND_INDEX: Record<string, number> = { blue: 0, orange: 1, green: 2, purple: 3, gold: 4, bomb: 5, ice: 6, portal: 7, red: 8 };

/** The hero standing on the launcher (left out for now: the score plate sits over the cannon). */
export const SHOW_HERO = false;

/**
 * Sprite shader for instanced pegs. The atlas holds the six peg colours
 * (round: side by side, bricks: stacked). `shadow` renders the same sprite as a
 * soft dark silhouette for the drop shadow. Lit pegs brighten and bloom.
 */
export function spriteMaterial(round: boolean, shadow: boolean) {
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
export function brickStrip(len: number, bend: number, thick: number, capU: number) {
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
export const PATH_MAX = 1200;
