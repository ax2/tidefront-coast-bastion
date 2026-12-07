import * as THREE from 'three';
import type { BranchId, EnemyId, TowerId } from '../config/types';

const matCache = new Map<string, THREE.MeshStandardMaterial>();

export function std(color: number, metal = 0.3, rough = 0.6, emissive?: number, ei = 1.2) {
  const key = `${color}_${metal}_${rough}_${emissive ?? 'x'}_${ei}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      metalness: Math.min(0.3, metal),
      roughness: rough,
      emissive: emissive ?? 0x000000,
      emissiveIntensity: emissive ? ei : 0,
      envMapIntensity: 1.15,
      flatShading: false,
    });
    matCache.set(key, m);
  }
  return m;
}

function glowMat(color: number, intensity = 2.2) {
  const key = `glow_${color}_${intensity}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: intensity,
      roughness: 0.3,
      metalness: 0.1,
    });
    matCache.set(key, m);
  }
  return m;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function box(w: number, h: number, d: number) {
  const k = `b${w}_${h}_${d}`;
  let g = geoCache.get(k);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    geoCache.set(k, g);
  }
  return g;
}
function cyl(rt: number, rb: number, h: number, seg = 10) {
  const k = `c${rt}_${rb}_${h}_${seg}`;
  let g = geoCache.get(k);
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg);
    geoCache.set(k, g);
  }
  return g;
}
function sph(r: number, seg = 12) {
  const k = `s${r}_${seg}`;
  let g = geoCache.get(k);
  if (!g) {
    g = new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2));
    geoCache.set(k, g);
  }
  return g;
}

function addShadow(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = false;
    }
  });
  return o;
}

export interface TowerModel {
  group: THREE.Group;
  head: THREE.Group;
  muzzles: THREE.Object3D[];
  spin?: THREE.Object3D;
  extra?: THREE.Object3D;
}

export const TOWER_SCALE = 1.95;
export const ENEMY_SCALE = 1.72;

const TOWER_BASE_COLOR = 0x5d707b;
const TOWER_TRIM = 0xff8a3c;

