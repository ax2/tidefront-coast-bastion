import * as THREE from 'three';
import { heightAt, islandT } from '../world/heightfield';
import type { RouteId, Tide } from './types';

export interface SlotDef {
  id: number;
  x: number;
  z: number;
  name: string;
  /** visual / tactical category */
  tier: 'beach' | 'high' | 'water' | 'inland';
  hint: string;
}

export interface PathSample {
  x: number;
  y: number;
  z: number;
  /** cumulative length */
  d: number;
}

export interface PathDef {
  id: RouteId;
  name: string;
  color: number;
  control: [number, number][];
  samples: PathSample[];
  length: number;
  flying: boolean;
}

const RAW_PATHS: Record<RouteId, { name: string; color: number; control: [number, number][]; flying?: boolean }> = {
  reef: {
    name: '西侧礁湾',
    color: 0x53e0ff,
    control: [
      [-34, -54],
      [-38, -38],
      [-35, -24],
      [-26, -15],
      [-23, -4],
      [-16, 5],
      [-13, 16],
      [-6, 24],
      [0, 26],
    ],
  },
  shallows: {
    name: '东侧浅滩',
    color: 0x9dff8f,
    control: [
      [30, -52],
      [28, -40],
      [24, -30],
      [19, -21],
      [14, -11],
      [10, 1],
      [6, 13],
      [2, 24],
      [0, 26],
    ],
  },
  channel: {
    name: '东侧水道',
    color: 0xffd166,
    control: [
      [48, -28],
      [41, -17],
      [34, -7],
      [27, 3],
      [19, 11],
      [10, 20],
      [2, 25],
    ],
  },
  air: {
    name: '空中航线',
    color: 0xff7bd5,
    flying: true,
    control: [
      [2, -60],
      [7, -46],
      [0, -34],
      [-5, -20],
      [-2, -6],
      [3, 6],
      [0, 17],
      [0, 25],
    ],
  },
};

function samplePath(control: [number, number][], flying: boolean): PathSample[] {
  const pts = control.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.35);
  const divisions = 420;
  const out: PathSample[] = [];
  let acc = 0;
  let prev: THREE.Vector3 | null = null;
  for (let i = 0; i <= divisions; i++) {
    const p = curve.getPoint(i / divisions);
    const y = flying ? 7.5 + Math.sin(i * 0.35) * 0.8 : Math.max(heightAt(p.x, p.z), -0.55);
    if (prev) acc += Math.hypot(p.x - prev.x, p.z - prev.z);
    out.push({ x: p.x, y, z: p.z, d: acc });
    prev = p;
  }
  return out;
}

export const PATHS: Record<RouteId, PathDef> = (() => {
  const result = {} as Record<RouteId, PathDef>;
  (Object.keys(RAW_PATHS) as RouteId[]).forEach((id) => {
    const raw = RAW_PATHS[id];
    const samples = samplePath(raw.control, !!raw.flying);
    result[id] = {
      id,
      name: raw.name,
      color: raw.color,
      control: raw.control,
      samples,
      length: samples[samples.length - 1].d,
      flying: !!raw.flying,
    };
  });
  return result;
})();

export const GROUND_ROUTE: Record<Tide, RouteId> = {
  high: 'reef',
  low: 'shallows',
};

export const BASE_POS = new THREE.Vector3(0, 0, 33);
export const BASE_RADIUS = 7.2;

export const SLOTS: SlotDef[] = [
  { id: 0, x: -31, z: -34, name: '西岸礁台', tier: 'beach', hint: '扼守礁湾入口，覆盖第一批登陆点' },
  { id: 1, x: -40, z: -16, name: '西崖高台', tier: 'high', hint: '高地长射程，兼顾西侧弯道与中段' },
  { id: 2, x: -30, z: -4, name: '礁湾转角', tier: 'beach', hint: '弯道内侧，同一敌人会经过两次' },
  { id: 3, x: -22, z: 8, name: '西侧腹地', tier: 'inland', hint: '内陆安全位，覆盖基地西侧接近段' },
  { id: 4, x: -15, z: 19, name: '基地西翼', tier: 'inland', hint: '最后一道防线，覆盖两条路线的汇合处' },
  { id: 5, x: 27, z: -31, name: '东岸沙脊', tier: 'beach', hint: '浅滩入口，退潮时价值极高' },
  { id: 6, x: 36, z: -17, name: '东礁平台', tier: 'water', hint: '浅水礁台，覆盖东侧水道与浅滩咽喉' },
  { id: 7, x: 25, z: -9, name: '浅滩咽喉', tier: 'beach', hint: '浅滩最窄处，单塔覆盖整条捷径' },
  { id: 8, x: 18, z: 3, name: '东侧腹地', tier: 'inland', hint: '覆盖浅滩与水道的合流区域' },
  { id: 9, x: 12, z: 18, name: '基地东翼', tier: 'inland', hint: '基地东面最后火力' },
  { id: 10, x: -6, z: -15, name: '中央高地', tier: 'high', hint: '视野最好的制高点，可同时支援两路' },
  { id: 11, x: 5, z: -27, name: '北岸中段', tier: 'beach', hint: '两条路线中段的交汇压制位' },
  { id: 12, x: 0, z: -3, name: '内陆枢纽', tier: 'inland', hint: '岛心位置，覆盖范围最大' },
  { id: 13, x: -3, z: 13, name: '最后防线', tier: 'inland', hint: '紧贴基地，专门拦截漏防单位' },
  { id: 14, x: 7, z: 10, name: '基地前沿', tier: 'inland', hint: '正对基地入口，火力集中点' },
  { id: 15, x: 17, z: -20, name: '东内圈', tier: 'inland', hint: '浅滩内侧，兼顾空中航线' },
  { id: 16, x: -15, z: -3, name: '西内圈', tier: 'inland', hint: '礁湾内侧，兼顾空中航线' },
  { id: 17, x: 22, z: -40, name: '外海浅台', tier: 'water', hint: '前出平台，可在敌人上岸前先打一轮' },
];

export const SLOT_BY_ID = new Map(SLOTS.map((s) => [s.id, s]));

/** Sample a path by distance. */
export function pathAt(path: PathDef, dist: number): PathSample {
  const s = path.samples;
  if (dist <= 0) return s[0];
  if (dist >= path.length) return s[s.length - 1];
  let lo = 0;
  let hi = s.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid].d < dist) lo = mid;
    else hi = mid;
  }
  const a = s[lo];
  const b = s[hi];
  const span = b.d - a.d || 1;
  const t = (dist - a.d) / span;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    d: dist,
  };
}

export function slotGroundY(slot: SlotDef): number {
  return Math.max(heightAt(slot.x, slot.z), 0.1);
}

export const WATER_HIGH = 0.95;
export const WATER_LOW = -1.15;

export function tideWaterLevel(tide: Tide): number {
  return tide === 'high' ? WATER_HIGH : WATER_LOW;
}

/** True when the position is currently underwater for the given tide. */
export function isUnderwater(x: number, z: number, tide: Tide): boolean {
  return heightAt(x, z) < tideWaterLevel(tide) - 0.05;
}

export function routeIsAir(route: RouteId): boolean {
  return route === 'air';
}

export function routeTideLabel(tide: Tide): string {
  return tide === 'high' ? '涨潮' : '退潮';
}

export { islandT };
