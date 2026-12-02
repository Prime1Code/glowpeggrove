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

export const bgFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec2 vWorld;
uniform float uTime; uniform vec3 uSky1; uniform vec3 uSky2; uniform vec3 uHill; uniform vec3 uAccent;
uniform float uMoon; uniform float uVariant; uniform float uFever; uniform vec2 uView; // view size (world)
uniform vec4 uBounds; // minx,miny,maxx,maxy of view in world
${noiseGLSL}
vec3 rainbow(float t){ return 0.5+0.5*cos(6.28318*(t+vec3(0.,.33,.67))); }

float hills(float x, float base, float amp, float freq, float seed){
  return base + (fbm(vec2(x*freq+seed, seed))-.5)*amp*2. + sin(x*freq*1.7+seed)*amp*.35;
}
float trees(float x, float h, float freq, float seed){
  // pine silhouettes: triangles stacked on hill line
  float cell = floor(x*freq); float f = fract(x*freq);
  float r = hash11(cell+seed);
  float th = (0.4+r*0.8)/freq*2.2 * step(0.35, r);
  float w = abs(f-.5)*2.;
  float tri = th*(1.-w);
  float tiers = tri * (0.85+0.15*sin(f*40.));
  return h + max(tiers, 0.);
}

void main(){
  // normalized coords over the field-ish range (0..1 vertical by world y)
  vec2 w = vWorld;
  float y = (w.y + 2.)/20.; // 0 at below-field bottom, 1 above top
  float x = w.x;
  vec3 col = mix(uSky2, uSky1, smoothstep(0.05, 1.0, y));

  // stars + nebula at night
  if (uMoon > .5) {
    vec2 sg = w*3.2; vec2 id = floor(sg); vec2 f = fract(sg)-.5;
    float h = hash21(id);
    float tw = .55+.45*sin(uTime*(1.5+h*3.)+h*30.);
    float star = smoothstep(.06, .0, length(f-(hash22(id)-.5)*.6)) * step(.86, h) * tw;
    col += star*vec3(1.,.95,.85)*smoothstep(.25,.7,y);
    float neb = fbm(w*.18+vec2(uTime*.01,0.));
    col += uAccent*pow(neb,3.)*.35*smoothstep(.3,1.,y);
  }
  // aurora (starfall)
  if (abs(uVariant-5.)<.5) {
    float a = sin(x*.35+uTime*.4+fbm(vec2(x*.2,uTime*.05))*4.)*.6;
    float band = exp(-pow((y-.78-a*.06)*9.,2.));
    col += mix(vec3(.2,1.,.6), vec3(.6,.4,1.), .5+.5*sin(x*.2+uTime*.3))*band*.45;
    // shooting star
    float st = fract(uTime*.12); vec2 sp = vec2(mix(-2.,24.,st), mix(17.,10.,st));
    vec2 d = w-sp; float along = dot(d, normalize(vec2(-1.,.27)));
    float across = abs(dot(d, normalize(vec2(.27,1.))));
    col += vec3(1.)*smoothstep(.06,.0,across)*smoothstep(3.,0.,along)*step(0.,along)*.8;
  }

  // sun / moon
  vec2 sunP = vec2(uBounds.z - (uBounds.z-uBounds.x)*.08, 14.2);
  float sd = length(w - sunP);
  vec3 sunCol = uMoon>.5 ? vec3(1.,.97,.85) : vec3(1.,.93,.7);
  col += sunCol*smoothstep(1.1,1.0,sd)*.55;
  if (uMoon>.5) col -= vec3(.06)*smoothstep(1.,.0,length(w-sunP-vec2(.3,.15)))*smoothstep(1.1,1.0,sd); // crater shade
  col += sunCol*exp(-sd*.7)*.2;

  // clouds
  float cl = fbm(vec2(x*.12+uTime*.015, y*3.5));
  col = mix(col, mix(uSky2, vec3(1.), .5+uMoon*-.3), smoothstep(.55,.8,cl)*.45*smoothstep(.35,.8,y));

  // fever rainbow rays
  if (uFever > 0.) {
    vec2 c = w - vec2(10., 18.);
    float ang = atan(c.y, c.x);
    float rays = .5+.5*sin(ang*18.+uTime*2.5);
    col = mix(col, rainbow(ang*.5+uTime*.15)*(.6+.4*rays), uFever*.55);
  }

  // hill layers (far → near)
  float t = uTime;
  float h3 = trees(x, hills(x, 3.4, 1.2, .14, 3.), .9, 7.);
  float h2 = hills(x, 2.0, 1.0, .22, 17.);
  float h1 = hills(x, .6, .8, .3, 29.);
  vec3 far = mix(uHill, uSky2, .55);
  vec3 mid = mix(uHill, uSky2, .25);
  vec3 near = uHill*.75;
  col = mix(col, far, smoothstep(.04,-.04, w.y-h3));
  col = mix(col, mid, smoothstep(.04,-.04, w.y-h2));
  col = mix(col, near, smoothstep(.04,-.04, w.y-h1));

  // variant details
  if (abs(uVariant-2.)<.5) { // embers rising
    for (int i=0;i<3;i++){
      vec2 g = w*vec2(1.2,.8)+vec2(float(i)*3.1, -t*(.6+float(i)*.25));
      vec2 id=floor(g); vec2 f=fract(g)-.5; float h=hash21(id+float(i)*9.);
      f -= (hash22(id)-.5)*.6; f.x += sin(t*2.+h*20.)*.15;
      col += vec3(1.,.5,.15)*smoothstep(.07,0.,length(f))*step(.8,h)*1.4;
    }
  }
  if (abs(uVariant-4.)<.5) { // lagoon water
    float wl = 1.1 + sin(x*.8+t)*.05;
    float water = smoothstep(.03,-.03, w.y-wl);
    float rip = sin(x*3.+fbm(vec2(x*.5,w.y*4.-t))*6.+t*2.)*.5+.5;
    vec3 wc = mix(uHill*1.3, uSky2, .35+rip*.25) + vec3(.08)*pow(rip,8.);
    col = mix(col, wc, water);
  }
  if (abs(uVariant-1.)<.5 || abs(uVariant-0.)<.5) { // fireflies / pollen
    vec2 g = w*.7 + vec2(0., t*.05);
    vec2 id = floor(g); vec2 f=fract(g)-.5; float h=hash21(id);
    f -= vec2(sin(t*.7+h*30.), cos(t*.9+h*17.))*.25;
    float ff = smoothstep(.09,0.,length(f))*step(.7,h)*(.6+.4*sin(t*3.+h*50.));
    col += uAccent*ff*(uVariant>.5?1.2:.6);
  }
  if (abs(uVariant-3.)<.5) { // strata lines in quarry rocks
    float s = smoothstep(.05,.0,abs(fract(w.y*1.8+fbm(w*.5)*.8)-.5))*.06;
    col -= s*step(w.y, h2);
  }

  // subtle vignette in background
  vec2 vv = (w - (uBounds.xy+uBounds.zw)*.5)/((uBounds.zw-uBounds.xy)*.5);
  col *= 1. - .25*dot(vv*.7,vv*.7);
  col *= .78; // keep the backdrop below the bloom threshold so pegs pop
  gl_FragColor = vec4(col,1.);
}`;

// ---------------- Playfield frame ----------------
export const frameFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec2 uSize; uniform float uTime; uniform vec3 uAccent; uniform float uFever;
${noiseGLSL}
float sdRoundBox(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec2 p = (vUv-.5)*uSize;
  vec2 inner = uSize*.5 - vec2(.45);
  float d = sdRoundBox(p, inner, .5);
  float border = smoothstep(.04,0.,abs(d)-.16);
  // carved stone/gold border with filigree noise
  float fil = vnoise(p*6.)*.5+vnoise(p*14.)*.25;
  vec3 gold = mix(vec3(.42,.28,.08), vec3(.78,.6,.28), fil);
  gold += uAccent*.06*sin(uTime*1.5+p.x*.3+p.y*.3);
  float hl = smoothstep(.06,.0,abs(d+.05))*.25; // highlight line
  vec3 col = gold + hl;
  float a = border;
  // inner panel: slight darkening so pegs read clearly
  float inside = smoothstep(.02,-.02,d+.16);
  float vig = length(p/inner);
  vec3 panel = vec3(0.02,0.02,0.05);
  float pa = inside*(.32 + .2*smoothstep(.5,1.2,vig));
  vec4 res = vec4(panel, pa);
  res = mix(res, vec4(col,1.), a);
  // corner gems
  vec2 c = abs(p) - inner + vec2(.02);
  float gem = smoothstep(.32,.26,length(c));
  vec3 gemc = mix(uAccent, vec3(1.), .2) * (.55+.2*sin(uTime*2.+p.x));
  res = mix(res, vec4(gemc,1.), gem);
  gl_FragColor = res;
}`;

