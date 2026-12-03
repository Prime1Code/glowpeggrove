// GLSL shaders (three.js ShaderMaterial / RawShader-compatible snippets)

export const noiseGLSL = /* glsl */ `
float hash11(float p){ p = fract(p*.1031); p *= p+33.33; p *= p+p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*vnoise(p); p=p*2.03+vec2(11.7,3.1); a*=.5; } return v; }
`;

// ---------------- Background ----------------
export const bgVert = /* glsl */ `
varying vec2 vUv; varying vec2 vWorld;
void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.); vWorld = w.xy; gl_Position = projectionMatrix*viewMatrix*w; }`;

// ---------------- Playfield frame ----------------
export const simpleVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

// ---------------- Pegs (instanced) ----------------
// ---------------- Ball ----------------
// ---------------- Bucket ----------------
// ---------------- Cannon ----------------
// ---------------- Lily pad ----------------
export const lilyFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform float uAlpha;
${noiseGLSL}
void main(){
  vec2 p = vec2(vUv.x*20., (vUv.y-.5)*1.2);
  float id = floor(p.x/2.5); vec2 q = vec2(mod(p.x,2.5)-1.25, p.y);
  q.y += sin(uTime*2.+id)*.04;
  float pad = smoothstep(.05,.0, length(q*vec2(1.,2.2))-1.15);
  float notch = step(.0,q.x)*step(abs(q.y), q.x*.25);
  pad *= 1.-notch;
  vec3 c = mix(vec3(.15,.55,.25), vec3(.45,.9,.45), vnoise(q*4.)*.5+.5*(1.-length(q)));
  float vein = smoothstep(.03,.0,abs(fract(atan(q.y,q.x)*1.6)-.5)-.45);
  c += vein*.15;
  float flower = smoothstep(.25,.15,length(q-vec2(-.4,.05)))*step(.5,hash11(id));
  c = mix(c, vec3(1.,.7,.85)*1.3, flower);
  float glow = exp(-abs(p.y)*4.)*.4;
  vec4 o = vec4(c, pad);
  o.rgb += vec3(.4,1.,.6)*glow*(1.-pad); o.a = max(o.a, glow*.6);
  o.a *= uAlpha;
  if (o.a<.01) discard;
  gl_FragColor = o;
}`;

// ---------------- Fever bins ----------------
// Five enamel chalices with gold rims and pillars, filled with liquid light; a beam of light rises from
// each one, and the centre (100K) chalice is gold. Plane covers uSize world units; y=0 is its bottom.
export const binsFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform float uHit; uniform float uAlpha; uniform vec2 uSize;
vec3 binCol(float id){
  if (id > 1.5 && id < 2.5) return vec3(1.0, .74, .22);
  if (id > .5 && id < 3.5) return vec3(.78, .42, 1.0);
  return vec3(.25, .85, 1.0);
}
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
void main(){
  vec2 p = vUv * uSize;
  float bw = uSize.x / 5.;
  float id = clamp(floor(p.x / bw), 0., 4.);
  float lx = p.x - (id + .5) * bw, y = p.y;
  vec3 col = binCol(id);
  bool centre = id > 1.5 && id < 2.5;
  float hit = abs(id - uHit) < .5 ? 1. : 0.;
  float rimY = 1.42, baseY = .26;
  float tY = clamp((y - baseY) / (rimY - baseY), 0., 1.);
  float hw = mix(bw * .5 - .95, bw * .5 - .2, pow(tY, .7));      // chalice silhouette
  float ax = abs(lx);
  vec4 o = vec4(0.);

  // light beam above the chalice
  float bh = centre ? 2.4 : 1.6; bh *= 1. + hit * 1.4;
  float beamW = (bw * .5 - .25) * (1. - .25 * clamp((y - rimY) / bh, 0., 1.));
  float beam = smoothstep(beamW, beamW * .35, ax) * step(rimY, y) * exp(-(y - rimY) / bh);
  float stripes = .65 + .35 * sin(lx * 9. + uTime * 2.) * sin(y * 3. - uTime * 4.);
  beam *= stripes * (.55 + .45 * sin(uTime * 3. + id * 1.7)) * (1. + hit * (1.5 + sin(uTime * 25.)));
  o = vec4(mix(col, vec3(1.), .35) * beam * 1.4, beam * .75);

  // body of the chalice: liquid light inside an enamel shell
  float inside = step(ax, hw) * step(baseY, y) * step(y, rimY);
  if (inside > 0.) {
    float surf = rimY - .14 + .045 * sin(lx * 3.5 + uTime * 2.6 + id * 2.);
    float liquid = step(y, surf);
    vec3 enamel = mix(vec3(.10, .05, .22), vec3(.24, .12, .42), tY);
    float caust = .5 + .5 * sin(lx * 5. + uTime * 1.7) * sin(y * 7. - uTime * 2.3);
    vec3 glow = col * (.38 + .55 * tY + .18 * caust);
    // bubbles of light rising
    vec2 cell = vec2(floor(lx * 3.), floor((y - uTime * .5) * 3.));
    float bub = step(.86, hash(cell + id)) * smoothstep(.18, .05, length(fract(vec2(lx * 3., (y - uTime * .5) * 3.)) - .5));
    glow += bub * .8;
    vec3 c = mix(enamel, glow, liquid * .95);
    float edge = smoothstep(hw - .12, hw, ax);                     // darker glass edge
    c = mix(c, enamel * .6, edge * .6);
    c += vec3(1.) * smoothstep(.07, .0, abs(lx + hw * .55)) * .18 * (1. - tY * .5); // gloss streak
    c += hit * (.6 + .4 * sin(uTime * 25.));
    o = vec4(c, 1.);
  }
  // gold outline + rim + foot
  float dEdge = abs(ax - hw);
  float outline = smoothstep(.07, .035, dEdge) * step(baseY - .02, y) * step(y, rimY + .02);
  float rim = smoothstep(.09, .03, abs(y - rimY)) * step(ax, hw + .12);
  float base = smoothstep(.08, .03, abs(y - baseY)) * step(ax, hw + .02);
  float foot = step(ax, bw * .5 - 1.25) * step(.02, y) * step(y, baseY) + smoothstep(.07, .02, abs(y - .06)) * step(ax, bw * .5 - .85);
  float gold = max(max(outline, rim), max(base, foot));
  // pillars between chalices, each crowned with a crystal
  float pd = abs(ax - bw * .5);
  float pil = smoothstep(.13, .09, pd) * step(y, 1.62);
  gold = max(gold, pil);
  if (gold > 0.) {
    float sh = .55 + .45 * sin((y * 2.2 + lx * 1.3) + uTime * .8);
    vec3 g = mix(vec3(.55, .32, .06), vec3(1., .88, .45), sh);
    if (pil > 0. && pd < .13) g = mix(vec3(.5, .3, .05), vec3(1., .9, .5), 1. - pow(pd / .13, 2.));
    o = vec4(mix(o.rgb, g, gold), max(o.a, gold));
  }
  float cr = length(vec2(pd, y - 1.78));
  float crystal = smoothstep(.17, .12, cr);
  if (crystal > 0.) {
    vec3 cc = mix(vec3(.45, .95, 1.), vec3(1.), smoothstep(.12, .0, length(vec2(pd + .04, y - 1.82))));
    o = vec4(mix(o.rgb, cc, crystal), max(o.a, crystal));
  }
  o.rgb += vec3(.5, .95, 1.) * exp(-cr * 7.) * .6 * (.7 + .3 * sin(uTime * 4. + p.x));
  o.a = max(o.a, exp(-cr * 7.) * .4);
  o.rgb = pow(max(o.rgb, 0.), vec3(2.2)); // authored in sRGB; the pipeline expects linear
  o.a *= uAlpha;
  if (o.a < .01) discard;
  gl_FragColor = o;
}`;