export function buildTowerModel(id: TowerId, level: number, branch: BranchId | null): TowerModel {
  const g = new THREE.Group();
  const bodyMat = std(TOWER_BASE_COLOR, 0.55, 0.5);
  const darkMat = std(0x36444d, 0.7, 0.42);
  const trimMat = std(0x5b6b73, 0.6, 0.45);

  // shared pedestal
  const foot = new THREE.Mesh(cyl(1.85, 2.15, 0.5, 12), darkMat);
  foot.position.y = 0.25;
  g.add(foot);
  const deck = new THREE.Mesh(cyl(1.7, 1.7, 0.28, 12), bodyMat);
  deck.position.y = 0.62;
  g.add(deck);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.74, 0.06, 5, 22), std(TOWER_TRIM, 0.4, 0.5, 0x923c00, 0.9));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.76;
  g.add(ring);

  // energy ring so each tower reads at a glance
  const energyRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.78, 0.075, 6, 26),
    new THREE.MeshBasicMaterial({
      color: towerColor(id),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  energyRing.rotation.x = Math.PI / 2;
  energyRing.position.y = 0.84;
  g.add(energyRing);

  const head = new THREE.Group();
  head.position.y = 0.9;
  g.add(head);

  const muzzles: THREE.Object3D[] = [];
  let spin: THREE.Object3D | undefined;
  let extra: THREE.Object3D | undefined;

  const energy = towerColor(id);
  const glow = glowMat(energy, 2.0);

  // level decorations: armor plating count
  const armorCount = Math.min(3, Math.max(0, level - 1));
  for (let i = 0; i < armorCount; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.6;
    const plate = new THREE.Mesh(box(0.5, 0.42, 0.9), trimMat);
    plate.position.set(Math.cos(a) * 1.42, 0.42, Math.sin(a) * 1.42);
    plate.rotation.y = -a;
    g.add(plate);
  }

  switch (id) {
    case 'gatling': {
      const turret = new THREE.Mesh(cyl(0.82, 0.95, 0.85, 10), bodyMat);
      turret.position.y = 0.3;
      head.add(turret);
      const back = new THREE.Mesh(box(1.0, 0.7, 0.6), darkMat);
      back.position.set(0, 0.3, -0.5);
      head.add(back);

      const barrels = level >= 4 && branch === 'B' ? 4 : level >= 3 ? 3 : 2;
      const spinGroup = new THREE.Group();
      spinGroup.position.set(0, 0.34, 0.55);
      head.add(spinGroup);
      for (let i = 0; i < barrels; i++) {
        const a = (i / barrels) * Math.PI * 2;
        const len = 1.5 + (level >= 4 ? 0.35 : 0) + (branch === 'A' ? 0.3 : 0);
        const b = new THREE.Mesh(cyl(0.1, 0.12, len, 7), darkMat);
        b.rotation.x = Math.PI / 2;
        b.position.set(Math.cos(a) * 0.2, Math.sin(a) * 0.2, len / 2);
        spinGroup.add(b);
        const tip = new THREE.Object3D();
        tip.position.set(Math.cos(a) * 0.2, Math.sin(a) * 0.2, len);
        spinGroup.add(tip);
        muzzles.push(tip);
      }
      const hub = new THREE.Mesh(cyl(0.34, 0.34, 0.3, 10), trimMat);
      hub.rotation.x = Math.PI / 2;
      spinGroup.add(hub);
      if (level >= 5) {
        const mag = new THREE.Mesh(box(0.5, 0.55, 0.8), std(0x2a343a, 0.8, 0.35));
        mag.position.set(0.62, 0.28, -0.25);
        head.add(mag);
        const e = new THREE.Mesh(sph(0.14, 8), glow);
        e.position.set(0.62, 0.55, -0.25);
        head.add(e);
      }
      if (branch === 'A') {
        const rail = new THREE.Mesh(box(0.16, 0.16, 1.2), std(0x9aa8b0, 0.9, 0.3));
        rail.position.set(0, 0.72, 0.5);
        head.add(rail);
      }
      spin = spinGroup;
      break;
    }
    case 'mortar': {
      const turret = new THREE.Mesh(cyl(0.9, 1.0, 0.7, 10), bodyMat);
      turret.position.y = 0.26;
      head.add(turret);
      const barrelLen = 1.5 + (level >= 4 ? 0.4 : 0);
      const barrelR = 0.3 + (level >= 5 ? 0.08 : 0);
      const barrel = new THREE.Mesh(cyl(barrelR * 0.85, barrelR, barrelLen, 10), darkMat);
      barrel.rotation.x = -0.72;
      barrel.position.set(0, 0.75, 0.42);
      head.add(barrel);
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 1.28, 1.02);
      head.add(muzzle);
      muzzles.push(muzzle);
      const collar = new THREE.Mesh(cyl(barrelR * 1.35, barrelR * 1.35, 0.26, 10), trimMat);
      collar.rotation.x = -0.72;
      collar.position.set(0, 1.0, 0.75);
      head.add(collar);
      if (branch === 'A') {
        const brake = new THREE.Mesh(cyl(barrelR * 1.5, barrelR * 1.2, 0.3, 8), std(0xffb066, 0.5, 0.4, 0x7a2a00, 0.7));
        brake.rotation.x = -0.72;
        brake.position.set(0, 1.24, 0.98);
        head.add(brake);
      }
      if (branch === 'B') {
        for (const sx of [-1, 1]) {
          const tank = new THREE.Mesh(cyl(0.24, 0.24, 0.9, 8), std(0xff7a3c, 0.4, 0.5, 0x6b2000, 0.8));
          tank.rotation.z = Math.PI / 2;
          tank.position.set(sx * 0.75, 0.35, -0.35);
          head.add(tank);
        }
      }
      if (level >= 5) {
        for (let i = 0; i < 3; i++) {
          const s = new THREE.Mesh(box(0.22, 0.22, 0.5), darkMat);
          s.position.set(-0.4 + i * 0.4, 0.95, -0.55);
          head.add(s);
        }
      }
      break;
    }
    case 'frost': {
      const turret = new THREE.Mesh(cyl(0.78, 0.92, 0.6, 10), bodyMat);
      turret.position.y = 0.22;
      head.add(turret);
      const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.09, 6, 18), std(0x9fdfe8, 0.3, 0.3, 0x1d6d7a, 1.1));
      ringA.rotation.x = Math.PI / 2;
      ringA.position.y = 0.72;
      head.add(ringA);
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.44 + (level >= 4 ? 0.1 : 0), 0), glowMat(0x9fe9ff, 2.4));
      crystal.position.y = 1.28;
      crystal.scale.y = 1.5;
      head.add(crystal);
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 1.3, 0.55);
      head.add(muzzle);
      muzzles.push(muzzle);
      const shards: THREE.Object3D[] = [];
      const shardCount = branch === 'B' ? 3 : 2;
      for (let i = 0; i < shardCount; i++) {
        const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), glowMat(0xbff2ff, 1.8));
        s.position.set(Math.cos((i / shardCount) * 6.28) * 1.05, 0.95, Math.sin((i / shardCount) * 6.28) * 1.05);
        head.add(s);
        shards.push(s);
      }
      const orbit = new THREE.Group();
      shards.forEach((s) => orbit.add(s));
      head.add(orbit);
      if (branch === 'A') {
        for (let i = 0; i < 4; i++) {
          const spike = new THREE.Mesh(cyl(0.02, 0.13, 0.6, 5), glowMat(0xd8f8ff, 1.4));
          const a = (i / 4) * Math.PI * 2;
          spike.position.set(Math.cos(a) * 0.62, 1.05, Math.sin(a) * 0.62);
          spike.rotation.z = Math.cos(a) * 0.5;
          spike.rotation.x = -Math.sin(a) * 0.5;
          head.add(spike);
        }
      }
      spin = orbit;
      break;
    }
    case 'arc': {
      const turret = new THREE.Mesh(cyl(0.72, 0.95, 0.55, 8), bodyMat);
      turret.position.y = 0.2;
      head.add(turret);
      const coils = level >= 5 ? 4 : level >= 4 ? 3 : 2;
      for (let i = 0; i < coils; i++) {
        const t = new THREE.Mesh(new THREE.TorusGeometry(0.5 + i * 0.05, 0.075, 6, 16), std(0x6d5a9a, 0.5, 0.4, 0x3a1d6b, 0.9));
        t.rotation.x = Math.PI / 2;
        t.position.y = 0.55 + i * 0.36;
        head.add(t);
      }
      const orb = new THREE.Mesh(sph(0.3, 12), glowMat(0xc9a3ff, 2.8));
      orb.position.y = 0.62 + coils * 0.36;
      head.add(orb);
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.62 + coils * 0.36, 0.4);
      head.add(muzzle);
      muzzles.push(muzzle);
      if (branch === 'B') {
        for (const sx of [-1, 1]) {
          const cap = new THREE.Mesh(cyl(0.16, 0.2, 0.7, 8), std(0x8f7bc4, 0.6, 0.35, 0x4a2a8a, 1.2));
          cap.position.set(sx * 0.85, 0.6, -0.1);
          head.add(cap);
        }
      }
      if (branch === 'A') {
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.035, 5, 26), glowMat(0xb98bff, 1.6));
        halo.rotation.x = Math.PI / 2.4;
        halo.position.y = 1.25;
        head.add(halo);
        extra = halo;
      }
      break;
    }
    case 'rail': {
      const turret = new THREE.Mesh(cyl(0.8, 0.95, 0.5, 8), bodyMat);
      turret.position.y = 0.18;
      head.add(turret);
      const len = 2.6 + (branch === 'A' ? 1.2 : 0) + (level >= 4 ? 0.3 : 0);
      const railMat = std(0x9fb0ba, 0.85, 0.3);
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(box(0.12, 0.22, len), railMat);
        rail.position.set(sx * 0.17, 0.62, len / 2 - 0.3);
        head.add(rail);
      }
      const core = new THREE.Mesh(box(0.16, 0.1, len * 0.92), glowMat(0x6cffb8, 2.6));
      core.position.set(0, 0.62, len / 2 - 0.3);
      head.add(core);
      const breech = new THREE.Mesh(box(0.62, 0.6, 0.8), darkMat);
      breech.position.set(0, 0.58, -0.42);
      head.add(breech);
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.62, len - 0.25);
      head.add(muzzle);
      muzzles.push(muzzle);
      if (branch === 'B') {
        const second = new THREE.Mesh(box(0.16, 0.1, len * 0.9), glowMat(0x8dffd0, 1.8));
        second.position.set(0, 0.86, len / 2 - 0.3);
        head.add(second);
      }
      if (branch === 'A') {
        const scope = new THREE.Mesh(cyl(0.1, 0.1, 0.7, 8), std(0x53e0ff, 0.4, 0.3, 0x0d5a78, 1.4));
        scope.rotation.x = Math.PI / 2;
        scope.position.set(0.3, 0.9, 0.4);
        head.add(scope);
      }
      if (level >= 5) {
        for (const sx of [-1, 1]) {
          const fin = new THREE.Mesh(box(0.06, 0.4, 0.6), railMat);
          fin.position.set(sx * 0.32, 0.62, -0.9);
          head.add(fin);
        }
      }
      break;
    }
    case 'radar': {
      const turret = new THREE.Mesh(cyl(0.7, 0.9, 0.6, 8), bodyMat);
      turret.position.y = 0.22;
      head.add(turret);
      const mast = new THREE.Mesh(cyl(0.1, 0.14, 1.9, 7), darkMat);
      mast.position.y = 1.2;
      head.add(mast);
      const spinGroup = new THREE.Group();
      spinGroup.position.y = 2.15;
      head.add(spinGroup);
      const dish = new THREE.Mesh(
        new THREE.SphereGeometry(0.85 + (level >= 5 ? 0.18 : 0), 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42),
        std(0xa8bcc6, 0.75, 0.35, 0x000000, 0)
      );
      dish.rotation.x = Math.PI * 0.62;
      spinGroup.add(dish);
      const tip = new THREE.Mesh(sph(0.1, 8), glowMat(0xffd166, 2.4));
      tip.position.set(0, 0.5, 0.35);
      spinGroup.add(tip);
      if (branch === 'A') {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          const bar = new THREE.Mesh(box(0.5, 0.06, 0.1), glowMat(0xffd166, 1.8));
          bar.position.set(Math.cos(a) * 0.55, 0.25, Math.sin(a) * 0.55);
          bar.rotation.y = -a;
          spinGroup.add(bar);
        }
      }
      if (branch === 'B') {
        const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.04, 5, 20), glowMat(0x53e0ff, 2.0));
        ringB.rotation.x = Math.PI / 2.6;
        spinGroup.add(ringB);
        const beam = new THREE.Mesh(cyl(0.02, 0.02, 3.2, 4), glowMat(0x53e0ff, 0.8));
        beam.rotation.x = Math.PI / 2;
        beam.position.set(0, 0.5, 1.6);
        spinGroup.add(beam);
      }
      spin = spinGroup;
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 2.15, 0.8);
      head.add(muzzle);
      muzzles.push(muzzle);
      break;
    }
  }

  if (level >= 5) {
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.05, 5, 26), glowMat(energy, 1.6));
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 0.8;
    g.add(ring2);
    extra = extra ?? ring2;
  }

  g.scale.setScalar(TOWER_SCALE);
  addShadow(g);
  return { group: g, head, muzzles, spin, extra };
}

