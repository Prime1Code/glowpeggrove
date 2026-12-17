// The ball trails a won Mastery tier unlocks (see src/balltrails.ts): the ribbon behind the ball and the motes it sheds.
// Each follows the Grand Finale trail (trailFrag in shaders.ts): a solid ribbon in full colour, opaque in the middle,
// soft to its edge, white near the ball, fading to its tail. Colours are premultiplied (drawn with ONE,
// ONE_MINUS_SRC_ALPHA): an alpha below a colour's brightness adds light.

const HEAD = /* glsl */ `
precision highp float;
uniform float uTime;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453123); }
vec3 hsv(float h, float s, float v){ vec3 k = clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); return v*mix(vec3(1.),k,s); }
float edgeA(float r){ return smoothstep(1., .45, r); }
vec3 rainbow(float h){ return clamp(abs(mod(h*6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.); }
`;
/** the ribbon: vSide across it (-1 one edge, +1 the other), vT its age (0 at the ball, 1 at the tail), vS the distance
 *  the ball had flown there (patterns stay on the path) */
export const ballTrailVert = /* glsl */ `
attribute float aSide; attribute float aT; attribute float aS; varying float vSide; varying float vT; varying float vS;
void main(){ vSide = aSide; vT = aT; vS = aS; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const RIB = /* glsl */ `varying float vSide; varying float vT; varying float vS;
`;
export const trailPointVert = /* glsl */ `
attribute float aSize; attribute float aAge; attribute float aSeed; attribute float aRot; uniform float uScale;
varying float vAge; varying float vSeed; varying float vRot; varying float vPx;
void main(){ vAge = aAge; vSeed = aSeed; vRot = aRot; vPx = aSize*uScale; gl_PointSize = vPx;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

export type TrailId = 'standard' | 'firefly' | 'bloom' | 'gold' | 'aurora' | 'star';
export interface TrailFx {
  /** half width (field units), how fast it narrows to the tail, how long a piece of it lasts (s) */
  halfW: number; pow: number; life: number;
  ribbon: string; mote: string;
  /** motes per field unit flown */
  rate: number;
}
export const TRAIL_FX: Record<TrailId, TrailFx> = {
  // the Standard trail every ball wears: the sparks every ball has had all along (the field's own particles, see
  // fieldview.ts), no ribbon
  standard: { halfW: 0, pow: 1, life: 0, rate: 0, ribbon: '', mote: '' },
  // Mastery I: a fine thread of lime light pulsing along; fireflies stay in the air behind the ball, rise slowly and
  // blink, each in its own rhythm
  firefly: { halfW: 0.11, pow: 0.7, life: 0.45, rate: 1.5,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float r = min(1., abs(vSide)), f = 1.-vT;
  vec3 col = mix(vec3(.93, 1., .62), vec3(.55, .95, .45), smoothstep(.05, .6, vT));
  col = mix(col, vec3(.3, .8, .62), smoothstep(.6, 1., vT));
  float pulse = .75 + .25*sin(vS*3. - uTime*3.5);
  col = mix(col, vec3(1.), .2 + .4*(1.-smoothstep(0., .2, vT)));
  float a = edgeA(r)*f*.8*pulse;
  gl_FragColor = vec4(col*a, a*.85);
}`,
    mote: HEAD + /* glsl */ `
varying float vAge; varying float vSeed; varying float vRot; varying float vPx;
void main(){ vec2 p = gl_PointCoord*2.-1.; float d = dot(p, p);
  float px = 2./vPx;
  float blink = smoothstep(-.2, .9, sin(uTime*(2.2 + vSeed*2.) + vSeed*40.));
  float fade = smoothstep(0., .1, vAge)*smoothstep(1., .6, vAge);
  float core = exp(-d/(px*px*6. + .02));
  float halo = exp(-d*4.)*.8;
  float a = (core + halo*blink)*fade*(.35 + .65*blink);
  vec3 col = mix(vec3(.85, 1., .3), vec3(1., 1., .88), core);
  gl_FragColor = vec4(col*a, a*.35); }` },
  bloom: { halfW: 0.18, pow: 0.65, life: 0.55, rate: 1.6,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, r = min(1., abs(vSide)), f = 1.-vT;
  // blossom pink into rose into lilac, with a soft silk shimmer
  vec3 col = mix(vec3(1., .72, .84), vec3(1., .38, .64), smoothstep(.05, .45, vT));
  col = mix(col, vec3(.72, .45, 1.), smoothstep(.45, 1., vT));
  float silk = .5 + .5*sin(vS*2.6 + x*1.6 - uTime*2.2);
  col = mix(col, vec3(1.), .14 + .4*(1.-smoothstep(0., .25, vT)) + silk*.12);
  float a = edgeA(r)*f*.9;
  gl_FragColor = vec4(col*a, a);
}`,
    mote: HEAD + /* glsl */ `
varying float vAge; varying float vSeed; varying float vRot; varying float vPx;
void main(){ vec2 p = gl_PointCoord*2.-1.;
  float c = cos(vRot), s = sin(vRot);
  vec2 q = vec2(c*p.x - s*p.y, s*p.x + c*p.y);
  float turn = abs(cos(uTime*1.8 + vSeed*9.));                 // the petal tumbles
  q.x /= max(.55, turn);
  float aa = 2.5/vPx;
  // a cherry petal: a rounded drop, narrow at the stem (bottom), with a little notch at the tip
  float yy = q.y*.92;
  float halfw = .52*sqrt(max(0., 1.-yy*yy))*(.62 + .38*smoothstep(-1., .4, yy));
  float body = 1.-smoothstep(-aa, aa, abs(q.x) - halfw);
  body *= 1.-smoothstep(-aa, aa, abs(yy) - .97);
  float notch = smoothstep(-aa, aa, length(q - vec2(0., .98)) - .2);
  float petal = body*notch;
  float edge = clamp(abs(q.x)/max(halfw, .01), 0., 1.);
  vec3 col = mix(vec3(1., .6, .76), vec3(1., .95, .97), smoothstep(-.9, .7, q.y));   // deeper pink at the stem
  col = mix(col, vec3(1., .7, .82), edge*edge*.5);
  col += vec3(.08)*exp(-q.x*q.x/(aa*aa*2.+.002))*smoothstep(.8, -.6, q.y);           // a fine vein
  col *= .8 + .2*turn;                                                              // light as it turns
  float fade = smoothstep(0., .08, vAge)*smoothstep(1., .7, vAge);
  float a = petal*fade;
  gl_FragColor = vec4(col*a, a); }` },
  gold: { halfW: 0.18, pow: 0.6, life: 0.55, rate: 4.5,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, r = min(1., abs(vSide)), f = 1.-vT;
  // bright gold into deep amber; a satin sheen sweeps along it
  // (kept below white so the bloom does not wash the yellow out)
  vec3 col = mix(vec3(1., .84, .16), vec3(1., .6, .06), smoothstep(.05, .5, vT));
  col = mix(col, vec3(.85, .32, .04), smoothstep(.5, 1., vT));
  float s = fract(vS*.5 - uTime*1.1 + x*.1);
  float sheen = exp(-pow((s-.5)/.07, 2.));
  col *= .72 + .22*smoothstep(1., 0., r);                    // round, like a ribbon of metal
  col = mix(col, vec3(1., .95, .7), .05 + .22*(1.-smoothstep(0., .25, vT)) + sheen*.3);
  float a = edgeA(r)*f*.88;
  gl_FragColor = vec4(col*a, a);
}`,
    mote: HEAD + /* glsl */ `
varying float vAge; varying float vSeed; varying float vRot; varying float vPx;
void main(){ vec2 p = gl_PointCoord*2.-1.;
  float px = 2./vPx;                                            // one pixel in point units
  float tw = .5 + .5*sin(uTime*9. + vSeed*50.);
  float len = 1.-smoothstep(.0, 1., length(p));
  float spikes = (exp(-abs(p.x)/(px*.9))*pow(max(0., 1.-abs(p.y)), 3.) + exp(-abs(p.y)/(px*.9))*pow(max(0., 1.-abs(p.x)), 3.));
  float glow = exp(-dot(p, p)*9.)*.3;
  float core = exp(-dot(p, p)/(px*px*4.));
  float fade = smoothstep(0., .12, vAge)*smoothstep(1., .55, vAge);
  float a = (spikes*tw*.75 + glow + core*.8)*fade;
  vec3 col = mix(vec3(1., .74, .12), vec3(1., .92, .55), clamp(core + spikes*.5, 0., 1.));
  gl_FragColor = vec4(col*a, a*.4); }` },
  aurora: { halfW: 0.27, pow: 0.5, life: 0.7, rate: 1.2,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, r = min(1., abs(vSide)), f = 1.-vT;
  // teal into blue into violet across its length, a pink fringe on one side, soft rays waving through it
  float w = .14*sin(vS*1.3 - uTime*1.4);
  float y = clamp(x - w, -1., 1.);
  vec3 col = mix(vec3(.05, 1., .62), vec3(.12, .45, 1.), smoothstep(.05, .5, vT));
  col = mix(col, vec3(.6, .2, 1.), smoothstep(.5, 1., vT));
  col = mix(col, vec3(1., .2, .7), smoothstep(.1, .9, y)*.75);
  float rays = .8 + .2*sin(vS*9. + sin(vS*1.7 + uTime*.8)*2.);
  float hem = exp(-pow((y + .45)/.22, 2.));                  // a bright lower hem
  col = col*rays + vec3(.4, 1., .8)*hem*.3;
  col = mix(col, vec3(1.), .02 + .2*(1.-smoothstep(0., .15, vT)));
  col *= 1.15;                                               // deep, saturated colours
  float a = edgeA(r)*f;
  gl_FragColor = vec4(col*a, a);
}`,
    mote: HEAD + /* glsl */ `
varying float vAge; varying float vSeed; varying float vRot; varying float vPx;
void main(){ vec2 p = gl_PointCoord*2.-1.; float r = length(p);
  float a = exp(-r*r*9.)*sin(3.14159*vAge)*.8;
  gl_FragColor = vec4(mix(vec3(.2, 1., .7), vec3(.6, .35, 1.), vSeed)*a, a*.3); }` },
  star: { halfW: 0.2, pow: 0.6, life: 0.6, rate: 3.2,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, r = min(1., abs(vSide)), f = 1.-vT;
  float h = fract(vT*1.3 - uTime*1.2);
  vec3 col = mix(rainbow(h), vec3(1.), .18 + .4*(1.-smoothstep(0., .25, vT)));
  vec2 g = vec2(vS*6., (x+1.)*2.);
  float rr = h2(floor(g)), tw = .5 + .5*sin(uTime*6. + rr*40.);
  float star = step(.78, rr)*exp(-dot(fract(g)-.5, fract(g)-.5)*70.)*tw;
  float a = edgeA(r)*f*.9;
  gl_FragColor = vec4(col*a + vec3(star*a), a);
}`,
    mote: HEAD + /* glsl */ `