// ---------------- Particles ----------------
export const particleVert = /* glsl */ `
attribute float aSize; attribute vec4 aColor; attribute float aShape;
uniform float uScale;
varying vec4 vColor; varying float vShape;
void main(){
  vColor = aColor; vShape = aShape;
  vec4 mv = modelViewMatrix*vec4(position,1.);
  gl_PointSize = aSize*uScale;
  gl_Position = projectionMatrix*mv;
}`;
export const particleFrag = /* glsl */ `
precision highp float;
varying vec4 vColor; varying float vShape;
void main(){
  vec2 p = gl_PointCoord*2.-1.;
  float a;
  if (vShape > .5) { // 4-point sparkle
    float s = max(1.-abs(p.x)*6.-abs(p.y)*1.2, 0.) + max(1.-abs(p.y)*6.-abs(p.x)*1.2, 0.);
    a = clamp(s,0.,1.) + exp(-dot(p,p)*8.)*.8;
  } else {
    a = exp(-dot(p,p)*3.5);
  }
  gl_FragColor = vec4(vColor.rgb*a*vColor.a, a*vColor.a);
}`;

// ---------------- Aim guide ----------------
export const guideVert = /* glsl */ `
attribute float aT; uniform float uScale; varying float vT;
void main(){ vT = aT; gl_PointSize = aT < 0. ? uScale*1.25 : uScale*.6*(1.-aT*.4); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
export const guideFrag = /* glsl */ `
precision highp float; varying float vT; uniform vec3 uColor; uniform float uTime;
void main(){ vec2 p = gl_PointCoord*2.-1.; float r = length(p);
  // bright dot with a dark rim so the path reads over light and dark backdrops
  if (vT < 0.) { // contact marker: bright ring with a dark outline
    float ring = smoothstep(.16,.04,abs(r-.66)); float edge = smoothstep(.34,.2,abs(r-.66));
    vec3 rc = mix(vec3(.05,.04,.02), uColor, ring);
    gl_FragColor = vec4(rc, max(ring, edge*.6)*(.8+.2*sin(uTime*6.))); return; }
  float dot = smoothstep(.62,.48,r); float rim = smoothstep(1.,.8,r);
  float fade = 1.-vT*.75;
  vec3 c = mix(vec3(.08,.05,.02), uColor, dot);
  gl_FragColor = vec4(c, max(dot, rim*.55)*fade); }`;

// ---------------- Post processing ----------------
export const postFrag = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse; varying vec2 vUv;
uniform float uTime; uniform vec4 uShock; // xy center (uv), z age, w strength
uniform float uAberr; uniform float uVignette; uniform float uFever; uniform float uSlow; uniform vec2 uAspect;
vec3 rainbow(float t){ return 0.5+0.5*cos(6.28318*(t+vec3(0.,.33,.67))); }
void main(){
  vec2 uv = vUv;
  // shockwave ring distortion
  if (uShock.w > 0.) {
    vec2 d = (uv-uShock.xy)*uAspect; float dist = length(d);
    float r = uShock.z*1.1; float w = .08;
    float ring = smoothstep(w,0.,abs(dist-r));
    uv -= normalize(d+1e-5)/uAspect*ring*.025*uShock.w;
  }
  vec2 cc = uv-.5;
  float ab = uAberr*.006 + uSlow*.004;
  vec3 col;
  col.r = texture2D(tDiffuse, uv + cc*ab).r;
  col.g = texture2D(tDiffuse, uv).g;
  col.b = texture2D(tDiffuse, uv - cc*ab).b;
  // slow-motion: desaturate edges & warm the centre
  float lum = dot(col, vec3(.299,.587,.114));
  float edge = smoothstep(.2,.75,length(cc*uAspect/uAspect.x));
  col = mix(col, vec3(lum)*vec3(1.05,1.,.95), uSlow*edge*.7);
  // fever: rainbow sheen
  col += rainbow(uv.x+uv.y+uTime*.3)*uFever*.07;
  // vignette
  col *= 1. - uVignette*dot(cc*1.2,cc*1.2);
  gl_FragColor = vec4(col,1.);
}`;

