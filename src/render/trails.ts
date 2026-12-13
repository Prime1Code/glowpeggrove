// The light trails behind balls and the aim guide's dotted path. Methods of the Renderer (see the end of Renderer.ts).

import * as THREE from 'three';
import * as S from './shaders';
import { BALL_R } from '../game/rules';
import { PATH_MAX } from './materials';
import type { Renderer } from './Renderer';

export const trailMethods = {
  /** Extreme Fever rainbow trail for ball `i`: the last 0.4 s of its flight as a tapering ribbon
   *  whose colours cycle along it (null clears and hides it). */
  updateTrail(this: Renderer, i: number, p: { x: number; y: number } | null, t: number) {
    const MAX = 64;
    if (!this.trailMat) {
      this.trailMat = new THREE.ShaderMaterial({ vertexShader: S.trailVert, fragmentShader: S.trailFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } } });
    }
    while (this.trails.length <= i) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 2 * 3), 3));
      geo.setAttribute('aSide', new THREE.BufferAttribute(new Float32Array(MAX * 2).map((_, k) => (k % 2 ? 1 : -1)), 1));
      geo.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(MAX * 2), 1));
      const idx: number[] = [];
      for (let k = 0; k < MAX - 1; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, this.trailMat);
      mesh.renderOrder = 4; mesh.frustumCulled = false; mesh.position.z = 0.5; mesh.visible = false;
      this.scene.add(mesh);
      this.trails.push({ mesh, geo, hist: [] });
    }
    const tr = this.trails[i];
    if (!p) { tr.hist.length = 0; tr.mesh.visible = false; return; }
    const h = tr.hist;
    // a jump (shadow step, a new ball in this slot) starts a fresh trail
    if (h.length && Math.hypot(h[0].x - p.x, h[0].y - p.y) > 2) h.length = 0;
    if (!h.length || Math.hypot(h[0].x - p.x, h[0].y - p.y) > 0.02) h.unshift({ x: p.x, y: p.y, t });
    else h[0].t = t;
    while (h.length > MAX || (h.length > 1 && t - h[h.length - 1].t > 0.4)) h.pop();
    tr.mesh.visible = h.length > 1;
    if (h.length < 2) return;
    this.trailMat.uniforms.uTime.value = t;
    const pos = tr.geo.getAttribute('position') as THREE.BufferAttribute, at = tr.geo.getAttribute('aT') as THREE.BufferAttribute;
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
    pos.needsUpdate = true;
    at.needsUpdate = true;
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
