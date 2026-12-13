// Meshes built for each level: Captain Brine's flippers, the pegs (round sprites, curved bricks, shields) and the
// bosses. Methods of the Renderer (see the end of Renderer.ts).

import * as THREE from 'three';
import { FIELD_W } from '../levels';
import { type Game } from '../game/Game';
import { BRICK_T, type FlipperGeom, PEG_R, type Peg } from '../game/rules';
import { flipperShape, KIND_INDEX, brickStrip } from './materials';
import type { Renderer } from './Renderer';

export const meshMethods = {
  /** The paddles' size and place differ per level: (re)build them for this one. */
  buildFlippers(this: Renderer, F: FlipperGeom) {
    for (const g of this.flippers) {
      this.scene.remove(g);
      g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    }
    this.flippers = [];
    this.flipGeom = F;
    const [rim, gold, wood, stripe] = this.flipMats;
    const outline = flipperShape(F, 0.07), trim = flipperShape(F, 0.025), body = flipperShape(F, -0.035);
    for (const side of [1, -1]) {
      const grp = new THREE.Group();
      const o = new THREE.Mesh(outline, rim), t2 = new THREE.Mesh(trim, gold), b = new THREE.Mesh(body, wood);
      const st = new THREE.Mesh(new THREE.PlaneGeometry(F.len * 0.62, 0.07), stripe);
      st.position.set(F.len * 0.52, 0, 0.03);
      const cap = new THREE.Mesh(new THREE.CircleGeometry(F.r0 * 0.62, 24), gold);
      cap.position.z = 0.04;
      o.renderOrder = 3; t2.renderOrder = 4; b.renderOrder = 4; st.renderOrder = 4; cap.renderOrder = 4;
      o.position.z = -0.02; t2.position.z = 0; b.position.z = 0.01;
      grp.add(o, t2, b, st, cap);
      grp.position.set(side > 0 ? F.px : FIELD_W - F.px, F.py, 0.7);
      grp.scale.set(side, 1, 1);
      grp.visible = false;
      this.scene.add(grp);
      this.flippers.push(grp);
    }
  },

  buildPegMeshes(this: Renderer, game: Game) {
    for (const m of [this.roundMesh, this.shadowMesh, this.haloMesh, this.roundBezel, this.shieldMesh, ...this.brickGroups.flatMap((b) => [b.gem, b.bezel])]) {
      if (m) { this.scene.remove(m); m.geometry.dispose(); }
    }
    this.shieldMesh = null;
    this.brickGroups = [];
    this.roundPegs = game.pegs.filter((p) => p.def.shape === 'round' && !p.def.boss);
    const nR = Math.max(1, this.roundPegs.length);
    const mkAttrs = (geo: THREE.BufferGeometry, n: number) => {
      geo.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aMark', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
      return geo;
    };
    const add = (m: THREE.InstancedMesh, count: number) => {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.count = count;
      this.scene.add(m);
      return m;
    };
    const kindAttr = (geo: THREE.BufferGeometry, list: Peg[]) => {
      geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(list.map((p) => KIND_INDEX[p.kind] ?? 0)), 1).setUsage(THREE.DynamicDrawUsage));
      return mkAttrs(geo, Math.max(1, list.length));
    };
    // round pegs: glossy gem sprites with a matching drop shadow underneath
    const D = PEG_R * 2 * 1.16;
    const rGeo = kindAttr(new THREE.PlaneGeometry(D, D), this.roundPegs);
    this.roundMesh = add(new THREE.InstancedMesh(rGeo, this.pegMatRound, nR), this.roundPegs.length);
    this.roundBezel = add(new THREE.InstancedMesh(rGeo, this.shadowMatRound, nR), this.roundPegs.length);
    this.roundMesh.renderOrder = 2;
    this.roundBezel.renderOrder = -4;

    // bricks: glossy pill sprites laid along a straight or curved strip
    const groups = new Map<string, Peg[]>();
    for (const p of game.pegs) {
      if (p.def.shape !== 'brick') continue;
      const key = `${(p.def.len ?? 0.8).toFixed(3)}|${(p.def.bend ?? 0).toFixed(3)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(p);
    }
    for (const list of groups.values()) {
      const len = list[0].def.len ?? 0.8, bend = list[0].def.bend ?? 0;
      const geo = kindAttr(brickStrip(len * 1.06, bend, BRICK_T * 1.22, 0.215), list);
      const g = { gem: add(new THREE.InstancedMesh(geo, this.pegMatBrick, list.length), list.length), bezel: add(new THREE.InstancedMesh(geo, this.shadowMatBrick, list.length), list.length), pegs: list };
      g.gem.renderOrder = 2;
      g.bezel.renderOrder = -4;
      this.brickGroups.push(g);
    }

    // any round peg can come to wear a shield (a curse, an ice peg, a raging boss)
    this.shieldPegs = game.pegs.filter((p) => p.def.shape === 'round' && !p.def.boss);
    if (this.shieldPegs.length) {
      this.shieldMesh = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(PEG_R * 3.1, PEG_R * 3.1), this.shieldMat, this.shieldPegs.length), this.shieldPegs.length);
      this.shieldMesh.renderOrder = 4;
    }

    this.buildBoss(game);
    const all = Math.max(1, game.pegs.length);
    this.haloMesh = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), all), game.pegs.length);
    this.haloMesh.renderOrder = 5;
    game.pegs.forEach((_, i) => this.haloMesh!.setColorAt(i, new THREE.Color()));
  },

  buildBoss(this: Renderer, game: Game) {
    for (const b of this.bossViews) {
      this.scene.remove(b.mesh, b.shadow, b.shield);
      b.mesh.geometry.dispose(); b.shadow.geometry.dispose(); b.shield.geometry.dispose(); b.mat.dispose(); (b.shadow.material as THREE.Material).dispose();
    }
    this.bossViews = game.bosses.map((B) => {
      const size = (B.def.r * 2) / 0.72;
      const mat = this.bossMat.clone();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      mesh.renderOrder = 3;
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(B.def.r * 2.4, B.def.r * 2.4), new THREE.MeshBasicMaterial({ map: this.glowTex, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
      shadow.renderOrder = -4;
      (mat.uniforms.uColor.value as THREE.Color).setRGB(...B.def.color);
      // Crystal Armor: the peg shield's glassy ring, boss-sized
      const shield = new THREE.Mesh(new THREE.PlaneGeometry(B.def.r * 2.75, B.def.r * 2.75), this.shieldMat);
      shield.renderOrder = 4;
      shield.visible = false;
      this.scene.add(mesh, shadow, shield);
      return { mesh, shadow, mat, shield };
    });
  },
};
