// GLSL shaders (three.js ShaderMaterial / RawShader-compatible snippets)

const noiseGLSL = /* glsl */ `
float hash11(float p){ p = fract(p*.1031); p *= p+33.33; p *= p+p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*vnoise(p); p=p*2.03+vec2(11.7,3.1); a*=.5; } return v; }
`;

/** a rainbow colour, cycling with `t` */
const rainbowGLSL = /* glsl */ `vec3 rainbow(float t){ return 0.5+0.5*cos(6.28318*(t+vec3(0.,.33,.67))); }`;
/** signed distance to a box of half size `b` with corners rounded by `r` */
const sdRoundBoxGLSL = /* glsl */ `float sdRoundBox(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }`;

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
// One pad, seen flat on the water: u is the pad's own space (radius 1), r and a its polar form.
// Returns the colour in rgb and the cover in a.
vec4 pad(vec2 u, float id, float seed){
  float r = length(u), a = atan(u.y, u.x);
  // the notch: a narrow wedge from the rim to the centre, turned a little per pad
  float na = -1.35 + (seed - .5) * 1.4;
  float da = abs(mod(a - na + 3.14159, 6.28318) - 3.14159);
  float notch = smoothstep(.06, .0, da * r - .02 - .05 * r);
  // a slightly wavy rim
  float edge = 1. + .025 * sin(a * 7. + seed * 9.) + .02 * sin(a * 13. + seed * 4.);
  float d = r - edge;
  float cover = smoothstep(.035, -.005, d) * (1. - notch * step(.06, r));
  if (cover <= 0.) return vec4(0.);
  // deep green at the rim, brighter and warmer towards the heart, lit from above (the back of the pad)
  vec3 deep = vec3(.05, .32, .15), mid = vec3(.16, .58, .22), light = vec3(.52, .86, .30);
  float lift = clamp(.55 + .45 * u.y, 0., 1.);
  vec3 c = mix(deep, mid, smoothstep(1.05, .35, r));
  c = mix(c, light, smoothstep(.55, .0, r) * .55);
  c *= .78 + .38 * lift;
  c *= .9 + .2 * vnoise(u * 5. + seed * 17.);
  // veins: thin bright rays from the heart, fading towards the rim
  float vk = 15.;
  float vein = abs(fract(a * vk / 6.28318 + seed) - .5);
  float vw = .07 + .1 * r;
  c += vec3(.35, .55, .18) * smoothstep(vw, .0, vein) * smoothstep(.06, .2, r) * smoothstep(.95, .4, r) * .45;
  // the heart of the pad
  c = mix(c, vec3(.75, .92, .4), smoothstep(.09, .0, r) * .8);
  // a raised rim: a light lip just inside a dark outline (the outline matches the pegs' cartoon look)
  float lip = smoothstep(-.17, -.07, d) * smoothstep(.0, -.05, d);
  c = mix(c, vec3(.55, .9, .38) * (.75 + .35 * lift), lip * .55);
  float ink = smoothstep(-.075, -.01, d);
  float inkNotch = notch > .0 ? smoothstep(.0, .5, notch) : 0.;
  c = mix(c, vec3(.02, .14, .07), max(ink, inkNotch * step(.06, r)) * .85);
  // gloss: a soft wet highlight up and to the left
  float gl = length((u - vec2(-.38, .42)) * vec2(1., 1.8));
  c += vec3(.75, 1., .8) * smoothstep(.42, .0, gl) * .32 * (1. - ink);
  return vec4(c, cover);
}
// A lotus flower on a pad: pink petals with pale tips around a golden heart (u: flower space, radius 1).
vec4 lotus(vec2 u, float t){
  float r = length(u), a = atan(u.y, u.x);
  float pet = .62 + .38 * pow(abs(cos(a * 3. + .5)), .6);
  float pet2 = .5 + .4 * pow(abs(cos(a * 3. + 1.55)), .6);
  float back = smoothstep(.04, -.02, r - pet);
  float front = smoothstep(.04, -.02, r - pet2 * .82);
  if (back + front <= 0.) return vec4(0.);
  vec3 pink = vec3(1., .42, .68), pale = vec3(1., .88, .94);
  vec3 c = mix(pink * .78, mix(pink, pale, smoothstep(.35, .95, r / pet)), back);
  vec3 f = mix(pink * 1.05, pale, smoothstep(.3, .82, r / (pet2 * .82)));
  c = mix(c, f, front);
  // a fine dark line between the petals
  c *= .82 + .18 * smoothstep(.0, .25, abs(cos(a * 3. + .5)));
  // golden heart, softly pulsing
  float h = smoothstep(.24, .14, r);
  c = mix(c, vec3(1., .82, .25) * (1.05 + .15 * sin(t * 3.)), h);
  // outline
  c = mix(c, vec3(.35, .06, .2), smoothstep(-.06, .02, r - pet) * back * (1. - front));
  return vec4(c, max(back, front));
}
void main(){
  // field units: x across the field (0..20), y up from the plane's middle (-.4 .. .4)
  vec2 w = vec2(vUv.x * 20., (vUv.y - .5) * .8);
  vec4 o = vec4(0.);
  // a soft glow of magic water along the line where the pads float
  float water = exp(-abs(w.y - .03) * 9.);
  float shimmer = .75 + .25 * sin(w.x * 2.3 - uTime * 1.7) * sin(w.x * .9 + uTime * 1.1);
  vec3 wc = vec3(.25, .95, .75);
  o.rgb = wc; o.a = water * .42 * shimmer;
  // pads: one per 2.5 field units, checked against both neighbours so their rims can overlap
  float cell = 2.5;
  float base = floor(w.x / cell);
  for (int k = -1; k <= 1; k++) {
    float id = base + float(k);
    if (id < 0. || id > 7.) continue;
    float seed = hash11(id * 7.31 + 1.7);
    float cx = (id + .5) * cell + (seed - .5) * .35 + sin(uTime * .8 + id * 1.9) * .04;
    float cy = .07 + sin(uTime * 1.6 + id * 2.3) * .025;
    float size = 1.02 + (hash11(id * 3.17 + 4.1) - .5) * .16;
    vec2 rad = vec2(1.12, .3) * size;
    vec2 q = w - vec2(cx, cy);
    // ripples: thin rings spreading out from each pad on the water
    float rt = fract(uTime * .35 + seed);
    float rr = length(q / (rad * (1.05 + rt * .45)));
    float ring = smoothstep(.05, .0, abs(rr - 1.)) * (1. - rt) * (1. - rt) * .4;
    o.rgb = mix(o.rgb, vec3(.7, 1., .9), ring * (1. - o.a * .5)); o.a = max(o.a, ring);
    // shadow on the water just below the pad
    float sh = smoothstep(1.25, .7, length((q - vec2(.0, -.05)) / rad));
    o.rgb = mix(o.rgb, vec3(.0, .08, .05), sh * .5); o.a = max(o.a, sh * .45);
    // a slight tilt with the bob
    float tilt = sin(uTime * 1.3 + id * 1.1) * .05;
    vec2 u = q / rad; u.y += u.x * tilt;
    vec4 pd = pad(u, id, seed);
    o.rgb = mix(o.rgb, pd.rgb, pd.a); o.a = max(o.a, pd.a);
    // every other pad or so carries a lotus near its heart
    if (seed > .42) {
      vec2 fc = vec2(cx + (hash11(id * 5.7) - .5) * .5, cy + .07);
      vec2 fu = (w - fc) / vec2(.3, .2);
      vec4 fl = lotus(fu, uTime + id);
      o.rgb = mix(o.rgb, fl.rgb, fl.a); o.a = max(o.a, fl.a);
    }
  }
  // a few fireflies of light dancing over the pads
  vec2 sp = vec2(w.x * 2., w.y * 6. - uTime * .6);
  vec2 cid = floor(sp); vec2 f = fract(sp) - .5;
  vec2 h = hash22(cid);
  float tw = .5 + .5 * sin(uTime * 4. + h.x * 30.);
  float spark = smoothstep(.09, .0, length(f - (h - .5) * .6)) * step(.86, h.y) * tw * smoothstep(.4, .1, abs(w.y - .1));
  o.rgb = mix(o.rgb, vec3(.85, 1., .75), spark); o.a = max(o.a, spark);
  o.a *= uAlpha;
  if (o.a < .01) discard;
  // the colours above are sRGB; the output pass converts from linear, so without this they came out pale
  gl_FragColor = vec4(pow(o.rgb, vec3(2.2)), o.a);
}`;

// ---------------- Grand Finale bowls ----------------
// Light beams rising out of the five Grand Finale bowls (the bowls themselves are sprites). Additive.
export const bowlsFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform float uHit; uniform float uAlpha; uniform vec2 uSize;
vec3 binCol(float id){
  if (id > 1.5 && id < 2.5) return vec3(1.0, .78, .3);
  if (id > .5 && id < 3.5) return vec3(.8, .45, 1.0);
  return vec3(.3, .85, 1.0);
}
void main(){
  vec2 p = vUv * uSize;
  float bw = uSize.x / 5.;
  float id = clamp(floor(p.x / bw), 0., 4.);
  float lx = p.x - (id + .5) * bw, y = p.y - .35;   // y = 0 at the bowl rims
  vec3 col = binCol(id);
  bool centre = id > 1.5 && id < 2.5;
  float hit = abs(id - uHit) < .5 ? 1. : 0.;
  float bh = (centre ? 2.2 : 1.5) * (1. + hit * 1.6);
  float w = (bw * .5 - .35) * (1. - .3 * clamp(y / bh, 0., 1.));
  float beam = smoothstep(w, w * .2, abs(lx)) * smoothstep(-.3, .1, y) * exp(-max(y, 0.) / bh);
  float stripes = .6 + .4 * sin(lx * 8. + uTime * 2.) * sin(y * 3. - uTime * 4.5);
  beam *= stripes * (.5 + .5 * sin(uTime * 3. + id * 1.7)) * (1. + hit * (1.8 + sin(uTime * 25.)));
  vec3 c = mix(col, vec3(1.), .3) * beam;
  float a = beam * uAlpha;
  if (a < .005) discard;
  gl_FragColor = vec4(pow(c, vec3(2.2)) * uAlpha, a);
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
export const pathVert = /* glsl */ `
attribute float aSide; attribute float aT; attribute float aDist; attribute float aAlong;
varying float vSide; varying float vT; varying float vDist; varying float vAlong;
void main(){ vSide = aSide; vT = aT; vDist = aDist; vAlong = aAlong; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
/** Far Sight path: a magic beam with a bright core, a soft halo, a round end and a gentle colour
 *  drift (ice blue, violet, mint) that slowly flows along it. */
export const pathFrag = /* glsl */ `
precision highp float; varying float vSide; varying float vT; varying float vDist; varying float vAlong; uniform float uTime;
void main(){ float d = length(vec2(vSide, vAlong)); // the end cap is round
  if (d > 1.) discard;
  float core = smoothstep(.4,.24,d);
  float halo = exp(-pow(d/.6, 2.)) * smoothstep(1.,.75,d);
  // a rainbow running along the path
  float h = fract(vDist*.09 - uTime*.35);
  vec3 tint = clamp(abs(mod(h*6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.);
  tint = mix(tint, vec3(1.), .18);
  vec3 c = mix(tint*.95, mix(tint, vec3(1.), .35), core);
  gl_FragColor = vec4(c, clamp(core*.95 + halo*.42, 0., 1.)); }`;
/** Grand Finale ball trail: rainbow colours that run along the ribbon, fading to the tail. */
export const trailVert = /* glsl */ `
attribute float aSide; attribute float aT; varying float vSide; varying float vT;
void main(){ vSide = aSide; vT = aT; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
export const trailFrag = /* glsl */ `
precision highp float; varying float vSide; varying float vT; uniform float uTime;
void main(){ float h = fract(vT*1.3 - uTime*1.2);
  vec3 rgb = clamp(abs(mod(h*6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.);
  vec3 c = mix(rgb, vec3(1.), .18 + .4*(1.-smoothstep(0.,.25,vT)));
  float a = smoothstep(1.,.45,abs(vSide)) * (1.-vT) * .9;
  gl_FragColor = vec4(c, a); }`;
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
uniform float uAberr; uniform float uVignette; uniform float uFinale; uniform float uSlow; uniform vec2 uAspect;
${rainbowGLSL}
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
  // Grand Finale: rainbow sheen
  col += rainbow(uv.x+uv.y+uTime*.3)*uFinale*.07;
  // vignette
  col *= 1. - uVignette*dot(cc*1.2,cc*1.2);
  gl_FragColor = vec4(col,1.);
}`;

// ---------------- Additive overlay above the painted backdrop ----------------
export const overlayFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec2 vWorld;
uniform float uTime; uniform vec3 uAccent; uniform float uVariant; uniform float uFinale; uniform vec4 uBounds;
${noiseGLSL}
${rainbowGLSL}
void main(){
  vec2 w = vWorld; float t = uTime;
  vec3 col = vec3(0.);
  // soft light shafts from the upper left
  vec2 src = vec2(uBounds.x - 4., uBounds.w + 6.);
  vec2 d = w - src; float ang = atan(d.y, d.x);
  float shafts = pow(.5+.5*sin(ang*22. + sin(t*.2)*1.5), 6.) * (.5+.5*vnoise(vec2(ang*30., t*.15)));
  float fall = exp(-length(d)*.045);
  float shaftAmt = (abs(uVariant-5.)<.5 || abs(uVariant-2.)<.5 || abs(uVariant-7.)<.5) ? .03 : .06;
  bool snow = abs(uVariant-6.)<.5;
  col += mix(vec3(1.,.95,.8), uAccent, .3) * shafts * fall * shaftAmt;
  // floating motes: pollen (meadow/fairy/lagoon), embers (ember), crystal glints (cavern/grotto), dust (quarry), snow (frost)
  for (int i=0;i<2;i++){
    float fi = float(i);
    vec2 g = w*(.55+fi*.35) + vec2(fi*7.3, abs(uVariant-2.)<.5 ? -t*(.5+fi*.3) : snow ? t*(.35+fi*.25) : t*.06*(1.+fi));
    vec2 id = floor(g); vec2 f = fract(g)-.5; float h = hash21(id+fi*13.);
    f -= (hash22(id)-.5)*.7;
    f += vec2(sin(t*.8+h*40.), cos(t*.6+h*23.))*.18;
    float tw = .5+.5*sin(t*(2.+h*3.)+h*60.);
    float s = snow ? smoothstep(.09,.0,length(f))*step(.6,h)*(.6+.4*tw) : smoothstep(.08,.0,length(f))*step(.82,h)*tw;
    vec3 c = abs(uVariant-2.)<.5 ? vec3(1.,.45,.1)*1.6 : abs(uVariant-5.)<.5 ? vec3(.5,.8,1.)*1.4 : snow ? vec3(1.)*1.1 : abs(uVariant-7.)<.5 ? uAccent*1.5 : mix(uAccent, vec3(1.,1.,.8), .5);
    col += c*s*.5;
  }
  // Grand Finale rainbow rays
  if (uFinale > 0.) {
    vec2 c = w - vec2(10., 18.);
    float a = atan(c.y, c.x);
    float rays = pow(.5+.5*sin(a*18.+t*2.5), 3.);
    col += rainbow(a*.5+t*.15)*rays*uFinale*.45;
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
uniform float uExposure; uniform float uFieldDim; uniform float uTime; uniform float uFinale;
${noiseGLSL}
${sdRoundBoxGLSL}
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
  c = mix(c, c*vec3(1.08,1.02,1.12) + vec3(.02,.01,.03), uFinale*.6);
  gl_FragColor = vec4(c, 1.);
}`;

// ---------------- Play-field frame (slim gold hairlines + ornaments) ----------------
export const panelFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec2 uSize; uniform vec2 uPad; uniform float uTime; uniform float uFinale;
${sdRoundBoxGLSL}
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
  c = mix(c, c*vec3(1.1,1.05,1.2), uFinale);
  // soft shadows: outside the frame and just inside the field
  float sh = smoothstep(W + .45, W, d) * step(W, d) * .5 + smoothstep(-.35, 0., d) * step(d, 0.) * .35;
  vec4 col = vec4(vec3(0.), sh);
  col = mix(col, vec4(c, 1.), a);
  gl_FragColor = col;
}`;

// ---------------- Emberball meteor ----------------
// a molten rock: dark crust broken by flowing lava cracks, white-hot core light and a fiery rim
export const meteorVert = /* glsl */ `
varying vec3 vP; varying vec3 vN;
void main(){ vP = normalize(position); vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
export const meteorFrag = /* glsl */ `
precision highp float;
varying vec3 vP; varying vec3 vN; uniform float uTime; uniform float uAlpha;
float h31(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x), mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x), mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x), f.y), f.z); }
void main(){
  vec3 p = vP*2.6 + vec3(0., uTime*0.9, uTime*0.4);
  float n = n3(p)*0.6 + n3(p*2.1+7.3)*0.3 + n3(p*4.3-3.1)*0.1;
  // ridged noise: thin glowing cracks where the noise crosses its middle
  float crack = 1. - smoothstep(0.0, 0.11, abs(n-0.5));
  float facing = clamp(vN.z, 0., 1.);
  float pulse = 0.85 + 0.15*sin(uTime*13. + n*9.);
  vec3 crust = mix(vec3(0.16,0.035,0.02), vec3(0.42,0.1,0.03), n3(p*3.3));
  vec3 lava = mix(vec3(1.0,0.36,0.04), vec3(1.0,0.86,0.42), crack*crack);
  vec3 col = mix(crust, lava*1.35*pulse, crack);
  col += vec3(1.0,0.45,0.1) * pow(facing, 3.) * 0.12;           // hot core showing through
  col += vec3(1.0,0.38,0.05) * pow(1.-facing, 2.2) * 1.0;        // fiery rim
  gl_FragColor = vec4(col, uAlpha);
}`;

// ---------------- Piercing Arrow ----------------
// a glowing arrow drawn as a distance field on a quad (x: tail -> tip)
export const arrowFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform float uAlpha;
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h); }
void main(){
  vec2 p = (vUv - 0.5) * vec2(4.0, 1.0);          // quad is 4:1
  float d = seg(p, vec2(-1.75, 0.), vec2(1.35, 0.)) - 0.035;           // shaft
  // head: a filled triangle
  vec2 q = p - vec2(1.35, 0.);
  float head = max(-q.x, max(q.x - 0.55, abs(q.y) - (0.55 - q.x) * 0.5));
  d = min(d, head);
  // fletching: two swept vanes at the tail
  for (int k = 0; k < 2; k++) {
    float s = k == 0 ? 1. : -1.;
    d = min(d, seg(p, vec2(-1.2, 0.), vec2(-1.75, 0.3*s)) - 0.05);
    d = min(d, seg(p, vec2(-0.95, 0.), vec2(-1.5, 0.3*s)) - 0.05);
  }
  float core = 1. - smoothstep(0.0, 0.03, d);
  float glow = exp(-max(d, 0.) * 9.);
  float shimmer = 0.75 + 0.25 * sin(p.x * 6. - uTime * 30.);
  // gold arrow wrapped in a green magic glow
  vec3 col = vec3(1.0, 0.82, 0.3) * core * 1.5 + vec3(0.35, 1.0, 0.3) * glow * 0.85 * shimmer;
  gl_FragColor = vec4(col * uAlpha, 1.);
}`;

// ---------------- Shadow Step portal ----------------
// a swirling violet rift: dark heart, spiral arms and a bright rim; uOpen grows it from a point
export const portalFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform float uOpen; uniform float uAlpha; uniform float uDir;
void main(){
  vec2 p = (vUv - 0.5) * 2.0;
  p.y *= 1.9;                                       // seen at a slant: an ellipse
  float r = length(p) / max(uOpen, 0.001), a = atan(p.y, p.x);
  if (r > 1.25) discard;
  float arms = 0.5 + 0.5 * sin(a * 3. + r * 9. - uTime * 9. * uDir);
  float rim = exp(-pow((r - 0.86) * 9., 2.));
  float body = smoothstep(1.0, 0.55, r);
  vec3 col = mix(vec3(0.05, 0.0, 0.12), vec3(0.55, 0.25, 1.0), arms * smoothstep(0.15, 0.9, r) * 0.8);
  col += vec3(0.85, 0.65, 1.0) * rim * 1.8;
  float alpha = max(body * (0.75 + 0.25 * arms), rim) * uAlpha;
  gl_FragColor = vec4(col, alpha);
}`;