// ---------------- Additive overlay above the painted backdrop ----------------
export const overlayFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec2 vWorld;
uniform float uTime; uniform vec3 uAccent; uniform float uVariant; uniform float uFever; uniform vec4 uBounds;
${noiseGLSL}
vec3 rainbow(float t){ return 0.5+0.5*cos(6.28318*(t+vec3(0.,.33,.67))); }
void main(){
  vec2 w = vWorld; float t = uTime;
  vec3 col = vec3(0.);
  // soft light shafts from the upper left
  vec2 src = vec2(uBounds.x - 4., uBounds.w + 6.);
  vec2 d = w - src; float ang = atan(d.y, d.x);
  float shafts = pow(.5+.5*sin(ang*22. + sin(t*.2)*1.5), 6.) * (.5+.5*vnoise(vec2(ang*30., t*.15)));
  float fall = exp(-length(d)*.045);
  float shaftAmt = (abs(uVariant-5.)<.5 || abs(uVariant-2.)<.5) ? .03 : .06;
  col += mix(vec3(1.,.95,.8), uAccent, .3) * shafts * fall * shaftAmt;
  // floating motes: pollen (meadow/fairy/lagoon), embers (ember), crystal glints (cavern), dust (quarry)
  for (int i=0;i<2;i++){
    float fi = float(i);
    vec2 g = w*(.55+fi*.35) + vec2(fi*7.3, abs(uVariant-2.)<.5 ? -t*(.5+fi*.3) : t*.06*(1.+fi));
    vec2 id = floor(g); vec2 f = fract(g)-.5; float h = hash21(id+fi*13.);
    f -= (hash22(id)-.5)*.7;
    f += vec2(sin(t*.8+h*40.), cos(t*.6+h*23.))*.18;
    float tw = .5+.5*sin(t*(2.+h*3.)+h*60.);
    float s = smoothstep(.08,.0,length(f))*step(.82,h)*tw;
    vec3 c = abs(uVariant-2.)<.5 ? vec3(1.,.45,.1)*1.6 : abs(uVariant-5.)<.5 ? vec3(.5,.8,1.)*1.4 : mix(uAccent, vec3(1.,1.,.8), .5);
    col += c*s*.5;
  }
  // fever rainbow rays
  if (uFever > 0.) {
    vec2 c = w - vec2(10., 18.);
    float a = atan(c.y, c.x);
    float rays = pow(.5+.5*sin(a*18.+t*2.5), 3.);
    col += rainbow(a*.5+t*.15)*rays*uFever*.45;
  }
  gl_FragColor = vec4(col, 1.);
}`;

// ---------------- Glass play-field panel ----------------

// ---------------- Painted backdrop ----------------
// Cover-fitted painting with a slow drift, gentle colour grading, canvas grain
// and a frosted/darkened region behind the play field so the pegs read clearly.
export const paintFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uMap;
uniform vec4 uUvRect;   // centre.xy, size.xy of the visible window in image uv
uniform vec4 uCam;      // camera world rect x0,y0,x1,y1
uniform vec4 uField;    // field world rect x0,y0,x1,y1 (0 size = none)
uniform vec3 uTint;
uniform float uExposure; uniform float uFieldDim; uniform float uTime; uniform float uFever;
${noiseGLSL}
float sdRoundBox(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
vec3 grade(vec3 c){
  float l = dot(c, vec3(.2126,.7152,.0722));
  c = mix(vec3(l), c, 1.05);                // keep the painting's colour
  c = mix(c, c*uTint*1.6, .08);              // theme tint
  return c;
}
void main(){
  vec2 uv = uUvRect.xy + (vUv-.5)*uUvRect.zw;
  vec2 w = mix(uCam.xy, uCam.zw, vUv);
  vec3 c = texture2D(uMap, uv).rgb;
  // field mask (frosted glass)
  vec2 fc = (uField.xy+uField.zw)*.5, fh = (uField.zw-uField.xy)*.5;
  float d = sdRoundBox(w-fc, fh, .25);
  float inField = (fh.x > 0.) ? smoothstep(.06, -.06, d) : 0.;
  if (inField > 0.) {
    vec2 px = uUvRect.zw*.0015;
    vec3 b = texture2D(uMap, uv, 1.5).rgb*.4;
    b += texture2D(uMap, uv+vec2(px.x,0.), 1.5).rgb*.15 + texture2D(uMap, uv-vec2(px.x,0.), 1.5).rgb*.15;
    b += texture2D(uMap, uv+vec2(0.,px.y), 1.5).rgb*.15 + texture2D(uMap, uv-vec2(0.,px.y), 1.5).rgb*.15;
    c = mix(c, b, inField);
  }
  c = grade(c) * uExposure;
  // darken inside the field (more toward the rim, a soft inner shadow)
  float rim = (fh.x > 0.) ? smoothstep(-2.2, 0., d) : 0.;
  c *= 1. - inField*(uFieldDim + rim*rim*.18);
  // canvas grain
  // vignette
  vec2 v = vUv-.5; c *= 1. - dot(v,v)*.6;
  c = mix(c, c*vec3(1.08,1.02,1.12) + vec3(.02,.01,.03), uFever*.6);
  gl_FragColor = vec4(c, 1.);
}`;

