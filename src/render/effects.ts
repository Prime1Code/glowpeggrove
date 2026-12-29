// Effects: screen shake, shock waves, particles and fireworks, slow motion and the Grand Finale, the hero beside the cannon,
// the ball in the cannon, arrows, Shadow Step and portals. Methods of the Renderer (see the end of Renderer.ts).

import * as THREE from 'three';
import * as S from './shaders';
import { HERO_ANIM } from './heroAnim';
import { type Game } from '../game/Game';
import { ARROW_SPEED, BALL_R } from '../game/rules';
import { MAX_PARTICLES, BASE, SHOW_HERO } from './materials';
import type { Renderer } from './Renderer';

export const effectMethods = {
  // ---------- effects API ----------
  addShake(this: Renderer, a: number) {
    if (this.settings.screenShake) this.shake = Math.min(1.2, this.shake + a);
  },

  shockwave(this: Renderer, x: number, y: number, strength = 1) {
    const s = this.worldToScreen(x, y);
    this.shock.set(s.x / this.canvas.clientWidth, 1 - s.y / this.canvas.clientHeight, 0, strength);
  },

  setHero(this: Renderer, id: string) {
    if (id === this.heroId) return;
    this.heroId = id;
    this.heroAnim = HERO_ANIM[id] ?? null;
    const t = this.texLoader.load(`${BASE}heroes/${id}_anim.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    this.heroMat.map?.dispose();
    this.heroMat.map = t;
    this.heroMat.needsUpdate = true;
  },

  /** Picks the hero's animation frame and places it standing on the launcher hub. */
  updateHero(this: Renderer, dt: number, aim: number) {
    this.heroMesh.visible = SHOW_HERO;
    if (!SHOW_HERO) return;
    const a = this.heroAnim, tex = this.heroMat.map;
    if (!a || !tex) return;
    this.heroT += dt;
    let r: number[];
    if (this.heroAttack >= 0) {
      this.heroAttack += dt;
      const f = Math.floor(this.heroAttack * 16);
      if (f >= a.attack.length) { this.heroAttack = -1; r = a.idle[0]; }
      else r = a.attack[f];
    } else {
      const n = a.idle.length, f = Math.floor(this.heroT * 7) % (n * 2 - 2 || 1);
      r = a.idle[f < n ? f : n * 2 - 2 - f]; // ping-pong idle loop
    }
    if (aim < -0.2) this.heroFacing = -1; else if (aim > 0.2) this.heroFacing = 1;
    const k = 1.8 / a.px; // atlas px -> launcher units (idle frame 1.8 units tall)
    const [x, y, w, h] = r;
    tex.repeat.set(w / a.w, h / a.h);
    tex.offset.set(x / a.w, 1 - (y + h) / a.h);
    const flip = this.heroFacing;
    this.heroMesh.scale.set(w * k * flip, h * k, 1);
    // bottom-left registered frames: put the feet anchor on the hub's top edge
    const left = -a.anchor * k;
    this.heroMesh.position.set(flip * (left + (w * k) / 2), 0.3 + (h * k) / 2 + Math.sin(this.heroT * 2.2) * 0.03, -0.1);
  },

  /** Ball resting in the muzzle while aiming; shows which hero power this shot carries. */
  updateLoadedBall(this: Renderer, g: Game, t: number) {
    const L = this.loaded;
    const show = g.state === 'aim' && g.ballsLeft > 0;
    L.ball.visible = L.glow.visible = L.halo.visible = show;
    if (!show) return;
    const p = g.launchPos();
    const power = g.powerCharges > 0 ? g.chargePower : null;
    L.ball.position.set(p.x, p.y, 1.3);
    L.muzzle.value.set(p.x, p.y, g.aimAngle);
    L.glow.position.set(p.x, p.y, 1.2);
    L.halo.position.set(p.x, p.y, 1.4);
    L.ball.rotation.z = t * 2;
    const gm = L.glow.material as THREE.SpriteMaterial, hm = L.halo.material as THREE.SpriteMaterial;
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    L.ball.material = power === 'emberball' ? L.fire : L.plain;
    // the size it will fly with (Puffball, Giant Ball); the Emberball keeps its own drawn size
    L.ball.scale.setScalar(power === 'emberball' ? 1.6 : g.shotRadius(false) / BALL_R);
    L.halo.visible = !!power;
    const style: Record<string, [string, number]> = { emberball: ['#ff6a10', 4.4], farsight: ['#7fd8ff', 2.4], lilypad: ['#6ef0b0', 2.4], vinechain: ['#9aff6a', 2.4], arrow: ['#d8ff8a', 2.4] };
    const [col, size] = power && style[power] ? style[power] : ['#fff0c0', 1.0];
    gm.color.set(col); gm.opacity = power ? 0.75 + pulse * 0.25 : 0.35;
    L.glow.scale.setScalar(size * (power ? 1 + pulse * 0.12 : 1));
    hm.color.set(col); hm.opacity = 0.35 + pulse * 0.25;
    L.halo.scale.setScalar(size * 0.55);
    if (!power || (power !== 'emberball' && Math.random() > 0.7)) return;
    if (power === 'emberball') {
      this.emit(p.x, p.y, 3, Math.random() < 0.5 ? '#ff7a1a' : '#ffd040', { speed: 0.7, life: 0.55, size: 0.5, grav: -3, drag: 2, shape: 0, grow: -0.5 });
      if (Math.random() < 0.3) this.emit(p.x, p.y, 1, '#ffe080', { speed: 1.6, life: 0.45, size: 0.14, grav: 2, shape: 1 });
    } else if (power === 'farsight') this.emit(p.x, p.y, 1, '#bfeaff', { speed: 1.1, life: 0.6, size: 0.18, grav: 0, drag: 2, shape: 1 });
    else if (power === 'lilypad') this.emit(p.x, p.y, 1, '#a8ffe0', { speed: 0.6, life: 0.8, size: 0.2, grav: -1.2, drag: 1.5, shape: 0 });
    else if (power === 'vinechain') this.emit(p.x, p.y, 1, '#b6ff8a', { speed: 0.9, life: 0.7, size: 0.2, grav: 0.8, drag: 2, shape: 1 });
    else if (power === 'arrow') this.emit(p.x, p.y, 1, '#e8ffb0', { speed: 1.4, life: 0.5, size: 0.16, grav: 0, drag: 3, shape: 1 });
  },

  /** Piercing Arrow: an arrow shoots from (ax, ay) to (bx, by), starting at game time t0. */
  spawnArrow(this: Renderer, ax: number, ay: number, bx: number, by: number, t0: number) {
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), this.arrowMat);
    mesh.renderOrder = 20; mesh.frustumCulled = false;
    mesh.rotation.z = Math.atan2(by - ay, bx - ax);
    this.scene.add(mesh);
    this.arrows.push({ mesh, ax, ay, dx: (bx - ax) / len, dy: (by - ay) / len, len, t0, sparked: 0 });
    // the bow twangs: a ring of green sparks where the ball touched
    this.emit(ax, ay, 22, '#d8ff9a', { speed: 4, life: 0.4, size: 0.18, grav: 0, drag: 4, shape: 1 });
    this.emit(ax, ay, 1, '#ffffff', { speed: 0, life: 0.18, size: 1.6, grav: 0, shape: 0 });
  },

  updateArrows(this: Renderer, g: Game) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      // flies as fast as the pegs it lights go off (see Game.arrowFrom), then fades at the wall
      const age = g.time - a.t0, dist = Math.min(a.len, age * ARROW_SPEED);
      const fade = age * ARROW_SPEED > a.len ? 1 - (age - a.len / ARROW_SPEED) / 0.18 : 1;
      if (fade <= 0) { this.scene.remove(a.mesh); a.mesh.geometry.dispose(); this.arrows.splice(i, 1); continue; }
      const hx = a.ax + a.dx * dist, hy = a.ay + a.dy * dist;
      a.mesh.position.set(hx - a.dx * 1.15, hy - a.dy * 1.15, 1.2);
      this.arrowMat.uniforms.uAlpha.value = fade;
      // a streak of sparks left in the air behind the arrow
      while (a.sparked < dist) {
        const f = a.sparked;
        this.emit(a.ax + a.dx * f, a.ay + a.dy * f, 1, '#d8ff9a', { speed: 0.35, life: 0.45, size: 0.2, grav: 0, shape: 1 });
        a.sparked += 0.3;
      }
      if (dist >= a.len && fade === 1) this.emit(hx, hy, 14, '#eaffb8', { speed: 3, life: 0.4, size: 0.16, grav: 0, drag: 3, shape: 1 });
    }
  },

  /** Shadow Step: the ball sinks into a rift at (x0, y0) and drops out of another at (x1, y1). */
  shadowStep(this: Renderer, x0: number, y0: number, x1: number, y1: number) {
    const mk = (x: number, y: number, out: boolean) => {
      const mat = new THREE.ShaderMaterial({ vertexShader: S.simpleVert, fragmentShader: S.portalFrag, transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
        uniforms: { uTime: { value: 0 }, uOpen: { value: 0 }, uAlpha: { value: 1 }, uDir: { value: out ? -1 : 1 } } });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), mat);
      mesh.renderOrder = out ? 3 : 14; mesh.position.set(x, y, out ? 0.3 : 1.0);
      this.scene.add(mesh);
      this.portals.push({ mesh, mat, t0: this.time, x, y, out });
    };
    mk(x0, y0, false);
    mk(x1, y1, true);
    // sucked in at the bottom ...
    for (let k = 0; k < 26; k++) {
      const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 0.8;
      this.emit(x0 + Math.cos(a) * r, y0 + Math.sin(a) * r * 0.5, 1, '#a07aff', { speed: r * 2.4, dir: a + Math.PI, spread: 0.2, life: 0.4, size: 0.3, grav: 0, drag: 0, shape: 0 });
    }
    // ... and burst out at the top
    this.emit(x1, y1, 46, '#c8a8ff', { speed: 4.5, life: 0.8, size: 0.32, grav: 1.5, drag: 1.5 });
    this.emit(x1, y1, 16, '#ffffff', { speed: 6, life: 0.35, size: 0.16, grav: 0, drag: 2, shape: 1 });
    this.shockwave(x1, y1, 0.6);
    this.shadowFx = 1;
  },

  updatePortals(this: Renderer, t: number) {
    for (let i = this.portals.length - 1; i >= 0; i--) {
      const p = this.portals[i], age = t - p.t0, life = 0.95;
      if (age > life) { this.scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mat.dispose(); this.portals.splice(i, 1); continue; }
      const open = Math.min(1, age / 0.14), close = Math.max(0, (age - (life - 0.35)) / 0.35);
      const e = 1 - Math.pow(1 - open, 3);
      p.mat.uniforms.uOpen.value = e * (1 - close * close) * (1 + 0.05 * Math.sin(t * 20));
      p.mat.uniforms.uAlpha.value = 1 - close;
      p.mat.uniforms.uTime.value = t;
      // the rifts breathe dark violet sparks
      if (Math.random() < 0.7 && close < 0.5) {
        const a = Math.random() * Math.PI * 2;
        this.emit(p.x + Math.cos(a) * 0.9, p.y + Math.sin(a) * 0.45, 1, '#b48cff', { speed: 0.8, dir: p.out ? a : a + Math.PI, spread: 0.3, life: 0.4, size: 0.2, grav: 0, shape: 1 });
      }
    }
  },

  setSlowMo(this: Renderer, on: boolean, x: number, y: number) {
    this.zoomTarget = on ? 3.4 : 1;
    this.focusTarget.set(on ? x : this.baseCenter.x, on ? y : this.baseCenter.y);
  },

  setFinale(this: Renderer, on: boolean, bowls = true) {
    this.finaleTarget = on ? 1 : 0;
    if (on && bowls && !this.bowls.visible) this.bowlsIn = 0;
    this.bowls.visible = this.bowlGroup.visible = on && bowls;
  },

  emit(this: Renderer, x: number, y: number, n: number, color: THREE.Color | string, opts: Partial<{ speed: number; life: number; size: number; grav: number; drag: number; shape: number; spread: number; dir: number; grow: number }> = {}) {
    const c = typeof color === 'string' ? new THREE.Color(color) : color;
    const q = this.settings.quality === 'low' ? 0.4 : this.settings.quality === 'medium' ? 0.7 : 1;
    const count = Math.ceil(n * q);
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const spread = opts.spread ?? Math.PI * 2;
      const a = (opts.dir ?? 0) + (Math.random() - 0.5) * spread;
      const sp = (opts.speed ?? 3) * (0.3 + Math.random() * 0.9);
      const life = (opts.life ?? 0.8) * (0.6 + Math.random() * 0.6);
      const jitter = 0.15;
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life, max: life, size: (opts.size ?? 0.25) * (0.6 + Math.random() * 0.8),
        r: Math.min(1, c.r + (Math.random() - 0.5) * jitter), g: Math.min(1, c.g + (Math.random() - 0.5) * jitter), b: Math.min(1, c.b + (Math.random() - 0.5) * jitter),
        grav: opts.grav ?? 4, drag: opts.drag ?? 1.5, shape: opts.shape ?? (Math.random() < 0.3 ? 1 : 0), grow: opts.grow ?? 0,
      });
    }
  },

  firework(this: Renderer, x: number, y: number, big = false) {
    const hues = ['#ff5a5a', '#ffd84a', '#5affb0', '#5ab0ff', '#d75aff', '#ff9a3a', '#ffffff'];
    const c = hues[Math.floor(Math.random() * hues.length)];
    const c2 = hues[Math.floor(Math.random() * hues.length)];
    const k = big ? 1.35 : 1;
    this.emit(x, y, 90 * k, c, { speed: 7.5 * k, life: 1.7, size: big ? 0.42 : 0.32, grav: 2.6, drag: 1.5, shape: 1 });
    this.emit(x, y, 45 * k, c2, { speed: 4.5 * k, life: 1.4, size: big ? 0.32 : 0.24, grav: 2.6, drag: 1.5, shape: 0 });
    if (big) this.emit(x, y, 6, c, { speed: 0.5, life: 0.35, size: 1.6, grav: 0, drag: 4 });
    // glitter that hangs and drifts down
    this.emit(x, y, 26 * k, '#fff6d0', { speed: 5 * k, life: 2.6, size: 0.14, grav: 1.2, drag: 2.4, shape: 1 });
    this.emit(x, y, 16, '#ffffff', { speed: 2.5, life: 0.5, size: 0.55, grav: 0, drag: 3 });
  },
};
