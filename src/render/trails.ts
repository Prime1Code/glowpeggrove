// The light trails behind balls and the aim guide's dotted path. Methods of the Renderer (see the end of Renderer.ts).

import * as THREE from 'three';
import * as S from './shaders';
import { BALL_R } from '../game/rules';
import { PATH_MAX } from './materials';
import type { Renderer } from './Renderer';
import { TRAIL_FX, ballTrailVert, trailPointVert, spawnMote, stepMotes, type TrailId } from './trailfx';

/** a ball trail's ribbon runs through this many points per stored one */
const SUB = 4;
/** The trail shaders pick their colours as on a web page (sRGB); the game draws in linear light and turns the frame
 *  into sRGB at the end (OutputPass). So each one's colour goes into linear light first, else it comes out pale. */
const linear = (frag: string) => frag.replace('void main(){', 'void trailMain(){') + `
void main(){ trailMain(); float a = gl_FragColor.a;
  if (a > 0.) gl_FragColor.rgb = pow(max(gl_FragColor.rgb/a, 0.), vec3(2.2))*a; }`;

export const trailMethods = {
  /** The trail behind ball `i`: `style` 'finale' is the Grand Finale's rainbow (the last 0.4 s of the flight), a trail
   *  id one of the ball trails (src/render/trailfx.ts), null none (clears and hides it). */
  updateTrail(this: Renderer, i: number, p: { x: number; y: number } | null, t: number, style: 'finale' | TrailId | null = 'finale') {
    const MAX = 128; // the longest trail lasts 0.95 s: 114 points at 120 frames per second
    while (this.trails.length <= i) {
      const geo = new THREE.BufferGeometry();
      // a ball trail's ribbon is drawn through 4 points per stored one (smoothed, see below)
      const V = MAX * SUB;
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 2 * 3), 3));
      geo.setAttribute('aSide', new THREE.BufferAttribute(new Float32Array(V * 2).map((_, k) => (k % 2 ? 1 : -1)), 1));
      geo.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(V * 2), 1));
      geo.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(V * 2), 1));
      const idx: number[] = [];
      for (let k = 0; k < V - 1; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, this.trailMaterial('finale'));
      mesh.renderOrder = 4; mesh.frustumCulled = false; mesh.position.z = 0.5; mesh.visible = false;
      this.scene.add(mesh);
      this.trails.push({ mesh, geo, hist: [], style: null });
    }
    const tr = this.trails[i];
    // (the Standard trail has no ribbon: its sparks are the field's own particles)
    if (!p || !style || style === 'standard') { tr.hist.length = 0; tr.mesh.visible = false; return; }
    if (tr.style !== style) { tr.hist.length = 0; tr.style = style; tr.mesh.material = this.trailMaterial(style); }
    const fx = style === 'finale' ? null : TRAIL_FX[style], life = fx ? fx.life : 0.4;
    const h = tr.hist;
    // a jump (shadow step, a new ball in this slot) starts a fresh trail
    if (h.length && Math.hypot(h[0].x - p.x, h[0].y - p.y) > 2) h.length = 0;
    const d = h.length ? Math.hypot(h[0].x - p.x, h[0].y - p.y) : 0;
    if (!h.length || d > 0.02) h.unshift({ x: p.x, y: p.y, t, s: (h[0]?.s ?? 0) + d });
    else h[0].t = t;
    while (h.length > MAX || (h.length > 1 && t - h[h.length - 1].t > life)) h.pop();
    tr.mesh.visible = h.length > 1;
    if (h.length < 2) return;
    (tr.mesh.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
    const pos = tr.geo.getAttribute('position') as THREE.BufferAttribute, at = tr.geo.getAttribute('aT') as THREE.BufferAttribute;
    const as = tr.geo.getAttribute('aS') as THREE.BufferAttribute;
    if (!fx) {
      // the Grand Finale's rainbow, as it always was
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
    } else {
      // a ball trail: the stored points (one per frame) joined by a Catmull-Rom curve, so the ribbon bends smoothly
      // instead of in corners; it is as wide as the trail says, narrowing with age, rounded off under the ball
      const pts: { x: number; y: number; t: number; s: number }[] = [];
      const n = h.length, H = (k: number) => h[Math.max(0, Math.min(n - 1, k))];
      for (let k = 0; k < n - 1; k++) {
        const p0 = H(k - 1), p1 = H(k), p2 = H(k + 1), p3 = H(k + 2);
        for (let j = 0; j < SUB; j++) {
          const u = j / SUB, u2 = u * u, u3 = u2 * u;
          const cr = (a: number, b: number, c: number, e: number) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - e) * u2 + (3 * b - a - 3 * c + e) * u3);
          pts.push({ x: cr(p0.x, p1.x, p2.x, p3.x), y: cr(p0.y, p1.y, p2.y, p3.y), t: p1.t + (p2.t - p1.t) * u, s: p1.s + (p2.s - p1.s) * u });
        }
      }
      pts.push(h[n - 1]);
      const m = pts.length, head = h[0].s;
      for (let k = 0; k < m; k++) {
        const a = pts[Math.max(0, k - 1)], b = pts[Math.min(m - 1, k + 1)];
        let tx = b.x - a.x, ty = b.y - a.y;
        const l = Math.hypot(tx, ty) || 1;
        tx /= l; ty /= l;
        const age = Math.min(1, Math.max(0, (t - pts[k].t) / life));
        const w = fx.halfW * Math.pow(1 - age, fx.pow) * Math.sqrt(Math.min(1, (head - pts[k].s) / (fx.halfW * 1.4) + 0.12));
        pos.setXYZ(k * 2, pts[k].x + ty * w, pts[k].y - tx * w, 0);
        pos.setXYZ(k * 2 + 1, pts[k].x - ty * w, pts[k].y + tx * w, 0);
        at.setX(k * 2, age); at.setX(k * 2 + 1, age);
        as.setX(k * 2, pts[k].s); as.setX(k * 2 + 1, pts[k].s);
      }
      tr.geo.setDrawRange(0, (m - 1) * 6);
      as.needsUpdate = true;
    }
    pos.needsUpdate = true;
    at.needsUpdate = true;
  },

  /** The material of a trail style (made once each). */
  trailMaterial(this: Renderer, style: 'finale' | TrailId): THREE.ShaderMaterial {
    let m = this.trailMats.get(style);
    if (!m) {
      m = style === 'finale'
        ? new THREE.ShaderMaterial({ vertexShader: S.trailVert, fragmentShader: S.trailFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } } })
        : new THREE.ShaderMaterial({ vertexShader: ballTrailVert, fragmentShader: linear(TRAIL_FX[style].ribbon), transparent: true, depthWrite: false, side: THREE.DoubleSide,
          blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: { value: 0 } } });
      this.trailMats.set(style, m);
    }
    return m;
  },

  /** A ball trail's motes (petals, gold dust, stars …): shed along the flight of every ball wearing `style`, moved on
   *  and drawn as points with the trail's own shader. `balls` are this frame's ball spots and speeds. */
  updateMotes(this: Renderer, style: TrailId | null, balls: { x: number; y: number; vx: number; vy: number; d: number }[], t: number, dt: number) {
    const MAX = 600;
    if (!this.motePts) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage));
      for (const a of ['aSize', 'aAge', 'aSeed', 'aRot']) geo.setAttribute(a, new THREE.BufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage));
      const pts = new THREE.Points(geo, new THREE.ShaderMaterial());
      pts.frustumCulled = false; pts.renderOrder = 5; pts.position.z = 0.55;
      this.scene.add(pts);
      this.motePts = pts;
    }
    const P = this.motePts;
    if (style && TRAIL_FX[style].rate > 0 && this.settings.quality !== 'low') {
      if (this.moteStyle !== style) {
        this.motes.length = 0; this.moteStyle = style; this.moteAcc = 0;
        P.material = new THREE.ShaderMaterial({ vertexShader: trailPointVert, fragmentShader: linear(TRAIL_FX[style].mote), transparent: true, depthWrite: false, depthTest: false,
          blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: { value: 0 }, uScale: { value: 1 } } });
      }
      for (const b of balls) {
        this.moteAcc += b.d * TRAIL_FX[style].rate;
        while (this.moteAcc >= 1) { this.moteAcc -= 1; if (this.motes.length < MAX) this.motes.push(spawnMote(style, b.x, b.y, b.vx, b.vy)); }
      }
    } else if (!this.motes.length) { P.visible = false; return; }
    stepMotes(this.motes, dt, t);
    P.visible = this.motes.length > 0;
    if (!P.visible) return;
    const mat = P.material as THREE.ShaderMaterial;
    mat.uniforms.uTime.value = t; mat.uniforms.uScale.value = this.pMat.uniforms.uScale.value;
    const g = P.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute;
    const sz = g.getAttribute('aSize') as THREE.BufferAttribute, ag = g.getAttribute('aAge') as THREE.BufferAttribute;
    const sd = g.getAttribute('aSeed') as THREE.BufferAttribute, rt = g.getAttribute('aRot') as THREE.BufferAttribute;
    this.motes.forEach((q, k) => { pos.setXYZ(k, q.x, q.y, 0); sz.setX(k, q.size); ag.setX(k, q.age); sd.setX(k, q.seed); rt.setX(k, q.rot); });
    for (const a of [pos, sz, ag, sd, rt]) a.needsUpdate = true;
    g.setDrawRange(0, this.motes.length);
  },

  /** Far Sight path: a ribbon of constant width along the predicted path (null hides it). */
  updatePath(this: Renderer, pts: { x: number; y: number }[] | null) {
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
  },
};