export const simpleVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

// ---------------- Pegs (instanced) ----------------
export const pegVert = /* glsl */ `
attribute vec3 aColor; attribute vec4 aState; // lit, dissolve, kind, seed
varying vec2 vUv; varying vec3 vColor; varying vec4 vState; varying vec2 vScale;
void main(){
  vUv = uv; vColor = aColor; vState = aState;
  vec3 pos = position;
  float dis = aState.y;
  pos.xy *= 1. + (1.-dis)*step(.001,dis)*0.8; // grow while dissolving
  vScale = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(pos,1.);
}`;

const pegShade = /* glsl */ `
uniform float uTime; uniform float uCB;
vec3 shadePeg(vec3 base, vec3 n, float lit, float kind, float seed){
  vec3 L = normalize(vec3(-.45,.6,.75));
  float diff = clamp(dot(n,L),0.,1.);
  float spec = pow(clamp(dot(reflect(-L,n), vec3(0,0,1)),0.,1.), 28.);
  float rim = pow(1.-n.z, 2.);
  vec3 c = base*(.35+.75*diff) + spec*.9 + rim*base*.5;
  if (lit > .5) {
    float pulse = .85+.15*sin(uTime*8.+seed*20.);
    c = mix(c, base*2.2+vec3(.45), .55)*pulse + spec*1.5;
  }
  return c;
}`;

