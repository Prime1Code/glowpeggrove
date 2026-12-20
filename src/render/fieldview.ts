// One frame of a game on the field: pegs, balls, bucket, cannon, flippers, links between pegs, bosses and their
// shields. Methods of the Renderer (see the end of Renderer.ts).

import * as THREE from 'three';
import { type Game } from '../game/Game';
import { BALL_R, FIRE_R, BRICK_T, BUCKET_HALF, BUCKET_Y, PEG_R, type Peg } from '../game/rules';
import { PEG_COLORS, KIND_INDEX } from './materials';
import type { Renderer } from './Renderer';

/** A peg turning colour (Blossom Seed, Orange Bloom, Orange Shuffle): how long it lasts, and when the bud opens in its
 *  new colour (seconds) */
const TURN_TIME = 1, TURN_AT = 0.45;

export const fieldViewMethods = {
  renderGame(this: Renderer, g: Game, dt: number, t: number) {
    const { m4, q, sc, pos, col, zAxis } = this;
    const hidden = (p: Peg) => p.removed && p.removing <= 0;
    const popScale = (p: Peg) => {
      if (p.removed) return p.removing * (1 + (1 - p.removing) * 0.6); // swell then vanish
      if (!p.lit) return 1;
      const k = Math.max(0, 1 - (g.time - p.litAt) * 5);
      return 1 + Math.sin(k * Math.PI) * 0.28;
    };
    const cb = this.settings.colorblind;
    // pegs turning colour (Blossom Seed, Orange Bloom, Orange Shuffle): until their second starts they keep the kind
    // they had; then the bud swells, opens in the new colour with a puff of petals and settles back to its size
    const turns = this.pegTurns;
    if (turns.size) for (const p of g.pegs) {
      const a = turns.get(p.id);
      if (!a) continue;
      if (p.lit || p.removed || t - a.start > TURN_TIME) { turns.delete(p.id); continue; }
      if (!a.burst && t - a.start >= TURN_AT) {
        a.burst = true;
        const toOrange = p.kind === 'orange';
        this.emit(p.x, p.y, 14, toOrange ? '#ffb0d8' : '#a8d8ff', { speed: 2.6, life: 0.7, size: 0.2, grav: -0.6, drag: 1.5, shape: 1 });
        this.emit(p.x, p.y, 8, PEG_COLORS[p.kind] ?? PEG_COLORS.blue, { speed: 1.6, life: 0.55, size: 0.18, grav: 0, shape: 1 });
      }
    }
    /** a turning peg: seconds into its turn (negative: not started), and the kind it shows now */
    const turnOf = (p: Peg) => { const a = turns.size ? turns.get(p.id) : undefined; if (!a) return null; const e = t - a.start; return { e, kind: e < TURN_AT ? a.from : p.kind }; };
    const writeList = (mesh: THREE.InstancedMesh, bezel: THREE.InstancedMesh | null, list: Peg[], brick: boolean) => {
      const glow = mesh.geometry.getAttribute('aGlow') as THREE.InstancedBufferAttribute;
      const mark = mesh.geometry.getAttribute('aMark') as THREE.InstancedBufferAttribute;
      const kind = mesh.geometry.getAttribute('aKind') as THREE.InstancedBufferAttribute;
      list.forEach((p, i) => {
        const tn = turnOf(p), turning = !!tn && tn.e >= 0, shown = tn ? tn.kind : p.kind;
        const s = (hidden(p) ? 0 : popScale(p)) * (turning ? 1 + 0.38 * Math.sin(Math.PI * Math.min(1, tn!.e / TURN_TIME)) : 1);
        pos.set(p.x, p.y, -0.05);
        kind.setX(i, KIND_INDEX[shown] ?? 0);
        q.setFromAxisAngle(zAxis, brick ? p.angle : 0);
        sc.set(s, s, s);
        m4.compose(pos, q, sc);
        mesh.setMatrixAt(i, m4);
        if (bezel) {
          // drop shadow: same sprite, offset down-right
          pos.set(p.x + 0.07, p.y - 0.1, -0.2);
          m4.compose(pos, q, sc);
          bezel.setMatrixAt(i, m4);
        }
        const pulse = 0.85 + 0.15 * Math.sin(t * 8 + p.id);
        glow.setX(i, p.lit ? pulse * (p.removed ? 1.5 : 1) : turning ? 0.7 * Math.sin(Math.PI * Math.min(1, tn!.e / TURN_TIME)) : shown === 'purple' ? 0.12 + 0.08 * Math.sin(t * 3) : 0);
        mark.setX(i, cb ? (shown === 'orange' ? 1 : shown === 'purple' ? 2 : 0) : 0);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (bezel) bezel.instanceMatrix.needsUpdate = true;
      glow.needsUpdate = true;
      mark.needsUpdate = true;
      kind.needsUpdate = true;
    };
    if (this.roundMesh) writeList(this.roundMesh, this.roundBezel, this.roundPegs, false);
    for (const bg of this.brickGroups) writeList(bg.gem, bg.bezel, bg.pegs, true);

    // shadows + halos
    if (this.haloMesh) {
      g.pegs.forEach((p, i) => {
        const s = hidden(p) || p.def.boss ? 0 : popScale(p);
        const brick = p.def.shape === 'brick';
        const L = brick ? (p.def.len ?? 0.8) + 0.3 : PEG_R * 2.6;
        const W = brick ? BRICK_T * 2.2 : PEG_R * 2.6;
        pos.set(p.x + 0.09, p.y - 0.13, -2);
        q.setFromAxisAngle(zAxis, brick ? p.angle : 0);
        sc.set(L * s, W * s, 1);
        m4.compose(pos, q, sc);
        this.shadowMesh?.setMatrixAt(i, m4);
        const hs = p.lit && !hidden(p) ? s * (1.0 + 0.08 * Math.sin(t * 6 + p.id)) : 0;
        pos.set(p.x, p.y, -0.5);
        sc.set((brick ? (p.def.len ?? 0.8) * 1.5 + 0.6 : PEG_R * 6) * hs, (brick ? BRICK_T * 4.5 : PEG_R * 6) * hs, 1);
        m4.compose(pos, q, sc);
        this.haloMesh!.setMatrixAt(i, m4);
        this.haloMesh!.setColorAt(i, col.copy(PEG_COLORS[p.kind]).multiplyScalar(0.9));
      });

      this.haloMesh.instanceMatrix.needsUpdate = true;
      if (this.haloMesh.instanceColor) this.haloMesh.instanceColor.needsUpdate = true;
    }

    // balls: they wear the trail of the player whose turn it is (online the other player's balls their own trail)
    const trail = this.peerTrail && g.duel && g.duel.turn === this.peerTrail.side ? this.peerTrail.trail() : this.ballTrail;
    while (this.ballMeshes.length < g.balls.length) {
      const ball = new THREE.Mesh(this.ballGeo, this.ballMat);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xff8a20, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      glow.scale.set(1.6, 1.6, 1);
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(BALL_R * 3, BALL_R * 3), new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.5 }));
      this.scene.add(ball, glow, shadow);
      this.ballMeshes.push({ ball, glow, shadow, px: NaN, py: NaN });
    }
    const moteBalls: { x: number; y: number; vx: number; vy: number; d: number }[] = [];
    this.ballMeshes.forEach((m, i) => {
      const b = g.balls[i];
      m.ball.visible = m.shadow.visible = !!b;
      m.glow.visible = !!b && (b.fire || b.clone);
      if (!b) return;
      const p = g.ballDrawPos(b);
      m.ball.position.set(p.x, p.y, 0.6);
      m.ball.rotation.z += dt * 4;
      m.ball.material = b.fire ? this.fireMat : this.ballMat;
      const br = b.r ?? (b.fire ? FIRE_R : BALL_R), rs = br / BALL_R;
      m.ball.scale.setScalar(rs);
      m.shadow.scale.setScalar(rs);
      m.shadow.position.set(p.x + 0.12, p.y - 0.16, -1.9);
      m.glow.position.set(p.x, p.y, 0.4);
      m.glow.scale.setScalar(b.fire ? (3.4 + Math.sin(t * 30) * 0.25) * (br / FIRE_R) : 1.6);
      (m.glow.material as THREE.SpriteMaterial).opacity = b.fire ? 0.4 : 1;
      (m.glow.material as THREE.SpriteMaterial).color.set(b.fire ? 0xff7a1a : 0xfff0a0);
      if (b.fire) {
        // comet: a dense flame tail laid along the path travelled this frame
        const fx0 = Number.isNaN(m.px) ? p.x : m.px, fy0 = Number.isNaN(m.py) ? p.y : m.py;
        const seg = Math.hypot(p.x - fx0, p.y - fy0), n = Math.min(6, 1 + Math.floor(seg / 0.12));
        // flames stream off the back half of the meteor so its molten face stays visible
        const hx = seg > 1e-4 ? (fx0 - p.x) / seg : 0, hy = seg > 1e-4 ? (fy0 - p.y) / seg : -1;
        for (let k = 0; k < n; k++) {
          const f = k / n, x = fx0 + (p.x - fx0) * f + hx * br, y = fy0 + (p.y - fy0) * f + hy * br;
          const a = Math.atan2(hy, hx) + (Math.random() - 0.5) * 2.4, rx = x + Math.cos(a) * br * 0.5, ry = y + Math.sin(a) * br * 0.5;
          this.emit(x, y, 1, '#ff9a30', { speed: 0.2, life: 0.2, size: 0.5, grav: 0, drag: 4, shape: 0 });
          this.emit(rx, ry, 1, Math.random() < 0.5 ? '#e8560a' : '#f08a14', { speed: 0.7, life: 0.55, size: 0.75, grav: -1.5, drag: 3, shape: 0, grow: -0.6 });
          this.emit(rx, ry, 1, '#b02a06', { speed: 1.0, life: 0.85, size: 0.65, grav: -2.5, drag: 2.5, shape: 0, grow: -0.4 });
          if (Math.random() < 0.35) this.emit(rx, ry, 1, '#5a2410', { speed: 0.5, life: 1.1, size: 0.7, grav: -1.2, drag: 2, shape: 0, grow: 0.5 });
        }
        if (Math.random() < 0.8) this.emit(p.x, p.y, 1, '#ffe080', { speed: 3, life: 0.55, size: 0.18, grav: 3, drag: 1, shape: 1 });
      }
      // the Grand Finale's rainbow; else the ball trail the player wears (its motes: below, for all balls together)
      this.updateTrail(i, p, t, g.finaleActive ? 'finale' : trail);
      if (!g.finaleActive && trail && !Number.isNaN(m.px)) moteBalls.push({ x: p.x, y: p.y, vx: (p.x - m.px) / Math.max(dt, 1e-3), vy: (p.y - m.py) / Math.max(dt, 1e-3), d: Math.min(1, Math.hypot(p.x - m.px, p.y - m.py)) });
      if (g.finaleActive) {
        // rainbow sparkles spraying off the trail, their hue running through the colours
        for (let k = 0; k < 2; k++) {
          this.rainbowCol.setHSL((t * 0.9 + k * 0.5 + Math.random() * 0.15) % 1, 1, 0.66);
          this.emit(p.x, p.y, 1, this.rainbowCol, { speed: 1.8, life: 0.75, size: 0.2, grav: 1.6, drag: 1.2, shape: 1 });
        }
      }
      if (this.shadowFx > 0) {
        // fresh out of the rift: violet smoke curls off the ball for a moment
        const k = this.shadowFx;
        this.emit(p.x, p.y, 2, Math.random() < 0.5 ? '#9a6cff' : '#d6b8ff', { speed: 0.9 * k, life: 0.6, size: 0.45 * k + 0.1, grav: 0.6, drag: 2, shape: 0, grow: 0.4 });
        if (Math.random() < 0.4) this.emit(p.x, p.y, 1, '#f0e0ff', { speed: 2, life: 0.4, size: 0.14, grav: 0, drag: 2, shape: 1 });
      }
      if (b.clone) this.emit(p.x, p.y, 1, '#ffe8a0', { speed: 0.3, life: 0.4, size: 0.22, grav: 0, shape: 1 });
      // the Standard trail: the sparks every ball has had all along (in the Grand Finale every ball has them)
      else if (!b.fire && (trail === 'standard' || g.finaleActive) && Math.random() < 0.6) this.emit(p.x, p.y, 1, '#cfe6ff', { speed: 0.15, life: 0.35, size: 0.2, grav: 0, shape: 0 });
      m.px = p.x; m.py = p.y;
    });
    for (let i = g.balls.length; i < this.ballMeshes.length; i++) { this.ballMeshes[i].px = this.ballMeshes[i].py = NaN; this.updateTrail(i, null, t); }
    this.updateMotes(g.finaleActive ? null : trail, moteBalls, t, dt);
    this.updateLoadedBall(g, t);
    this.updateArrows(g);
    this.updatePortals(t);

    // vine links -> particle strands
    {
      for (const v of g.vineLinks) {
        if (this.seenLinks.has(v)) continue;
        this.seenLinks.add(v);
        const len = Math.hypot(v.bx - v.ax, v.by - v.ay);
        if (v.kind === 'arrow') { this.spawnArrow(v.ax, v.ay, v.bx, v.by, v.t); continue; }
        if (v.kind === 'buddy') {
          // Orange Buddy: a comet of sparks flies from peg to peg over a glowing orange trail, and bursts at the buddy
          const n = Math.max(16, Math.round(len * 7));
          const nx = -(v.by - v.ay) / (len || 1), ny = (v.bx - v.ax) / (len || 1);
          for (let k = 0; k <= n; k++) {
            const f = k / n, wob = Math.sin(f * Math.PI) * 0.3;
            this.emit(v.ax + (v.bx - v.ax) * f + nx * wob, v.ay + (v.by - v.ay) * f + ny * wob, 1, k % 3 ? '#ffa040' : '#fff0b0', { speed: 0.25, life: 0.55 + f * 0.6, size: 0.38, grav: 0, drag: 0, shape: 1 });
          }
          this.emit(v.ax, v.ay, 26, '#fff0b0', { dir: Math.atan2(v.by - v.ay, v.bx - v.ax), spread: 0.06, speed: len / 0.3, drag: 0, grav: 0, life: 0.22, size: 0.45, shape: 1 });
          this.emit(v.bx, v.by, 24, '#ffc060', { speed: 4, life: 0.7, size: 0.32, grav: 0, shape: 1 });
          continue;
        }
        if (v.kind === 'star') {
          // Starfall streak from the sky / Piercing Arrow trail: a straight line of sparks
          const n = Math.max(8, Math.round(len * 3));
          const col = v.kind === 'star' ? '#fff1a0' : '#d8ff9a';
          for (let k = 0; k <= n; k++) {
            const f = k / n;
            this.emit(v.ax + (v.bx - v.ax) * f, v.ay + (v.by - v.ay) * f, 1, col, { speed: 0.4, life: 0.35 + f * 0.45, size: v.kind === 'star' ? 0.26 : 0.2, grav: 0, shape: 1 });
          }
          if (v.kind === 'star') this.emit(v.bx, v.by, 18, '#ffe680', { speed: 4, life: 0.6, size: 0.26, grav: 2, shape: 1 });
          continue;
        }
        const col = v.kind === 'spark' ? '#d8ff9a' : v.kind === 'blast' ? '#ffb050' : '#9aff6a';
        for (let k = 0; k <= 10; k++) {
          const f = k / 10;
          const wob = Math.sin(f * Math.PI) * 0.25;
          const nx = -(v.by - v.ay), ny = v.bx - v.ax;
          const l = Math.hypot(nx, ny) || 1;
          this.emit(v.ax + (v.bx - v.ax) * f + (nx / l) * wob, v.ay + (v.by - v.ay) * f + (ny / l) * wob, 2, col, { speed: 0.3, life: 0.6, size: 0.22, grav: 0, shape: 1 });
        }
      }
    }
    this.shadowFx = Math.max(0, this.shadowFx - dt * 1.4);

    // bucket
    this.bucket.visible = !g.finaleActive;
    this.bucket.position.set(g.bucketDrawX, BUCKET_Y + 0.05, 0.2);
    // Big Bucket: wider (eases there and back)
    this.bucket.scale.x += (g.bucketHalf / BUCKET_HALF - this.bucket.scale.x) * Math.min(1, dt * 6);
    this.bucketGlow = Math.max(0, this.bucketGlow - dt * 1.2);
    this.bucketGlowMat.opacity = Math.min(1, this.bucketGlow * 0.8);

    this.updateBoss(g, t);

    // crystal shields
    if (this.shieldMesh) {
      this.shieldPegs.forEach((p, i) => {
        const on = p.shield > 0 && !p.lit && !p.removed;
        const s = on ? 1 + 0.04 * Math.sin(t * 3 + p.id) : 0;
        pos.set(p.x, p.y, 0.1);
        q.setFromAxisAngle(zAxis, Math.sin(t * 0.7 + p.id) * 0.15);
        sc.set(s, s, 1);
        m4.compose(pos, q, sc);
        this.shieldMesh!.setMatrixAt(i, m4);
      });
      this.shieldMesh.instanceMatrix.needsUpdate = true;
    }

    // flippers
    if (this.flipGeom !== g.flip) this.buildFlippers(g.flip);
    this.flipAlpha += ((g.flippersVisible ? 1 : 0) - this.flipAlpha) * Math.min(1, dt * 7);
    const fa = g.flipperAngle;
    this.flippers.forEach((f, i) => {
      f.visible = this.flipAlpha > 0.01;
      f.rotation.z = i === 0 ? fa : -fa;
      const k = 0.6 + 0.4 * this.flipAlpha;
      f.scale.set((i === 0 ? 1 : -1) * k, k, 1);
    });
    for (const m of this.flipMats) m.opacity = this.flipAlpha * (m === this.flipMats[3] ? 0.85 : 1);

    // lily
    this.lilyAlpha += ((g.lilyActive ? 1 : 0) - this.lilyAlpha) * Math.min(1, dt * 6);
    this.lily.visible = this.lilyAlpha > 0.01;
    this.lilyMat.uniforms.uAlpha.value = this.lilyAlpha;

    // cannon aim
    (this.barrel.userData.pivot as THREE.Group).rotation.z = g.aimAngle;
    this.setHero(g.hero.id);
    this.updateHero(dt, g.aimAngle);
  },

  updateBoss(this: Renderer, g: Game, t: number) {
    g.bosses.forEach((B, i) => {
      const v = this.bossViews[i];
      if (!v) return;
      const { mesh: m, shadow } = v;
      // a fallen boss shrinks away
      m.visible = shadow.visible = B.hp > 0 || g.time - B.flash < 0.6;
      const hitK = Math.max(0, 1 - (g.time - B.flash) * 5);
      const s = (B.hp <= 0 ? Math.max(0.01, 1 - (g.time - B.flash) * 1.6) : 1) * (1 + hitK * 0.12) * (1 + 0.025 * Math.sin(t * 2.4 + i * 1.7));
      m.position.set(B.peg.x, B.peg.y, -0.04);
      m.scale.set(s, s, 1);
      shadow.position.set(B.peg.x + 0.14, B.peg.y - 0.2, -2.1);
      shadow.scale.set(s, s, 1);
      const u = v.mat.uniforms;
      u.uHp.value += (B.hp / B.max - u.uHp.value) * 0.2;
      u.uFlash.value = hitK;
      u.uTime.value = t + i * 3.1;
      v.shield.visible = B.hp > 0 && B.peg.shield > 0;
      if (v.shield.visible) {
        v.shield.position.set(B.peg.x, B.peg.y, 0.1);
        v.shield.rotation.z = Math.sin(t * 0.7 + i) * 0.15;
        v.shield.scale.setScalar(1 + 0.03 * Math.sin(t * 3 + i));
      }
    });
  },
};
