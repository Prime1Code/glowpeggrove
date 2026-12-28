// The look of the ball trails (which reward unlocks which: src/data/trails.json, src/balltrails.ts): the ribbon behind
// the ball and the motes it sheds. The ribbon runs in full colour, white near the ball, fading to its tail. Colours are premultiplied (drawn with ONE,
// ONE_MINUS_SRC_ALPHA): an alpha below a colour's brightness adds light.

const HEAD = /* glsl */ `
precision highp float;
uniform float uTime;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453123); }
vec3 hsv(float h, float s, float v){ vec3 k = clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); return v*mix(vec3(1.),k,s); }
float sq(float v){ return v*v; }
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

export const TRAIL_IDS = ['standard', 'vine', 'firefly', 'bloom', 'aurora', 'gold', 'star', 'banner', 'map', 'tide', 'autumn', 'duel', 'storm', 'raven'] as const;
export type TrailId = (typeof TRAIL_IDS)[number];
export interface TrailFx {
  /** half width (field units), how fast it narrows to the tail, how long a piece of it lasts (s) */
  halfW: number; pow: number; life: number;
  ribbon: string; mote: string;
  /** motes per field unit flown */
  rate: number;
}
/** what every mote's shader has: its age, seed, turn and size; `spin` turns the point's own coordinates */
const V = /* glsl */ `varying float vAge; varying float vSeed; varying float vRot; varying float vPx;
vec2 spin(vec2 p){ float c = cos(vRot), s = sin(vRot); return vec2(c*p.x - s*p.y, s*p.x + c*p.y); }
`;
const FADE = `smoothstep(0., .08, vAge)*smoothstep(1., .65, vAge)`;
export const TRAIL_FX: Record<TrailId, TrailFx> = {
  // the Standard trail every ball wears: the sparks every ball has had all along (the field's own particles, see
  // fieldview.ts), no ribbon
  standard: { halfW: 0, pow: 1, life: 0, rate: 0, ribbon: '', mote: '' },
  // two vines winding about each other, leaves coming loose, now and then a white blossom
  vine: { halfW: 0.3, pow: 0.35, life: 0.8, rate: 2.4,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, f = 1.-vT, w = .55*sin(vS*3.4);
  float s1 = exp(-sq((x - w)/.17)), s2 = exp(-sq((x + w)/.13));
  float over = step(0., cos(vS*3.4));                                  // the stems pass over and under each other
  vec3 c1 = mix(vec3(.1, .8, .32), vec3(.02, .42, .2), smoothstep(0., .8, vT)), c2 = mix(vec3(1., .95, .62), vec3(.75, .72, .2), vT);
  float a1 = s1, a2 = s2*.9;
  vec3 col = mix(c1*a1 + c2*a2*(1.-a1), c2*a2 + c1*a1*(1.-a2), over);
  float a = a1 + a2*(1.-a1), glow = exp(-x*x*3.)*.28*edgeA(abs(x));
  col += vec3(.2, .9, .3)*glow; col += vec3(1.)*s1*.35*(1.-smoothstep(0., .2, vT));
  float k = smoothstep(0., .35, f);
  gl_FragColor = vec4(col*k, (a*.95 + glow*.3)*k);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = spin(gl_PointCoord*2.-1.); float aa = 2.5/vPx, k = ${FADE}; p /= mix(.3, 1., smoothstep(0., .18, vAge));
  if (vSeed > .82) {                                                   // now and then a small white blossom
    float an = atan(p.y, p.x), r = length(p)*1.25, e = .62 + .3*cos(an*5.);
    float b = 1.-smoothstep(-aa, aa, r - e), m = 1.-smoothstep(-aa, aa, r - .24);
    vec3 col = mix(mix(vec3(1.), vec3(.8, 1., .8), r), vec3(1., .8, .15), m); gl_FragColor = vec4(col*b*k, b*k); return; }
  float y = p.y, hw = .5*(1.-y*y)*(1. - .35*y);                          // a leaf with its midrib
  float b = (1.-smoothstep(-aa, aa, abs(p.x) - hw))*step(abs(y), 1.);
  vec3 col = mix(vec3(.1, .55, .16), vec3(.62, .95, .3), smoothstep(-.6, .9, p.x + y*.5 + vSeed*.5));
  col = mix(col, vec3(.9, 1., .65), exp(-sq(p.x/(aa*.9 + .02)))*.8);
  gl_FragColor = vec4(col*b*k, b*k); }` },
  // three threads of light weaving about each other, glowing pollen; fireflies with beating wings and a lantern that blinks
  firefly: { halfW: 0.25, pow: 0.5, life: 0.65, rate: 2.2,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, f = 1.-vT;
  float w1 = .16*sin(vS*2.1 - uTime*1.2), w2 = .5*sin(vS*1.7 + uTime*1.5 + 1.), w3 = -.5*sin(vS*2.3 - uTime*1.1);
  float p1 = .7 + .3*sin(vS*3. - uTime*4.), p2 = .35 + .65*sq(sin(vS*1.4 - uTime*2.5)), p3 = .35 + .65*sq(sin(vS*1.1 + uTime*2.));
  float t1 = exp(-sq((x - w1)/.12))*p1, t2 = exp(-sq((x - w2)/.055))*p2, t3 = exp(-sq((x - w3)/.055))*p3;   // one thread of light, two finer ones weaving about it
  vec3 col = mix(vec3(1., 1., .55), vec3(.6, .95, .2), smoothstep(0., .5, vT)); col = mix(col, vec3(.15, .7, .5), smoothstep(.5, 1., vT));
  float haze = exp(-x*x*4.5)*.3*edgeA(abs(x));
  vec2 g = vec2(vS*7., (x + 1.)*3.5); float r = h2(floor(g)), tw = .5 + .5*sin(uTime*5. + r*50.);
  float dust = step(.8, r)*exp(-dot(fract(g) - .5, fract(g) - .5)*45.)*tw;                       // glowing pollen
  vec3 c = col*(t1 + (t2 + t3)*.8 + haze) + vec3(1., 1., .8)*(dust*.9 + t1*.5*(1.-smoothstep(0., .25, vT)));
  float a = clamp(t1*.85 + (t2 + t3)*.6 + haze*.35 + dust*.6, 0., 1.); c = min(c, vec3(1.7*a)); f = smoothstep(0., .7, f);
  gl_FragColor = vec4(c*f, a*f);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = gl_PointCoord*2.-1.; float aa = 2./vPx, k = smoothstep(0., .1, vAge)*smoothstep(1., .7, vAge);
  float blink = smoothstep(-.3, .8, sin(uTime*(2.2 + vSeed*2.) + vSeed*40.));
  if (vSeed > .55) {                                                                             // pollen drifting
    float d = dot(p, p), a = (exp(-d*30.) + exp(-d*5.)*.3)*k*(.4 + .6*blink); gl_FragColor = vec4(vec3(.9, 1., .5)*a, a*.4); return; }
  vec2 q = p*2.3; q.x += .25*sin(vSeed*30.)*q.y;                                                 // the firefly: body, beating wings, lantern
  float beat = .45 + .3*sin(uTime*32. + vSeed*60.);
  vec2 wg = vec2(abs(q.x) - .42, q.y + .38); wg = vec2(wg.x*.9 + wg.y*beat, wg.y*.9 - wg.x*beat);
  float wing = (1.-smoothstep(1. - aa*5., 1. + aa*5., length(wg/vec2(.46, .2))))*.8;
  float body = 1.-smoothstep(1. - aa*6., 1. + aa*6., length((q + vec2(0., .22))/vec2(.13, .3)));
  float lan = exp(-dot(q - vec2(0., .22), q - vec2(0., .22))*13.), halo = exp(-dot(p - vec2(0., .1), p - vec2(0., .1))*5.)*.3;
  vec3 c = vec3(.75, 1., .95)*wing; float a = wing; c = mix(c, vec3(.3, .16, .05), body); a = max(a, body);
  float g = lan*(.45 + .55*blink) + halo*blink; c += mix(vec3(.75, 1., .15), vec3(1., 1., .75), lan)*g*.85; a = clamp(a + g*.45, 0., 1.);
  gl_FragColor = vec4(c*k, a*k); }` },
  // silk with folds, a golden hem and blossoms woven in; petals and whole blossoms tumble and sink
  bloom: { halfW: 0.28, pow: 0.45, life: 0.7, rate: 2.3,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, r = abs(x), f = 1.-vT;
  float e = .8 + .07*sin(vS*5. + sign(x)*1.6 - uTime*2.);                                         // a petal-soft, waving edge
  float fold = .5 + .5*sin(vS*2.8 + x*1.5 - uTime*2.4), fine = .5 + .5*sin(vS*8. + x*4. - uTime*3.);
  vec3 col = mix(vec3(1., .62, .8), vec3(1., .26, .56), smoothstep(.05, .45, vT)); col = mix(col, vec3(.6, .32, 1.), smoothstep(.45, 1., vT));
  col *= .7 + .3*fold; col = mix(col, vec3(1., .93, .97), sq(sq(fold))*.55 + sq(sq(fine))*.12);
  float seam = exp(-sq((r - e + .1)/.05)); col = mix(col, vec3(1., .9, .72), seam*.85);            // a fine golden-cream hem
  float cell = floor(vS*1.25), u = fract(vS*1.25) - .5; vec2 q = vec2(u*2.9, x + .25*(h2(vec2(cell, 2.))*2. - 1.));   // blossoms woven into the silk
  float an = atan(q.y, q.x) + h2(vec2(cell, 5.))*6.28, fl = 1.-smoothstep(-.05, .05, length(q) - (.33 + .13*cos(an*5.)));
  col = mix(col, vec3(1., .96, .98), fl*.8); col = mix(col, vec3(1., .72, .2), (1.-smoothstep(.07, .13, length(q)))*.95);
  col = mix(col, vec3(1.), .4*(1.-smoothstep(0., .16, vT)));
  float a = (1.-smoothstep(e - .05, e + .06, r))*smoothstep(0., .55, f)*.93;
  gl_FragColor = vec4(col*a, a);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = spin(gl_PointCoord*2.-1.); float aa = 2.5/vPx, k = ${FADE}, turn = abs(cos(uTime*1.8 + vSeed*9.));
  if (vSeed > .72) {                                                                              // a whole cherry blossom
    float an = atan(p.y, p.x), r = length(p), c5 = cos(an*5.), e = .7 + .22*c5 - .1*smoothstep(.93, 1., c5);
    float b = 1.-smoothstep(-aa, aa, r - e); vec3 col = mix(vec3(1., .42, .66), vec3(1., .93, .97), smoothstep(.1, .75, r));
    col = mix(col, vec3(1., .5, .7), smoothstep(-.7, -1., c5)*.5);
    float st = exp(-sq((r - .34)/.05))*step(.5, .5 + .5*cos(an*10.)); col = mix(col, vec3(1., .8, .25), max(st, 1.-smoothstep(.1, .16, r)));
    gl_FragColor = vec4(col*b*k, b*k); return; }
  p.x /= max(.4, turn); float yy = p.y*.92, hw = .56*sqrt(max(0., 1.-yy*yy))*(.6 + .4*smoothstep(-1., .4, yy));
  float b = (1.-smoothstep(-aa, aa, abs(p.x) - hw))*(1.-smoothstep(-aa, aa, abs(yy) - .97))*smoothstep(-aa, aa, length(p - vec2(0., .98)) - .22);
  vec3 col = mix(vec3(1., .42, .66), vec3(1., .92, .96), smoothstep(-.9, .6, p.y)); col = mix(col, vec3(1., .6, .78), sq(clamp(abs(p.x)/max(hw, .01), 0., 1.))*.6);
  col *= .74 + .26*turn; gl_FragColor = vec4(col*b*k, b*k); }` },
  // two curtains of light, one before the other, with rays and a bright hem; stars shine through
  aurora: { halfW: 0.4, pow: 0.4, life: 0.85, rate: 1.5,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, r = abs(x), f = 1.-vT;
  float w = .3*sin(vS*1.1 - uTime*1.3) + .12*sin(vS*2.7 + uTime*1.7), w2 = .35*sin(vS*.9 + uTime*1.1 + 2.);
  float y = x - w, y2 = x - w2;                                                                   // two curtains, one before the other
  float c1 = smoothstep(-.42, -.3, y)*exp(-max(y + .3, 0.)*1.9), c2 = smoothstep(-.5, -.3, -y2)*exp(-max(.3 - y2, 0.)*2.)*.95;
  float rays = .55 + .45*sin(vS*13. + sin(vS*2.3 + uTime)*3.)*sin(vS*5.7 - uTime*1.3), rays2 = .6 + .4*sin(vS*9. - sin(vS*1.9 - uTime)*3.);
  vec3 a1 = mix(vec3(.02, .9, .5), vec3(.04, .3, 1.), smoothstep(-.25, .15, y + vT*.35)); a1 = mix(a1, vec3(.55, .06, 1.), smoothstep(.05, .6, y + vT*.55));
  vec3 a2 = mix(vec3(1., .08, .55), vec3(.55, .08, 1.), smoothstep(0., .8, vT));
  float hem = exp(-sq((y + .3)/.09));
  float ed = smoothstep(1., .7, r);
  vec3 col = (a1*c1*(.55 + .6*rays) + a2*c2*rays2 + vec3(.35, 1., .75)*hem*.45)*ed;
  vec2 g = vec2(vS*5., (x + 1.)*3.); float h = h2(floor(g)), st = step(.84, h)*exp(-dot(fract(g) - .5, fract(g) - .5)*110.)*(.5 + .5*sin(uTime*4. + h*60.))*ed;   // the night's stars shine through
  col += vec3(st); col += vec3(.5, 1., .9)*exp(-x*x*9.)*(1.-smoothstep(0., .12, vT))*.35;
  float a = clamp((c1*.8 + c2*.6 + hem*.5)*ed + st, 0., 1.); col = min(col, vec3(1.15*a)); f = smoothstep(0., .7, f);
  gl_FragColor = vec4(col*f, a*.92*f);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = gl_PointCoord*2.-1.; float r = length(p), px = 2./vPx, k = sin(3.14159*vAge);
  vec3 tint = vSeed < .4 ? vec3(.2, 1., .7) : vSeed < .75 ? vec3(.3, .6, 1.) : vec3(1., .35, .85);
  float tw = .45 + .55*sin(uTime*(4. + vSeed*5.) + vSeed*50.);
  float ray = exp(-abs(p.x)/(px*.8 + .03))*pow(max(0., 1.-abs(p.y)), 3.) + exp(-abs(p.y)/(px*.8 + .03))*pow(max(0., 1.-abs(p.x)), 3.);
  float c = exp(-r*r*50.), g = exp(-r*r*6.)*.4, a = (ray*tw*.8 + c + g)*k*smoothstep(1., .8, r);
  gl_FragColor = vec4(mix(tint, vec3(1.), clamp(c + ray*.35, 0., 1.))*a, a*.35); }` },
  // two cords of gold twisted into one, a sheen running over them; gold dust and little suns
  gold: { halfW: 0.29, pow: 0.4, life: 0.7, rate: 2.6,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, r = abs(x), f = 1.-vT;
  vec3 deep = vec3(.62, .22, .02), mid = vec3(1., .7, .07), hi = vec3(1., .93, .4);
  float ph = vS*4.4, w = .4*sin(ph), z = cos(ph), over = step(0., z);                             // two cords of gold twisted into one
  float d1 = (x - w)/.36, d2 = (x + w)/.36, b1 = sqrt(max(0., 1.-d1*d1)), b2 = sqrt(max(0., 1.-d2*d2));
  float l1 = b1*(.62 + .38*z)*(1. - .35*d1), l2 = b2*(.62 - .38*z)*(1. - .35*d2);
  float top = over > .5 ? (b1 > 0. ? l1 : l2) : (b2 > 0. ? l2 : l1), cord = max(step(.001, b1), step(.001, b2));
  float grain = .9 + .1*sin(vS*34. + x*9.);
  vec3 col = mix(deep, mid, smoothstep(.05, .6, top*grain)); col = mix(col, hi, smoothstep(.7, 1.1, top*grain)*.9);
  float a = max(smoothstep(0., .35, b1), smoothstep(0., .35, b2))*cord;
  float sw = fract(vS*.42 - uTime*.95), sheen = exp(-sq((sw - .5)/.06)); col = mix(col, vec3(1., .96, .75), sheen*.6*a);
  float glow = exp(-r*2.6)*.22*edgeA(r); col = col*a + vec3(1., .55, .08)*glow*(1.-a);
  col += vec3(1., .85, .5)*a*.35*(1.-smoothstep(0., .18, vT));
  float k = smoothstep(0., .6, f); col = mix(col, col*vec3(.95, .68, .4), smoothstep(.5, 1., vT));
  gl_FragColor = vec4(col*k, (a*.95 + glow*.35*(1.-a))*k);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = gl_PointCoord*2.-1.; float px = 2./vPx, aa = 2.5/vPx, fade = smoothstep(0., .1, vAge)*smoothstep(1., .6, vAge);
  if (vSeed > .8) {                                                                               // a little sun, turning
    p = spin(p); float an = atan(p.y, p.x), r = length(p), c = cos(an*8.);
    float d = 1.-smoothstep(-aa, aa, r - .4), ray = (1.-smoothstep(-aa, aa, r - (.62 + .3*c)))*step(.47, r);
    float a = max(d, ray); vec3 col = mix(vec3(1., .62, .06), vec3(1., .93, .55), d*smoothstep(.45, .0, length(p + vec2(.12, .12)))); if (ray > d) col = vec3(1., .72, .12);
    gl_FragColor = vec4(col*a*fade, a*fade); return; }
  float tw = .5 + .5*sin(uTime*9. + vSeed*50.);
  float sp = exp(-abs(p.x)/(px*.9 + .015))*pow(max(0., 1.-abs(p.y)), 3.) + exp(-abs(p.y)/(px*.9 + .015))*pow(max(0., 1.-abs(p.x)), 3.);
  float g = exp(-dot(p, p)*9.)*.2, c = exp(-dot(p, p)/(px*px*4. + .012)), a = (sp*tw*.9 + g + c*.9)*fade;
  gl_FragColor = vec4(mix(vec3(1., .68, .1), vec3(1., .95, .65), clamp(c + sp*.5, 0., 1.))*a, a*.4); }` },
  // the Grand Finale's rainbow in bands, white-rimmed, a gleam running down it; flashes and coloured stars
  star: { halfW: 0.31, pow: 0.4, life: 0.75, rate: 3.4,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, r = abs(x), f = 1.-vT;
  float wv = .1*sin(vS*2.4 - uTime*3.);
  float h = (x + wv)*.42 + .42 + vT*.35 - uTime*.35;                                               // the bow's bands lie across it and wander
  float band = .82 + .18*cos((x + wv)*.42*6.*6.2832);
  vec3 col = mix(rainbow(fract(h)), vec3(1.), .08)*band;
  float gl = fract(vS*.5 - uTime*1.3), gls = exp(-sq((gl - .5 + x*.08)/.05)); col = mix(col, vec3(1.), gls*.55);  // a gleam runs down it
  float ed = exp(-sq((r - .84)/.06)); col = mix(col, vec3(1.), ed*.75);
  vec2 g = vec2(vS*4.2, (x + 1.)*1.6 + .2); float rr = h2(floor(g)), tw = .5 + .5*sin(uTime*7. + rr*40.); vec2 q = fract(g) - .5;
  float st = step(.6, rr)*(exp(-abs(q.x)*26.)*exp(-abs(q.y)*7.) + exp(-abs(q.y)*26.)*exp(-abs(q.x)*7.) + exp(-dot(q, q)*90.))*tw;
  col = mix(col, vec3(1.), .55*exp(-x*x*2.)*(1.-smoothstep(0., .22, vT)));
  float a = (1.-smoothstep(.86, .98, r))*smoothstep(0., .65, f)*.94;
  gl_FragColor = vec4(col*a + vec3(st*a), a);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = spin(gl_PointCoord*2.-1.); float aa = 2.5/vPx, k = smoothstep(0., .12, vAge)*(1.-smoothstep(.45, 1., vAge)); p /= mix(.35, 1., k);
  if (vSeed > .5) {                                                                               // a solid five-pointed star in one of the bow's colours
    float an = atan(p.x, p.y), s = 6.28318/5., m = abs(mod(an + s*.5, s) - s*.5), r = length(p);
    vec2 q = r*vec2(cos(m), sin(m)); float d = dot(q - vec2(.88, 0.), normalize(vec2(.36, .61)));
    float b = 1.-smoothstep(-aa, aa, d), inn = 1.-smoothstep(-aa, aa*2., d + .13);
    vec3 col = mix(vec3(1.), rainbow(fract(vSeed*13.7)), inn*.8); float gl = exp(-r*r*3.)*.25; float a = max(b, gl)*smoothstep(0., .3, k);
    gl_FragColor = vec4(col*a, a*mix(.4, 1., b)); return; }
  float sp = exp(-abs(p.x)*22.)*exp(-abs(p.y)*1.8) + exp(-abs(p.y)*22.)*exp(-abs(p.x)*1.8);
  float dg = (exp(-abs(p.x + p.y)*18.)*exp(-abs(p.x - p.y)*4.) + exp(-abs(p.x - p.y)*18.)*exp(-abs(p.x + p.y)*4.))*.35, c = exp(-dot(p, p)*20.);
  float a = (sp + dg + c*1.4)*k*smoothstep(1.4, .9, length(p)); gl_FragColor = vec4(mix(vec3(1.), rainbow(fract(vSeed*9.)), .3)*a, a*.3); }` },
  // crimson silk with a golden trim, confetti
  banner: { halfW: 0.24, pow: 0.3, life: 0.65, rate: 4.2,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, r = abs(x), f = 1.-vT;
  float fold = .5 + .5*sin(vS*3.6 + x*.9 - uTime*4.);
  vec3 col = mix(vec3(.5, .0, .06), vec3(1., .1, .14), fold);
  col = mix(col, vec3(1., .75, .7), pow(fold, 8.)*.35);
  float trim = smoothstep(.54, .6, r)*(1.-smoothstep(.86, .94, r));
  col = mix(col, mix(vec3(.85, .5, .05), vec3(1., .9, .4), fold), trim);
  col = mix(col, vec3(1., .9, .8), .5*(1.-smoothstep(0., .12, vT)));
  float a = (1.-smoothstep(.88, .98, r))*smoothstep(0., .4, f)*.96;
  gl_FragColor = vec4(col*a, a);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = spin(gl_PointCoord*2.-1.); float aa = 3./vPx, k = ${FADE}, tn = cos(uTime*(4. + vSeed*4.) + vSeed*30.);
  float s = fract(vSeed*7.31); p.y /= max(.22, abs(tn));                 // paper turning in the air
  float b = s < .7 ? (1.-smoothstep(-aa, aa, abs(p.x) - .38))*(1.-smoothstep(-aa, aa, abs(p.y) - .62)) : 1.-smoothstep(-aa, aa, length(p) - .5);
  float h = fract(vSeed*3.7); vec3 col = h < .3 ? vec3(1., .16, .2) : h < .6 ? vec3(1., .78, .15) : h < .8 ? vec3(1.) : vec3(.2, .62, 1.);
  col *= tn > 0. ? 1. : .68; gl_FragColor = vec4(col*b*k, b*k); }` },
  // a dashed line as on a treasure map, compass roses and red crosses
  map: { halfW: 0.17, pow: 0.12, life: 0.95, rate: 0.6,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, f = 1.-vT;
  float u = (fract(vS*1.55) - .5)/1.55, L = .21, W = .17;                // rounded dashes, fixed to the path
  vec2 q = vec2(max(abs(u) - (L - W*.75), 0.), x*W); float d = length(q) - W*.62;
  float dash = 1.-smoothstep(-.012, .012, d), rim = exp(-max(d, 0.)*20.)*.8*edgeA(abs(x));
  vec3 col = mix(vec3(1., .97, .86), vec3(.96, .8, .55), smoothstep(0., .8, vT));
  float k = smoothstep(0., .3, f);
  gl_FragColor = vec4((col*dash + vec3(.3, .1, .02)*rim*(1.-dash))*k, max(dash, rim)*k);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = gl_PointCoord*2.-1.; float aa = 2.5/vPx, k = ${FADE}; p /= mix(.2, 1., smoothstep(0., .1, vAge));
  if (vSeed > .72) {                                                   // X marks the spot
    vec2 q = vec2(p.x + p.y, p.x - p.y)*.707; float c = min(max(abs(q.x)*4.2, abs(q.y)), max(abs(q.y)*4.2, abs(q.x)));
    float b = 1.-smoothstep(-aa*3., aa*3., c - .8), o = 1.-smoothstep(-aa*3., aa*3., c - 1.05);
    gl_FragColor = vec4(mix(vec3(1., .95, .85), vec3(.92, .13, .1), b)*o*k, o*k); return; }
  p = spin(p); vec2 q = abs(p); float s = max(q.x, q.y), t = min(q.x, q.y);   // a compass rose
  float star = 1.-smoothstep(-aa, aa, t - (1.-s)*.27), ring = 1.-smoothstep(0., aa*1.6, abs(length(p) - .55) - .035);
  float half_ = step(0., p.x*p.y*(q.x - q.y));
  vec3 col = mix(vec3(1., .96, .84), vec3(.85, .5, .2), half_); float b = max(star, ring*.9);
  if (star < .5) col = vec3(1., .86, .6);
  gl_FragColor = vec4(col*b*k, b*k); }` },
  // deep blue water with foam at its edges, bubbles rising
  tide: { halfW: 0.24, pow: 0.5, life: 0.65, rate: 2.6,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, r = abs(x), f = 1.-vT;
  vec3 col = mix(vec3(.12, .72, 1.), vec3(.02, .3, .95), smoothstep(.05, .5, vT)); col = mix(col, vec3(.02, .1, .55), smoothstep(.5, 1., vT));
  float c1 = sin(vS*5. + x*3. - uTime*3.), c2 = sin(vS*8. - x*5. + uTime*2.);
  col += vec3(.35, .75, .8)*pow(max(0., 1.-abs(c1 + c2)*.75), 3.)*.55;        // light playing in the water
  float e = .74 + .1*sin(vS*7. + sign(x)*1.7 - uTime*5.) + .05*sin(vS*17. + uTime*3.);
  float body = 1.-smoothstep(e, e + .1, r), foam = exp(-sq((r - e)/.11))*(.65 + .35*sin(vS*21. + sign(x)*2.));
  col = mix(col, vec3(1.), foam*.9); col = mix(col, vec3(.85, 1., 1.), .5*(1.-smoothstep(0., .16, vT)));
  float a = max(body*.88, foam)*smoothstep(0., .55, f);
  gl_FragColor = vec4(col*a, a);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = gl_PointCoord*2.-1.; float r = length(p), aa = 2./vPx, k = ${FADE};
  float ring = exp(-sq((r - .72)/(.09 + aa))), in_ = (1.-smoothstep(.68, .74, r))*.2, hl = exp(-dot(p - vec2(-.28, -.3), p - vec2(-.28, -.3))*26.);
  float a = clamp(ring*.85 + in_ + hl, 0., 1.)*k;
  gl_FragColor = vec4(mix(vec3(.45, .85, 1.), vec3(1.), clamp(hl + ring*.4, 0., 1.))*a, a*.75); }` },
  // strands of wind in copper and red, maple leaves whirling
  autumn: { halfW: 0.24, pow: 0.4, life: 0.7, rate: 2.1,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, f = 1.-vT, a = 0.; vec3 col = vec3(0.);
  for (int i = 0; i < 4; i++) {                                         // strands of wind
    float k = float(i), o = (k - 1.5)*.42 + .17*sin(vS*(1.5 + k*.4) + k*2.1);
    float g = exp(-sq((x - o)/.1))*(.55 + .45*sin(vS*1.9 - uTime*4. + k*1.9));
    vec3 c = mix(vec3(1., .62, .22), vec3(.95, .2, .08), fract(k*.37 + vT*.6)); col += c*g; a += g; }
  float base = edgeA(abs(x))*.4; col += mix(vec3(1., .5, .16), vec3(.7, .1, .06), vT)*base; a += base;
  col += vec3(1., .85, .65)*exp(-x*x*8.)*(1.-smoothstep(0., .2, vT))*.6;
  float k = f; a = min(a, 1.); col = min(col, vec3(a)); gl_FragColor = vec4(col*k, a*.85*k);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = spin(gl_PointCoord*2.-1.); float aa = 3./vPx, k = ${FADE}; float turn = abs(cos(uTime*1.7 + vSeed*11.)); p.x /= max(.5, turn);
  float an = atan(p.x, p.y + .12), r = length(p + vec2(0., .12));             // a maple leaf: five points and a stem
  float A = abs(an), lobe = .4 + .5*pow(abs(cos(A*2.5)), 1.6)*(1.-.22*A) + .05*cos(A*15.);
  lobe *= smoothstep(3.05, 2.3, A)*.75 + .25;
  float b = 1.-smoothstep(-aa, aa, r - lobe), stem = (1.-smoothstep(0., aa, abs(p.x) - .035))*step(-.95, p.y)*step(p.y, -.1);
  vec3 col = vSeed < .34 ? vec3(.93, .2, .1) : vSeed < .7 ? vec3(1., .48, .1) : vec3(1., .74, .2);
  float vein = exp(-abs(sin(A*2.5))*r*16.)*.55; col = mix(col, vec3(1., .9, .6), vein*b); col *= .78 + .22*turn;
  float a = max(b, stem)*k; if (b < .5) col = vec3(.6, .22, .08);
  gl_FragColor = vec4(col*a, a); }` },
  // a red and a blue blade circling each other, white where they meet, sparks
  duel: { halfW: 0.25, pow: 0.3, life: 0.65, rate: 2.6,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, f = 1.-vT, ph = vS*4.2, w = .56*sin(ph);
  float d1 = (x - w)/.2, d2 = (x + w)/.2, s1 = exp(-d1*d1), s2 = exp(-d2*d2), over = step(0., cos(ph));
  vec3 c1 = mix(vec3(1., .16, .14), vec3(.75, .02, .12), vT), c2 = mix(vec3(.2, .66, 1.), vec3(.05, .25, 1.), vT);
  c1 = mix(c1, vec3(1., .8, .75), exp(-d1*d1*7.)*.7); c2 = mix(c2, vec3(.85, .96, 1.), exp(-d2*d2*7.)*.7);
  vec3 col = mix(c1*s1 + c2*s2*(1.-s1), c2*s2 + c1*s1*(1.-s2), over); float a = s1 + s2*(1.-s1);
  float hit = exp(-sq(sin(ph)/.2))*exp(-x*x*7.);                   // where the two meet it flashes white
  col += vec3(1., .95, .85)*hit*(.45 + .55*sin(uTime*18. + floor(ph/3.14159 + .5)*2.4)*.5 + .2);
  a = max(a, hit); col = min(col, vec3(1.3*a)); float k = smoothstep(0., .4, f); gl_FragColor = vec4(col*k, a*k);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = spin(gl_PointCoord*2.-1.); float k = smoothstep(1., .2, vAge), px = 2./vPx;
  float s = exp(-abs(p.x)/(px*1.1 + .03))*pow(max(0., 1.-abs(p.y)), 1.5), c = exp(-dot(p, p)*30.);
  vec3 col = vSeed < .5 ? vec3(1., .25, .2) : vec3(.3, .7, 1.); col = mix(col, vec3(1.), clamp(c + s*.4, 0., 1.));
  float a = (s + c)*k; gl_FragColor = vec4(col*a, a*.5); }` },
  // a jagged violet bolt, another path at every flicker, small arcs left in the air
  storm: { halfW: 0.42, pow: 0.3, life: 0.5, rate: 1.5,
    ribbon: HEAD + RIB + /* glsl */ `
float zig(float s, float n, float sd){ float i = floor(s*n), u = fract(s*n); return mix(h2(vec2(i, sd)), h2(vec2(i + 1., sd)), u)*2.-1.; }
void main(){
  float x = vSide, f = 1.-vT, tk = floor(uTime*15.), ease = smoothstep(0., .12, vT);
  float a0 = (zig(vS, 2.6, tk)*.5 + zig(vS, 7., tk + 9.)*.16)*ease, a1 = (zig(vS, 3.4, tk + 40.)*.8)*ease;
  float d0 = abs(x - a0), d1 = abs(x - a1), on = step(.45, h2(vec2(floor(vS*1.1), tk)));
  float core = exp(-sq(d0/.075)), halo = exp(-d0*5.), thin = exp(-sq(d1/.05))*on*.8, th = exp(-d1*8.)*on*.4;
  vec3 col = vec3(.5, .2, 1.)*(halo + th) + mix(vec3(.85, .75, 1.), vec3(1.), 1.-vT)*(core + thin);
  float fl = .75 + .25*h2(vec2(tk, 3.)), k = smoothstep(0., .5, f)*fl*smoothstep(1., .8, abs(x));
  gl_FragColor = vec4(col*k, clamp(core + thin + halo*.45, 0., 1.)*k);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = spin(gl_PointCoord*2.-1.); float tk = floor(uTime*18.), y = p.y*3.+3., i = floor(y);
  float o = (mix(h2(vec2(i, vSeed*9. + tk)), h2(vec2(i + 1., vSeed*9. + tk)), fract(y)) - .5)*.9;  // a small jagged arc
  float d = abs(p.x - o), e = smoothstep(1., .6, abs(p.y)), k = step(.3, h2(vec2(tk, vSeed)))*smoothstep(1., .5, vAge);
  float c = exp(-sq(d/(1.6/vPx + .035))), h = exp(-d*7.)*.5; float a = (c + h)*e*k*smoothstep(1., .7, abs(p.x));
  gl_FragColor = vec4(mix(vec3(.55, .25, 1.), vec3(1., .97, 1.), c)*a, a*.5); }` },
  // smoke as good as black with a glowing violet rim, raven feathers sinking
  raven: { halfW: 0.29, pow: 0.45, life: 0.7, rate: 1.7,
    ribbon: HEAD + RIB + /* glsl */ `
void main(){
  float x = vSide, r = abs(x), f = 1.-vT;
  float e = .74 + .12*sin(vS*4. + sign(x)*1.3 - uTime*2.5) + .07*sin(vS*9.5 - uTime*3.);
  float body = 1.-smoothstep(e - .08, e + .03, r), rim = exp(-sq((r - e)/.1));
  float smoke = .5 + .5*sin(vS*3. + sin(x*4. + uTime*1.5)*1.4 - uTime*2.);
  vec3 col = mix(vec3(.05, .02, .11), vec3(.24, .06, .42), smoke*.65);        // as good as black, a violet sheen in it
  col = mix(col, mix(vec3(.95, .4, 1.), vec3(.45, .15, 1.), vT), rim);
  col = mix(col, vec3(.8, .6, 1.), .55*(1.-smoothstep(0., .12, vT)));
  float a = max(body*.92, rim)*smoothstep(0., .45, f);
  gl_FragColor = vec4(col*a, a);
}`,
    mote: HEAD + V + /* glsl */ `
void main(){ vec2 p = spin(gl_PointCoord*2.-1.); float aa = 2.5/vPx, k = ${FADE}; float y = p.y; p.x += .16*y*y;
  float hw = .3*pow(max(0., 1.-y*y), .55)*(.75 + .25*y); hw -= .09*step(.86, fract(y*2.3 + p.x*1.2 + vSeed))*step(.02, abs(p.x));
  float b = (1.-smoothstep(-aa, aa, abs(p.x) - hw))*step(abs(y), 1.), quill = 1.-smoothstep(0., aa, abs(p.x) - .02);
  float ed = smoothstep(hw - .13 - aa, hw, abs(p.x));
  vec3 col = mix(vec3(.07, .03, .14), vec3(.35, .12, .6), smoothstep(-.4, .9, y + p.x)*.6);
  col = mix(col, vec3(.8, .45, 1.), max(ed*.85, quill*.8)); float a = max(b, quill*step(abs(y), .98))*k;
  gl_FragColor = vec4(col*a, a); }` },
};