export const roundPegFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec3 vColor; varying vec4 vState;
${pegShade}
${noiseGLSL}
void main(){
  vec2 p = (vUv-.5)*2.*1.7; // quad is 1.7x the peg radius
  float r = length(p);
  float lit = vState.x, dis = vState.y, kind = vState.z, seed = vState.w;
  vec4 outc = vec4(0.);
  if (r < 1.) {
    vec3 n = vec3(p, sqrt(1.-r*r));
    vec3 c = shadePeg(vColor, n, lit, kind, seed);
    // colorblind helper: orange pegs get a star mark, purple a ring
    if (uCB > .5) {
      float a = atan(p.y,p.x);
      if (abs(kind-1.)<.5) c = mix(c, vec3(1.), step(r, .35+.18*cos(a*5.))*.8);
      if (abs(kind-3.)<.5) c = mix(c, vec3(1.), smoothstep(.06,.0,abs(r-.55))*.8);
      if (abs(kind-2.)<.5) c = mix(c, vec3(1.), step(abs(p.x),.12)*step(r,.6)*.8 + step(abs(p.y),.12)*step(r,.6)*.8);
    }
    float edge = smoothstep(1.,.92,r);
    outc = vec4(c, edge);
  }
  // halo glow when lit
  float halo = lit * exp(-max(r-.9,0.)*3.5) * (1.-smoothstep(1.6,1.7,r)) * .8;
  outc.rgb += vColor*halo*(1.-outc.a);
  outc.a = max(outc.a, halo*.9);
  if (dis > 0.) {
    float n = vnoise(p*5.+seed*10.);
    float keep = step(1.-dis, n*.9+.1);
    outc.a *= dis*keep;
    outc.rgb += vec3(1.)*(1.-dis)*2.;
  }
  if (outc.a < .01) discard;
  gl_FragColor = outc;
}`;

export const brickPegFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec3 vColor; varying vec4 vState; varying vec2 vScale;
${pegShade}
${noiseGLSL}
float sdRoundBox(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  // quad covers brick with padding: scale.x = len*1.25, scale.y = T*2.4
  vec2 sz = vScale;
  vec2 p = (vUv-.5)*sz;
  vec2 half_ = vec2(sz.x/1.25, sz.y/2.4)*.5;
  float d = sdRoundBox(p, half_, half_.y*.95);
  float lit = vState.x, dis = vState.y, kind = vState.z, seed = vState.w;
  vec4 outc = vec4(0.);
  if (d < 0.) {
    float t = clamp(-d/half_.y, 0., 1.);
    vec2 g = vec2(0., p.y/half_.y);
    vec3 n = normalize(vec3(g.x*.0, g.y*.9, sqrt(max(1.-g.y*g.y*.81, .05))));
    if (abs(p.x) > half_.x-half_.y) { vec2 e = vec2((abs(p.x)-(half_.x-half_.y))*sign(p.x), p.y)/half_.y; n = normalize(vec3(e*.9, sqrt(max(1.-dot(e,e)*.81,.05)))); }
    vec3 c = shadePeg(vColor, n, lit, kind, seed);
    if (uCB > .5 && abs(kind-1.)<.5) c = mix(c, vec3(1.), step(.75, fract(p.x*3.))*.6);
    if (uCB > .5 && abs(kind-3.)<.5) c = mix(c, vec3(1.), step(abs(p.y), .04)*.7);
    outc = vec4(c, smoothstep(0., -.02, d));
  }
  float halo = lit*exp(-max(d,0.)*9.)*.8*step(0.,d);
  outc.rgb += vColor*halo*(1.-outc.a);
  outc.a = max(outc.a, halo*.9);
  if (dis > 0.) {
    float n = vnoise(p*12.+seed*10.);
    outc.a *= dis*step(1.-dis, n*.9+.1);
    outc.rgb += vec3(1.)*(1.-dis)*2.;
  }
  if (outc.a < .01) discard;
  gl_FragColor = outc;
}`;