varying float vAge; varying float vSeed; varying float vRot; varying float vPx;
void main(){ vec2 p = gl_PointCoord*2.-1.;
  float c = cos(vRot), s = sin(vRot); vec2 q = vec2(c*p.x - s*p.y, s*p.x + c*p.y);
  // a pop: grows fast, then shrinks away
  float k = smoothstep(0., .12, vAge)*(1. - smoothstep(.35, 1., vAge));
  float sc = mix(.35, 1., k);
  q /= sc;
  float spikes = exp(-abs(q.x)*22.)*exp(-abs(q.y)*1.6) + exp(-abs(q.y)*22.)*exp(-abs(q.x)*1.6);
  float diag = (exp(-abs(q.x+q.y)*18.)*exp(-abs(q.x-q.y)*4.) + exp(-abs(q.x-q.y)*18.)*exp(-abs(q.x+q.y)*4.))*.35;
  float core = exp(-dot(q,q)*20.);
  vec3 tint = mix(vec3(1.), vec3(.8, .75, 1.), vSeed*.6);
  float a = (spikes + diag + core*1.4)*k;
  gl_FragColor = vec4(tint*a, a*.3); }` },
};

/** A mote a trail sheds: place and speed in field units (y up), its age 0..1 over `life` seconds, its size in field
 *  units. Only drawn, never part of the game: plain Math.random is fine. */
export interface Mote { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; seed: number; rot: number; vr: number; drag: number; g: number; sway: number }
export function spawnMote(id: TrailId, x: number, y: number, vx: number, vy: number): Mote {
  const R = Math.random, a = R() * Math.PI * 2, o = R() * TRAIL_FX[id].halfW * 0.9;
  const q: Mote = { x: x + Math.cos(a) * o, y: y + Math.sin(a) * o, vx: 0, vy: 0, age: 0, life: 1, size: 0.15, seed: R(), rot: R() * 6.28, vr: 0, drag: 2, g: 0, sway: 0 };
  switch (id) {
    case 'standard': return q;
    case 'firefly': return Object.assign(q, { life: 1.3 + R() * 0.7, size: (13 + R() * 8) / 55, vx: (R() - 0.5) * 0.5, vy: 0.15 + R() * 0.3, drag: 1.2, sway: 0.8 });
    case 'bloom': return Object.assign(q, { life: 1.3 + R() * 0.8, size: (10 + R() * 5) / 55, vx: vx * 0.1 + (R() - 0.5) * 0.8, vy: vy * 0.05, g: -0.9, drag: 1.6, sway: 2.2, vr: (R() - 0.5) * 4 });
    case 'gold': return Object.assign(q, { life: 0.8 + R() * 0.6, size: (12 + R() * 14) / 55, vx: (R() - 0.5) * 0.5, vy: (R() - 0.5) * 0.3, g: -0.7, drag: 2.5 });
    case 'aurora': return Object.assign(q, { life: 0.9 + R() * 0.6, size: (6 + R() * 5) / 55, vx: (R() - 0.5) * 0.3, vy: 0.4 + R() * 0.4 });
    case 'star': return Object.assign(q, { life: 0.55 + R() * 0.45, size: ((R() < 0.2 ? 18 : 8) + R() * 6) / 55, vx: (R() - 0.5) * 0.5 - vx * 0.04, vy: (R() - 0.5) * 0.5 - vy * 0.04, rot: R() < 0.5 ? 0 : 0.785, drag: 3 });
  }
}
/** Moves the motes on by dt and drops the spent ones (in place). */
export function stepMotes(list: Mote[], dt: number, t: number) {
  let k = 0;
  for (const q of list) {
    q.age += dt / q.life;
    if (q.age >= 1) continue;
    const d = Math.exp(-q.drag * dt);
    q.vx *= d; q.vy *= d; q.vy += q.g * dt;
    if (q.sway) q.vx += Math.sin(t * 2.4 + q.seed * 20) * q.sway * dt;
    q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
    list[k++] = q;
  }
  list.length = k;
}
