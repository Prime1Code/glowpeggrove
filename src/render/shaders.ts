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
export const binsFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform float uHit; uniform float uAlpha;
vec3 rainbow(float t){ return 0.5+0.5*cos(6.28318*(t+vec3(0.,.33,.67))); }
void main(){
  float x = vUv.x*5.; float id = floor(x); float f = fract(x);
  float center = 1.-abs(id-2.)/2.;
  vec3 c = rainbow(id*.18+uTime*.2)*(.5+center*.6);
  float wall = smoothstep(.05,.0,min(f,1.-f));
  c = mix(c, vec3(1.,.9,.5), wall);
  float flash = (abs(id-uHit)<.5) ? (.5+.5*sin(uTime*20.)) : 0.;
  c += flash*.8;
  float a = mix(.55, 1., wall) * smoothstep(1.,.3,vUv.y) * uAlpha;
  gl_FragColor = vec4(c*1.2, a);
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
void main(){ vT = aT; gl_PointSize = uScale*.14*(1.-aT*.5); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
export const guideFrag = /* glsl */ `
precision highp float; varying float vT; uniform vec3 uColor; uniform float uTime;
void main(){ vec2 p = gl_PointCoord*2.-1.; float a = smoothstep(1.,.5,length(p))*(1.-vT)*.9;
  gl_FragColor = vec4(uColor*a, a); }`;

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
  c = mix(c, c*uTint*1.6, .22);              // theme tint
  c = c/(c+.6)*1.6;                          // soft shoulder for bright skies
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
  float g = vnoise(gl_FragCoord.xy*.7) - .5;
  c *= 1. + g*.05;
  // vignette
  vec2 v = vUv-.5; c *= 1. - dot(v,v)*.9;
  c = mix(c, c*vec3(1.08,1.02,1.12) + vec3(.02,.01,.03), uFever*.6);
  gl_FragColor = vec4(c, 1.);
}`;

// ---------------- Play-field frame (slim gold hairlines + ornaments) ----------------
export const panelFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec2 uSize; uniform vec2 uPad; uniform float uTime; uniform float uFever;
float sdRoundBox(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float line(float d, float w, float aa){ return smoothstep(w+aa, w-aa, abs(d)); }
float diamond(vec2 p, float s){ return abs(p.x)+abs(p.y)-s; }
void main(){
  vec2 p = (vUv-.5)*(uSize+uPad*2.);
  vec2 hb = uSize*.5;
  float d = sdRoundBox(p, hb, .25);
  float aa = fwidth(d)*.9;
  // gold, brighter toward the top, shimmering slowly
  vec3 gold = mix(vec3(.55,.38,.17), vec3(.98,.82,.52), smoothstep(-hb.y, hb.y, p.y)*.7+.15);
  gold *= .92 + .12*sin(p.x*.35 - p.y*.2 + uTime*.6);
  gold = mix(gold, gold*vec3(1.1,1.05,1.2), uFever);
  float a = 0.; vec3 c = gold;
  float l1 = line(d, .028, aa);
  float l2 = line(d+.16, .012, aa)*.75;
  float l3 = line(d-.11, .010, aa)*.45;
  a = max(max(l1, l2), l3);
  // corner diamonds and small flourishes
  vec2 q = abs(p) - (hb - vec2(.08));
  float cd = diamond(q, .19);
  float corner = smoothstep(aa, -aa, cd);
  float cring = line(diamond(q, .3), .012, aa)*.7;
  // centre ornaments on the left/right/bottom edges
  float side = smoothstep(aa, -aa, diamond(vec2(abs(p.x)-hb.x, p.y), .12));
  float bot  = smoothstep(aa, -aa, diamond(vec2(p.x, p.y+hb.y), .12));
  float orn = max(max(corner, cring), max(side, bot));
  // dark backing behind ornaments so they read over the painting
  float back = smoothstep(aa, -aa, diamond(q, .27)) + smoothstep(aa, -aa, diamond(vec2(abs(p.x)-hb.x, p.y), .18)) + smoothstep(aa, -aa, diamond(vec2(p.x, p.y+hb.y), .18));
  a = max(a, orn);
  // soft outer shadow
  float sh = smoothstep(.7, 0., d) * step(0., d) * .45;
  vec4 col = vec4(vec3(0.), sh);
  col = mix(col, vec4(.03,.02,.04,.85), clamp(back,0.,1.)*(1.-orn));
  col = mix(col, vec4(c, 1.), a);
  gl_FragColor = col;
}`;