export function towerColor(id: TowerId): number {
  switch (id) {
    case 'gatling': return 0x53e0ff;
    case 'mortar': return 0xff9a3c;
    case 'frost': return 0x9fe9ff;
    case 'arc': return 0xb98bff;
    case 'rail': return 0x6cffb8;
    case 'radar': return 0xffd166;
  }
}

// ---------------------------------------------------------------- enemies

export interface EnemyModel {
  group: THREE.Group;
  legs?: THREE.Object3D[];
  rotors?: THREE.Object3D[];
  shell?: THREE.Object3D;
  glowParts?: THREE.Mesh[];
  tentacles?: THREE.Object3D[];
  wings?: THREE.Object3D[];
  headObj?: THREE.Object3D;
  body?: THREE.Object3D;
  shieldMesh?: THREE.Mesh;
}

export function buildEnemyModel(id: EnemyId, def: { color: number; accent: number; radius: number }): EnemyModel {
  const g = new THREE.Group();
  const shellMat = std(def.color, 0.55, 0.45);
  const darkMat = std(0x22292e, 0.7, 0.4);
  const accentGlow = glowMat(def.accent, 2.4);
  const model: EnemyModel = { group: g };

  switch (id) {
    case 'grunt': {
      const body = new THREE.Mesh(box(0.9, 0.8, 0.7), shellMat);
      body.position.y = 1.05;
      g.add(body);
      const chest = new THREE.Mesh(box(0.55, 0.4, 0.2), darkMat);
      chest.position.set(0, 1.0, 0.4);
      g.add(chest);
      const eye = new THREE.Mesh(sph(0.13, 8), accentGlow);
      eye.position.set(0, 1.32, 0.36);
      g.add(eye);
      const head = new THREE.Mesh(box(0.42, 0.32, 0.4), darkMat);
      head.position.set(0, 1.52, 0.06);
      g.add(head);
      const legs: THREE.Object3D[] = [];
      for (const sx of [-1, 1]) {
        const hip = new THREE.Group();
        hip.position.set(sx * 0.3, 0.7, 0);
        const thigh = new THREE.Mesh(cyl(0.11, 0.09, 0.6, 6), darkMat);
        thigh.position.y = -0.3;
        hip.add(thigh);
        const shin = new THREE.Mesh(cyl(0.09, 0.07, 0.55, 6), darkMat);
        shin.position.set(0, -0.82, 0.06);
        hip.add(shin);
        const foot = new THREE.Mesh(box(0.26, 0.12, 0.42), shellMat);
        foot.position.set(0, -1.1, 0.1);
        hip.add(foot);
        g.add(hip);
        legs.push(hip);
      }
      for (const sx of [-1, 1]) {
        const arm = new THREE.Mesh(box(0.16, 0.16, 0.7), shellMat);
        arm.position.set(sx * 0.55, 1.0, 0.25);
        g.add(arm);
        const claw = new THREE.Mesh(box(0.2, 0.24, 0.24), accentGlow);
        claw.position.set(sx * 0.55, 1.0, 0.65);
        g.add(claw);
      }
      model.legs = legs;
      break;
    }
    case 'crab': {
      const body = new THREE.Mesh(box(1.1, 0.36, 0.9), shellMat);
      body.position.y = 0.62;
      g.add(body);
      const top = new THREE.Mesh(box(0.7, 0.22, 0.6), darkMat);
      top.position.y = 0.85;
      g.add(top);
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(sph(0.1, 7), accentGlow);
        eye.position.set(sx * 0.22, 0.9, 0.36);
        g.add(eye);
      }
      const legs: THREE.Object3D[] = [];
      for (let i = 0; i < 3; i++) {
        for (const sx of [-1, 1]) {
          const hip = new THREE.Group();
          hip.position.set(sx * 0.5, 0.6, -0.3 + i * 0.3);
          const l1 = new THREE.Mesh(box(0.5, 0.09, 0.09), darkMat);
          l1.position.set(sx * 0.25, 0, 0);
          l1.rotation.z = sx * 0.5;
          hip.add(l1);
          const l2 = new THREE.Mesh(box(0.09, 0.45, 0.09), darkMat);
          l2.position.set(sx * 0.46, -0.22, 0);
          hip.add(l2);
          g.add(hip);
          legs.push(hip);
        }
      }
      for (const sx of [-1, 1]) {
        const claw = new THREE.Mesh(box(0.3, 0.24, 0.4), shellMat);
        claw.position.set(sx * 0.72, 0.7, 0.5);
        claw.rotation.y = sx * 0.4;
        g.add(claw);
      }
      model.legs = legs;
      break;
    }
    case 'turtle': {
      const hull = new THREE.Mesh(box(1.9, 0.55, 1.5), darkMat);
      hull.position.y = 0.5;
      g.add(hull);
      const shell = new THREE.Mesh(sph(1.0, 10), shellMat);
      shell.scale.set(1.05, 0.62, 0.9);
      shell.position.y = 0.95;
      g.add(shell);
      const ridge = new THREE.Mesh(box(0.3, 0.28, 1.2), std(0x4e5c48, 0.5, 0.6));
      ridge.position.y = 1.4;
      g.add(ridge);
      const turret = new THREE.Mesh(cyl(0.34, 0.4, 0.4, 8), shellMat);
      turret.position.set(0, 1.55, -0.15);
      g.add(turret);
      const barrel = new THREE.Mesh(cyl(0.1, 0.1, 0.9, 6), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 1.6, 0.4);
      g.add(barrel);
      const eye = new THREE.Mesh(sph(0.11, 7), accentGlow);
      eye.position.set(0, 0.72, 0.78);
      g.add(eye);
      const wheels: THREE.Object3D[] = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const w = new THREE.Mesh(cyl(0.3, 0.3, 0.24, 10), darkMat);
          w.rotation.z = Math.PI / 2;
          w.position.set(sx * 0.95, 0.32, sz * 0.5);
          g.add(w);
          wheels.push(w);
        }
      }
      model.legs = wheels;
      break;
    }
    case 'shield': {
      const body = new THREE.Mesh(box(0.85, 0.95, 0.6), shellMat);
      body.position.y = 1.1;
      g.add(body);
      const head = new THREE.Mesh(box(0.4, 0.34, 0.36), darkMat);
      head.position.y = 1.75;
      g.add(head);
      const eye = new THREE.Mesh(sph(0.11, 7), accentGlow);
      eye.position.set(0, 1.78, 0.2);
      g.add(eye);
      const shieldPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.14, 6), std(0x2f4f6d, 0.8, 0.3, 0x1d5f8a, 0.9));
      shieldPlate.rotation.x = Math.PI / 2;
      shieldPlate.position.set(0, 1.1, 0.52);
      g.add(shieldPlate);
      const legs: THREE.Object3D[] = [];
      for (const sx of [-1, 1]) {
        const hip = new THREE.Group();
        hip.position.set(sx * 0.26, 0.66, 0);
        const leg = new THREE.Mesh(cyl(0.1, 0.08, 0.7, 6), darkMat);
        leg.position.y = -0.35;
        hip.add(leg);
        g.add(hip);
        legs.push(hip);
      }
      const bubble = new THREE.Mesh(
        sph(1.35, 16),
        new THREE.MeshStandardMaterial({
          color: 0x66d9ff,
          transparent: true,
          opacity: 0.22,
          emissive: 0x1a6f9a,
          emissiveIntensity: 1.2,
          roughness: 0.2,
          metalness: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      bubble.position.y = 1.1;
      g.add(bubble);
      model.shieldMesh = bubble;
      model.legs = legs;
      break;
    }
    case 'repair': {
      const body = new THREE.Mesh(box(1.0, 0.8, 0.85), shellMat);
      body.position.y = 0.95;
      g.add(body);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), darkMat);
      dome.position.y = 1.35;
      g.add(dome);
      const crossMat = glowMat(0x7dffb0, 2.0);
      const c1 = new THREE.Mesh(box(0.5, 0.12, 0.06), crossMat);
      c1.position.set(0, 1.05, 0.45);
      g.add(c1);
      const c2 = new THREE.Mesh(box(0.12, 0.5, 0.06), crossMat);
      c2.position.set(0, 1.05, 0.45);
      g.add(c2);
      const arms: THREE.Object3D[] = [];
      for (const sx of [-1, 1]) {
        const arm = new THREE.Group();
        arm.position.set(sx * 0.62, 1.05, 0);
        const a = new THREE.Mesh(box(0.14, 0.14, 0.6), darkMat);
        a.position.z = 0.2;
        arm.add(a);
        const tip = new THREE.Mesh(sph(0.12, 7), glowMat(0x7dffb0, 2.4));
        tip.position.z = 0.52;
        arm.add(tip);
        g.add(arm);
        arms.push(arm);
      }
      const aura = new THREE.Mesh(
        new THREE.RingGeometry(1.0, 1.15, 24),
        new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.16;
      g.add(aura);
      model.legs = arms;
      break;
    }
    case 'drone': {
      const body = new THREE.Mesh(box(0.7, 0.28, 0.7), shellMat);
      g.add(body);
      const nose = new THREE.Mesh(sph(0.24, 8), darkMat);
      nose.position.z = 0.32;
      g.add(nose);
      const eye = new THREE.Mesh(sph(0.11, 7), accentGlow);
      eye.position.set(0, 0, 0.48);
      g.add(eye);
      const rotors: THREE.Object3D[] = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const arm = new THREE.Mesh(box(0.5, 0.06, 0.08), darkMat);
          arm.position.set(sx * 0.32, 0.06, sz * 0.32);
          arm.rotation.y = sx * sz > 0 ? Math.PI / 4 : -Math.PI / 4;
          g.add(arm);
          const rotor = new THREE.Group();
          rotor.position.set(sx * 0.46, 0.16, sz * 0.46);
          for (let b = 0; b < 2; b++) {
            const blade = new THREE.Mesh(box(0.6, 0.02, 0.08), std(0x9fb3bf, 0.4, 0.4));
            blade.rotation.y = (b * Math.PI) / 2;
            rotor.add(blade);
          }
          g.add(rotor);
          rotors.push(rotor);
        }
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 4, 18), accentGlow);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.12;
      g.add(ring);
      model.rotors = rotors;
      break;
    }
    case 'jelly': {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), shellMat);
      dome.position.y = 1.0;
      g.add(dome);
      const core = new THREE.Mesh(sph(0.3, 10), glowMat(def.accent, 2.2));
      core.position.y = 0.92;
      g.add(core);
      const tentacles: THREE.Object3D[] = [];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const t = new THREE.Mesh(cyl(0.05, 0.02, 1.1, 5), std(0xb47bff, 0.3, 0.5, 0x4a1d7a, 0.8));
        t.position.set(Math.cos(a) * 0.4, 0.45, Math.sin(a) * 0.4);
        g.add(t);
        tentacles.push(t);
      }
      model.tentacles = tentacles;
      break;
    }
    case 'mini': {
      const b = new THREE.Mesh(sph(0.36, 10), shellMat);
      b.position.y = 0.4;
      g.add(b);
      const eye = new THREE.Mesh(sph(0.1, 7), accentGlow);
      eye.position.set(0, 0.45, 0.28);
      g.add(eye);
      const t1 = new THREE.Mesh(cyl(0.04, 0.02, 0.4, 4), std(0xb47bff, 0.3, 0.5));
      t1.position.set(0, 0.12, 0);
      g.add(t1);
      model.tentacles = [t1];
      break;
    }
    case 'skiff': {
      const hull = new THREE.Mesh(box(1.5, 0.34, 0.8), shellMat);
      hull.position.y = 0.28;
      g.add(hull);
      const bow = new THREE.Mesh(cyl(0.1, 0.42, 0.7, 4), shellMat);
      bow.rotation.z = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.position.set(0.85, 0.28, 0);
      g.add(bow);
      const cockpit = new THREE.Mesh(box(0.5, 0.4, 0.5), darkMat);
      cockpit.position.set(-0.2, 0.6, 0);
      g.add(cockpit);
      const eye = new THREE.Mesh(sph(0.1, 7), accentGlow);
      eye.position.set(-0.2, 0.62, 0.28);
      g.add(eye);
      const engine = new THREE.Mesh(cyl(0.16, 0.2, 0.5, 8), std(0x2a343a, 0.8, 0.35));
      engine.position.set(-0.9, 0.42, 0);
      engine.rotation.z = Math.PI / 2;
      g.add(engine);
      const wake = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 0.8, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x53e0ff, transparent: true, opacity: 0.5, depthWrite: false })
      );
      wake.rotation.z = Math.PI / 2;
      wake.position.set(-1.35, 0.42, 0);
      g.add(wake);
      model.rotors = [wake];
      break;
    }
    case 'boss_hermit': {
      const body = new THREE.Mesh(box(3.0, 1.5, 2.4), shellMat);
      body.position.y = 1.7;
      g.add(body);
      const shellTop = new THREE.Mesh(new THREE.SphereGeometry(2.05, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.55), std(0xd08a4f, 0.4, 0.55));
      shellTop.scale.set(1.0, 0.9, 1.05);
      shellTop.position.y = 2.1;
      g.add(shellTop);
      const shellInner = new THREE.Mesh(sph(1.35, 12), glowMat(0xffb347, 1.6));
      shellInner.position.y = 2.0;
      shellInner.scale.set(1, 0.6, 1);
      shellInner.visible = false;
      g.add(shellInner);
      const core = new THREE.Mesh(sph(0.85, 12), glowMat(0xff5a3c, 2.2));
      core.position.y = 2.0;
      g.add(core);
      for (const sx of [-1, 1]) {
        const claw = new THREE.Group();
        claw.position.set(sx * 1.7, 1.4, 1.0);
        const upper = new THREE.Mesh(box(0.55, 0.5, 1.1), std(0xe0a060, 0.5, 0.5));
        upper.position.z = 0.45;
        claw.add(upper);
        const lower = new THREE.Mesh(box(0.4, 0.32, 0.8), std(0xc08040, 0.5, 0.5));
        lower.position.set(0, -0.32, 0.5);
        claw.add(lower);
        g.add(claw);
      }
      const legs: THREE.Object3D[] = [];
      for (let i = 0; i < 4; i++) {
        for (const sx of [-1, 1]) {
          const hip = new THREE.Group();
          hip.position.set(sx * 1.5, 1.1, -0.9 + i * 0.62);
          const l1 = new THREE.Mesh(box(0.9, 0.16, 0.16), std(0xb07040, 0.5, 0.55));
          l1.position.set(sx * 0.45, 0.1, 0);
          l1.rotation.z = sx * 0.55;
          hip.add(l1);
          const l2 = new THREE.Mesh(box(0.14, 0.9, 0.14), std(0xb07040, 0.5, 0.55));
          l2.position.set(sx * 0.85, -0.35, 0);
          hip.add(l2);
          g.add(hip);
          legs.push(hip);
        }
      }
      model.legs = legs;
      model.shell = shellInner;
      model.glowParts = [core];
      break;
    }
    case 'boss_ray': {
      const body = new THREE.Mesh(box(2.2, 0.5, 2.6), shellMat);
      g.add(body);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.2, 6), shellMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.z = 1.6;
      g.add(nose);
      const wings: THREE.Object3D[] = [];
      for (const sx of [-1, 1]) {
        const w = new THREE.Group();
        w.position.set(sx * 1.0, 0, 0);
        const wing = new THREE.Mesh(box(3.4, 0.14, 1.9), std(0x4a6a96, 0.6, 0.4));
        wing.position.set(sx * 1.7, 0, 0);
        w.add(wing);
        const tipL = new THREE.Mesh(box(0.5, 0.1, 1.2), accentGlow);
        tipL.position.set(sx * 3.2, 0.02, 0);
        w.add(tipL);
        g.add(w);
        wings.push(w);
      }
      const tail = new THREE.Mesh(cyl(0.06, 0.18, 3.0, 6), darkMat);
      tail.rotation.x = Math.PI / 2;
      tail.position.z = -2.4;
      g.add(tail);
      const eyeL = new THREE.Mesh(sph(0.2, 8), glowMat(0x66d9ff, 2.6));
      eyeL.position.set(-0.45, 0.3, 1.4);
      g.add(eyeL);
      const eyeR = eyeL.clone();
      eyeR.position.x = 0.45;
      g.add(eyeR);
      const bubble = new THREE.Mesh(
        sph(3.2, 18),
        new THREE.MeshStandardMaterial({
          color: 0x66d9ff, transparent: true, opacity: 0.14, emissive: 0x1a6f9a,
          emissiveIntensity: 1.4, roughness: 0.2, side: THREE.DoubleSide, depthWrite: false,
        })
      );
      g.add(bubble);
      model.shieldMesh = bubble;
      model.wings = wings;
      break;
    }
    case 'boss_leviathan': {
      const core = new THREE.Mesh(box(3.4, 2.6, 4.2), shellMat);
      core.position.y = 3.0;
      g.add(core);
      const headObj = new THREE.Group();
      headObj.position.set(0, 3.2, 2.6);
      const skull = new THREE.Mesh(box(2.2, 1.5, 2.0), std(0x3b5566, 0.6, 0.4));
      headObj.add(skull);
      const jaw = new THREE.Mesh(box(1.8, 0.5, 1.6), std(0x24323c, 0.7, 0.4));
      jaw.position.set(0, -0.9, 0.2);
      headObj.add(jaw);
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(sph(0.26, 9), glowMat(0xff4d3d, 3.0));
        eye.position.set(sx * 0.55, 0.28, 1.0);
        headObj.add(eye);
      }
      for (let i = 0; i < 4; i++) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.0, 5), std(0x8fa3ad, 0.8, 0.3));
        horn.position.set(-0.6 + i * 0.4, 0.9, 0.4);
        horn.rotation.x = -0.35;
        headObj.add(horn);
      }
      g.add(headObj);
      model.headObj = headObj;
      for (const sx of [-1, 1]) {
        const shoulder = new THREE.Mesh(box(1.2, 1.2, 1.6), std(0x2f4858, 0.6, 0.45));
        shoulder.position.set(sx * 2.2, 3.2, 0.2);
        g.add(shoulder);
        const arm = new THREE.Mesh(box(0.7, 2.2, 0.7), std(0x334d5e, 0.6, 0.45));
        arm.position.set(sx * 2.6, 1.9, 0.6);
        g.add(arm);
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.3, 5), std(0x9fb0ba, 0.85, 0.3));
        claw.position.set(sx * 2.6, 0.7, 1.1);
        claw.rotation.x = Math.PI;
        g.add(claw);
      }
      const legs: THREE.Object3D[] = [];
      for (let i = 0; i < 3; i++) {
        for (const sx of [-1, 1]) {
          const hip = new THREE.Group();
          hip.position.set(sx * 1.4, 2.0, -1.4 + i * 1.2);
          const l1 = new THREE.Mesh(box(0.6, 0.4, 0.6), std(0x334d5e, 0.6, 0.45));
          l1.position.set(sx * 0.4, 0, 0);
          hip.add(l1);
          const l2 = new THREE.Mesh(box(0.4, 1.6, 0.4), std(0x24323c, 0.7, 0.4));
          l2.position.set(sx * 0.7, -0.9, 0);
          hip.add(l2);
          g.add(hip);
          legs.push(hip);
        }
      }
      model.legs = legs;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.1, 5, 30), glowMat(0xff4d3d, 1.8));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 3.0;
      g.add(ring);
      break;
    }
  }

  g.scale.setScalar(ENEMY_SCALE);
  addShadow(g);
  return model;
}

