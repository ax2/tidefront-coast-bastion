/**
 * Island height field. Pure math, shared by terrain mesh, path elevation,
 * props placement and the ocean shader's shore mask.
 */
export function islandRadius(theta: number): number {
  return (
    44 +
    3.4 * Math.sin(theta * 3 + 0.7) +
    2.2 * Math.sin(theta * 5 + 2.1) +
    1.8 * Math.sin(theta * 2 - 1.1)
  );
}

export function islandT(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const th = Math.atan2(z, x);
  return r / islandRadius(th);
}

export function heightAt(x: number, z: number): number {
  const t = islandT(x, z);
  let h: number;
  if (t < 1) {
    const k = 1 - t;
    h = 0.18 + Math.pow(k, 1.5) * 8.6;
    // inland ridges
    h += k * 1.7 * Math.sin(x * 0.155 + 1.3) * Math.cos(z * 0.138 - 0.7);
    // a couple of dunes near the beach
    h += k * k * 1.2 * Math.sin(x * 0.31 - 0.4) * Math.sin(z * 0.27 + 1.1);
  } else {
    h = 0.18 - Math.pow(t - 1, 0.92) * 22;
  }
  return h;
}

/** Terrain normal by finite differences. */
export function normalAt(x: number, z: number): [number, number, number] {
  const e = 0.6;
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  const nx = -hx;
  const ny = 2 * e;
  const nz = -hz;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}