/** A mote a trail sheds: place and speed in field units (y up), its age 0..1 over `life` seconds, its size in field
 *  units. Only drawn, never part of the game: plain Math.random is fine. */
export interface Mote { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; seed: number; rot: number; vr: number; drag: number; g: number; sway: number }
const R = Math.random;
/** what each trail's motes are like, given the ball's speed */
const MOTES: Record<TrailId, (vx: number, vy: number) => Partial<Mote>> = {
  standard: () => ({}),
  vine: () => ({ life: 1.1 + R() * 0.7, size: (16 + R() * 9) / 55, vx: (R() - 0.5) * 0.7, vy: (R() - 0.5) * 0.5, g: -0.35, drag: 2, sway: 0.7, vr: (R() - 0.5) * 1.6 }),
  map: () => ({ life: 1.7, size: 28 / 55, vr: 0.7, rot: 0 }),
  tide: () => ({ life: 0.9 + R() * 0.8, size: (7 + R() * 11) / 55, vx: (R() - 0.5) * 0.8, vy: 0.2, g: 1.1, drag: 1.8, sway: 1.4 }),
  autumn: (vx, vy) => ({ life: 1.5 + R() * 0.8, size: (20 + R() * 10) / 55, vx: vx * 0.12 + (R() - 0.5), vy: vy * 0.05, g: -0.8, drag: 1.5, sway: 2.6, vr: (R() - 0.5) * 5 }),
  duel: () => { const a = R() * 6.28, s = 1.5 + R() * 2; return { life: 0.35 + R() * 0.3, size: (15 + R() * 10) / 55, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: a - Math.PI / 2, g: -1.5, drag: 2.5 }; },
  storm: () => ({ life: 0.4 + R() * 0.35, size: (26 + R() * 20) / 55, vx: (R() - 0.5) * 0.6, vy: (R() - 0.5) * 0.6 }),
  raven: (vx, vy) => ({ life: 1.5 + R() * 0.8, size: (23 + R() * 10) / 55, vx: vx * 0.08 + (R() - 0.5) * 0.7, vy: vy * 0.04, g: -0.65, drag: 1.8, sway: 2, vr: (R() - 0.5) * 2.4 }),
  banner: (vx, vy) => ({ life: 1.2 + R() * 0.8, size: (10 + R() * 6) / 55, vx: vx * 0.12 + (R() - 0.5) * 2, vy: vy * 0.08 + R() * 1.2, g: -1.9, drag: 1.7, sway: 1.6, vr: (R() - 0.5) * 8 }),
  firefly: () => { const s = R(); return { life: 1.5 + R() * 0.9, seed: s, size: s > 0.55 ? (8 + R() * 6) / 55 : (30 + R() * 12) / 55, vx: (R() - 0.5) * 0.9, vy: 0.2 + R() * 0.45, drag: 1.1, sway: 1.3 }; },
  bloom: (vx, vy) => { const s = R(); return { life: 1.4 + R() * 0.9, seed: s, size: (s > 0.72 ? 17 + R() * 7 : 12 + R() * 6) / 55, vx: vx * 0.1 + (R() - 0.5) * 0.9, vy: vy * 0.05, g: -0.8, drag: 1.6, sway: 2.3, vr: (R() - 0.5) * 4 }; },
  aurora: () => ({ life: 1 + R() * 0.8, size: (14 + R() * 14) / 55, vx: (R() - 0.5) * 0.4, vy: 0.35 + R() * 0.5 }),
  gold: () => { const s = R(); return { life: 0.9 + R() * 0.7, seed: s, size: (s > 0.8 ? 14 + R() * 6 : 14 + R() * 16) / 55, vx: (R() - 0.5) * 0.8, vy: (R() - 0.5) * 0.5, g: -0.9, drag: 2, vr: 1.5 }; },
  star: (vx, vy) => { const s = R(); return { life: 0.7 + R() * 0.6, seed: s, size: (s > 0.5 ? 12 + R() * 9 : 14 + R() * 16) / 55, vx: (R() - 0.5) * 1 - vx * 0.03, vy: (R() - 0.5) * 1 - vy * 0.03, rot: s > 0.5 ? R() * 6.28 : 0, vr: s > 0.5 ? (R() - 0.5) * 3 : 0, drag: 2.4 }; },
};
export function spawnMote(id: TrailId, x: number, y: number, vx: number, vy: number): Mote {
  const a = R() * Math.PI * 2, o = R() * TRAIL_FX[id].halfW * 0.9;
  return { x: x + Math.cos(a) * o, y: y + Math.sin(a) * o, vx: 0, vy: 0, age: 0, life: 1, size: 0.15, seed: R(), rot: R() * 6.28, vr: 0, drag: 2, g: 0, sway: 0, ...MOTES[id](vx, vy) };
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