export function animateEnemy(model: EnemyModel, id: EnemyId, t: number, moving: boolean) {
  const spd = moving ? 1 : 0.25;
  switch (id) {
    case 'grunt':
      if (model.legs) {
        model.legs.forEach((l, i) => {
          l.rotation.x = Math.sin(t * 9 * spd + i * Math.PI) * 0.55;
        });
      }
      break;
    case 'crab':
      if (model.legs) {
        model.legs.forEach((l, i) => {
          l.rotation.z = Math.sin(t * 11 * spd + i * 1.1) * 0.35;
        });
      }
      break;
    case 'turtle':
      if (model.legs) {
        model.legs.forEach((w) => {
          w.rotation.x += 0.02 * spd * 60 * 0.016;
        });
      }
      break;
    case 'drone':
      if (model.rotors) {
        model.rotors.forEach((r, i) => {
          r.rotation.y = t * 38 + i;
        });
      }
      break;
    case 'jelly':
      if (model.tentacles) {
        model.tentacles.forEach((te, i) => {
          te.rotation.x = Math.sin(t * 2.6 + i * 1.2) * 0.28;
          te.rotation.z = Math.cos(t * 2.2 + i) * 0.24;
        });
      }
      break;
    case 'mini':
      if (model.tentacles) {
        model.tentacles[0].rotation.x = Math.sin(t * 5) * 0.4;
      }
      break;
    case 'repair':
      if (model.legs) {
        model.legs.forEach((a, i) => {
          a.rotation.x = Math.sin(t * 3 + i * 2) * 0.4;
        });
      }
      break;
    case 'shield':
      if (model.legs) {
        model.legs.forEach((l, i) => {
          l.rotation.x = Math.sin(t * 7 + i * Math.PI) * 0.45;
        });
      }
      break;
    case 'boss_hermit':
      if (model.legs) {
        model.legs.forEach((l, i) => {
          l.rotation.x = Math.sin(t * 3.4 * spd + i * 0.8) * 0.3;
        });
      }
      break;
    case 'boss_ray':
      if (model.wings) {
        model.wings.forEach((w, i) => {
          w.rotation.z = Math.sin(t * 2.0) * 0.34 * (i === 0 ? 1 : -1);
        });
      }
      break;
    case 'boss_leviathan':
      if (model.legs) {
        model.legs.forEach((l, i) => {
          l.rotation.x = Math.sin(t * 2.4 * spd + i * 0.9) * 0.28;
        });
      }
      if (model.headObj) {
        model.headObj.rotation.x = Math.sin(t * 1.1) * 0.06;
        model.headObj.position.y = 3.2 + Math.sin(t * 1.6) * 0.12;
      }
      break;
    case 'skiff':
      if (model.rotors) {
        const s = 0.7 + Math.sin(t * 12) * 0.3;
        model.rotors[0].scale.set(s, s, s);
      }
      break;
  }
}

export function disposeModel(root: THREE.Object3D) {
  root.parent?.remove(root);
}