// ---------------- Ball ----------------
export const ballFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform float uFire; uniform vec3 uSky1; uniform vec3 uSky2;
void main(){
  vec2 p = (vUv-.5)*2.*1.8; float r = length(p);
  vec4 c = vec4(0.);
  if (r<1.) {
    vec3 n = vec3(p, sqrt(1.-r*r));
    vec3 R = reflect(vec3(0,0,-1), n);
    vec3 env = mix(uSky2*.6, uSky1*1.1+.2, R.y*.5+.5);
    env = mix(env, vec3(.25,.2,.15), smoothstep(.0,-.4,R.y));
    float spec = pow(max(dot(R, normalize(vec3(-.4,.6,.7))),0.), 40.);
    vec3 col = env*.85 + vec3(.25) + spec*2.;
    if (uFire > .5) {
      float f = .5+.5*sin(uTime*30.+r*10.);
      col = mix(vec3(1.,.35,.05), vec3(1.,.95,.6), (1.-r)*1.2+f*.2)*1.8;
    }
    c = vec4(col, smoothstep(1.,.9,r));
  }
  float glow = exp(-max(r-.95,0.)*4.)*(1.-step(1.75,r))*(uFire>.5 ? 1.:.25);
  vec3 gc = uFire>.5 ? vec3(1.,.5,.1) : vec3(.8,.9,1.);
  c.rgb += gc*glow*(1.-c.a); c.a = max(c.a, glow*.8);
  if (c.a<.01) discard;
  gl_FragColor = c;
}`;

// ---------------- Bucket ----------------
export const bucketFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform float uGlow; uniform vec3 uAccent;
${noiseGLSL}
void main(){
  vec2 p = vec2((vUv.x-.5)*3.0, vUv.y*1.2-.25); // x: -1.5..1.5 world, y: -.25..0.95
  // basket body: trapezoid
  float topW = 1.28, botW = 1.0;
  float y = p.y;
  float wAt = mix(botW, topW, clamp((y+.2)/.8,0.,1.));
  float body = step(abs(p.x), wAt) * step(-.2, y) * step(y, .55);
  float hollow = step(abs(p.x), wAt-.16) * step(-.05, y);
  vec4 c = vec4(0.);
  if (body > .5) {
    // wicker weave
    float weave = sin(p.x*28.+step(.5,fract(y*9.))*3.14)*.5+.5;
    vec3 wood = mix(vec3(.45,.27,.1), vec3(.8,.55,.25), weave*.6+vnoise(p*20.)*.4);
    float band = smoothstep(.04,.0,abs(y-.48))+smoothstep(.04,.0,abs(y+.16));
    wood = mix(wood, vec3(1.,.85,.4), band);
    if (hollow > .5 && y > .1) wood *= .45; // inside shadow
    c = vec4(wood, 1.);
  }
  // magic rim glow
  float rim = exp(-abs(y-.55)*18.)*step(abs(p.x), topW+.1);
  vec3 g = mix(uAccent, vec3(1.,.95,.6), .5);
  c.rgb += g*rim*(.4+uGlow*2.)*(.8+.2*sin(uTime*6.));
  c.a = max(c.a, rim*.8);
  // sparkles above when glowing
  if (uGlow > 0.) {
    vec2 sp = p*6.+vec2(0.,-uTime*3.);
    vec2 id = floor(sp); float h=hash21(id);
    float s = smoothstep(.15,0.,length(fract(sp)-.5))*step(.8,h)*uGlow*step(.4,y);
    c.rgb += vec3(1.,.9,.5)*s; c.a = max(c.a, s);
  }
  if (c.a<.01) discard;
  gl_FragColor = c;
}`;