// ---------------- Play-field frame (slim gold hairlines + ornaments) ----------------
export const panelFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec2 uSize; uniform vec2 uPad; uniform float uTime; uniform float uFever;
float sdRoundBox(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
// Enamel-and-gold frame matching the launcher: violet enamel band between two
// gold rails, small glowing runes, cyan crystals in gold settings.
void main(){
  vec2 p = (vUv-.5)*(uSize+uPad*2.);
  vec2 hb = uSize*.5;
  float d = sdRoundBox(p, hb, .35);
  float aa = fwidth(d)*1.2;
  float W = .46;                                   // frame width (outside the field)
  float band = smoothstep(aa, -aa, abs(d - W*.5) - W*.5);
  float t = clamp(d / W, 0., 1.);
  float along = abs(p.x) > hb.x - .1 ? p.y : p.x;
  // cross-section: gold rail | enamel | gold rail, each with a rounded bevel
  float rail = 1. - smoothstep(.2, .24, t) * smoothstep(.8, .76, t);
  float tr = t < .5 ? t / .22 : (1. - t) / .22;           // 0..1 across a rail
  float te = (t - .22) / .56;                             // 0..1 across the enamel
  vec3 gold = mix(vec3(.55,.33,.08), vec3(1.,.82,.4), sin(clamp(tr,0.,1.)*3.1416));
  gold += smoothstep(.5,.2,abs(tr-.35)) * .25;
  vec3 enamel = mix(vec3(.16,.13,.42), vec3(.33,.3,.75), sin(clamp(te,0.,1.)*3.1416));
  enamel += smoothstep(.12,.0,abs(te-.3)) * vec3(.12,.12,.25);
  // runes: little glowing diamonds along the enamel
  float k = fract(along * .9) - .5;
  float rune = smoothstep(.07, .04, abs(k)*1.4 + abs(te-.5)*.9) * step(.0, te) * step(te, 1.);
  enamel = mix(enamel, vec3(.55,.9,1.), rune * (.75 + .25*sin(uTime*2. + along)));
  vec3 c = mix(enamel, gold, rail);
  float outline = smoothstep(aa, -aa, abs(d) - .022) + smoothstep(aa, -aa, abs(d - W) - .022)
                + smoothstep(aa, -aa, abs(t - .22)*W - .012) * band + smoothstep(aa, -aa, abs(t - .78)*W - .012) * band;
  c = mix(c, vec3(.13,.07,.17), clamp(outline, 0., 1.));
  float a = max(band, clamp(outline, 0., 1.));
  // crystal studs at the corners and edge midpoints
  vec2 q = abs(p);
  vec2 st[3]; st[0] = hb + vec2(W*.5) - vec2(.1); st[1] = vec2(hb.x + W*.5, 0.); st[2] = vec2(0., hb.y + W*.5);
  for (int i = 0; i < 3; i++) {
    vec2 o = (i == 2 && p.y > 0.) ? vec2(99.) : st[i];
    float r = length(q - o);
    float R = i == 0 ? .42 : .3;
    float setting = smoothstep(aa, -aa, r - R);
    float stone = smoothstep(aa, -aa, r - R*.68);
    vec2 g = (q - o) / (R*.68); g.x *= sign(p.x); g.y *= sign(p.y);
    vec3 ring = mix(vec3(.6,.38,.1), vec3(1.,.85,.45), smoothstep(-1., 1., -g.y - g.x*.4));
    vec3 gem = mix(vec3(.05,.35,.75), vec3(.45,.95,1.), smoothstep(.9, -.7, g.y + g.x*.3));
    gem += smoothstep(.35, .1, length(g - vec2(-.3, .35))) * .8;      // glint
    vec3 sc = mix(ring, gem, stone);
    sc = mix(sc, vec3(.13,.07,.17), smoothstep(aa, -aa, abs(r - R) - .02) + smoothstep(aa, -aa, abs(r - R*.68) - .015));
    c = mix(c, sc, setting); a = max(a, setting);
  }
  c = mix(c, c*vec3(1.1,1.05,1.2), uFever);
  // soft shadows: outside the frame and just inside the field
  float sh = smoothstep(W + .45, W, d) * step(W, d) * .5 + smoothstep(-.35, 0., d) * step(d, 0.) * .35;
  vec4 col = vec4(vec3(0.), sh);
  col = mix(col, vec4(c, 1.), a);
  gl_FragColor = col;
}`;