// ---------------- Cannon ----------------
export const cannonBaseFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform vec3 uAccent; uniform float uKick;
${noiseGLSL}
void main(){
  vec2 p = (vUv-.5)*2.; float r = length(p);
  vec4 c = vec4(0.);
  // ornate golden ring with a glowing orb
  float ring = smoothstep(.05,0.,abs(r-.82)-.12);
  float petals = smoothstep(.04,.0, r - (.95+.08*cos(atan(p.y,p.x)*8.)));
  vec3 gold = mix(vec3(.6,.4,.12), vec3(1.,.88,.5), vnoise(p*8.)*.6+.4*(p.y*.5+.5));
  c = mix(c, vec4(gold*.7,1.), petals);
  c = mix(c, vec4(gold,1.), ring);
  float orb = smoothstep(.62,.58,r);
  vec3 n = vec3(p/.6, sqrt(max(0.,1.-dot(p/.6,p/.6))));
  vec3 oc = mix(uAccent*.35, uAccent*.9, n.z) + pow(max(dot(n, normalize(vec3(-.4,.5,.8))),0.),20.);
  oc = oc*(.55+.12*sin(uTime*2.)) + uAccent*uKick*1.2;
  c = mix(c, vec4(oc,1.), orb);
  if (c.a<.01) discard;
  gl_FragColor = c;
}`;

export const cannonBarrelFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform vec3 uAccent; uniform float uKick;
${noiseGLSL}
void main(){
  vec2 p = vec2((vUv.x-.5)*2., vUv.y); // y 0 = muzzle (bottom), 1 = pivot
  float w = mix(.62, .9, smoothstep(.0,.15,p.y)) * (1.-.25*smoothstep(.15,1.,p.y));
  float body = step(abs(p.x), w);
  vec4 c = vec4(0.);
  if (body>.5){
    float shade = 1.-pow(abs(p.x)/w, 2.)*.7;
    vec3 wood = mix(vec3(.35,.2,.1), vec3(.6,.38,.18), vnoise(vec2(p.x*3., p.y*30.)));
    vec3 col = wood*shade;
    float bands = smoothstep(.03,.0,abs(p.y-.12))+smoothstep(.03,.0,abs(p.y-.5))+smoothstep(.03,0.,abs(p.y-.85));
    col = mix(col, vec3(1.,.85,.45)*shade*1.2, clamp(bands,0.,1.));
    // rune glow
    float rune = smoothstep(.02,.0,abs(fract(p.y*6.+.25)-.5)-.12)*step(abs(p.x),.12)*step(.2,p.y)*step(p.y,.8);
    col += uAccent*rune*(.6+.4*sin(uTime*3.))+uAccent*uKick;
    c = vec4(col,1.);
  }
  float muzzle = exp(-p.y*14.)*step(abs(p.x),.7)*uKick;
  c.rgb += vec3(1.,.9,.6)*muzzle*3.; c.a = max(c.a, muzzle);
  if (c.a<.01) discard;
  gl_FragColor = c;
}`;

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
  float shaftAmt = (abs(uVariant-5.)<.5 || abs(uVariant-2.)<.5) ? .05 : .11;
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
    col += c*s*.8;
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
export const panelFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec2 uSize; uniform float uTime; uniform vec3 uTint; uniform float uFever;
float sdRoundBox(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec2 p = (vUv-.5)*uSize;
  float d = sdRoundBox(p, uSize*.5, .25);
  float inside = smoothstep(.02,-.02,d);
  float edge = smoothstep(-1.6, 0., d); // darker towards the rim
  float a = inside*(.42 + .35*edge*edge);
  vec3 c = uTint;
  // gentle top sheen
  c += vec3(.25,.22,.3)*smoothstep(.3,.5,vUv.y)*(1.-vUv.y)*.15;
  // inner gold rim line
  float rim = smoothstep(.05,.0,abs(d+.12))*inside;
  c = mix(c, vec3(1.,.8,.4), rim*.6); a = max(a, rim*.7);
  gl_FragColor = vec4(c, a);
}`;
