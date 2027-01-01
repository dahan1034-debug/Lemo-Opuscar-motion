// The plan of the old city: streets, blocks, plots, buildings, collision grid.
// A BSP over a street-carved grid: it produces the dense, rectilinear fabric of
// Sana'a's towers, with narrow alleys, dead ends, the souq and the great mosque.

export const SIZE = 176;             // metres, -88 .. 88
export const PLAN_RES = 0.5;
export const COLL_RES = 0.25;

const FREE = 0, STREET = 1, PLAZA_CELL = 2, BUILT = 3, WALL = 4;

export const PLAZA = { x0: -15, z0: -45, x1: 21, z1: -13 };
export const MOSQUE = { x0: -11, z0: -44, x1: 17, z1: -27 };
export const GATE = { x: 78, z: 4, width: 4.6, height: 7.2 };
export const SOUQ = { width: 6.8 };

const SOUQ_PATH = [
  [-88, -3], [-62, -1], [-40, 1], [-22, -3], [-2, 0], [16, 2], [34, 4], [52, 1], [64, 3], [78, 4], [88, 4],
];

const STREETS = [
  { pts: SOUQ_PATH, width: SOUQ.width, kind: 'souq' },
  { pts: [[-1, -88], [-1, -52], [1, -20], [0, 0], [1, 24], [0, 52], [2, 88]], width: 5.0, kind: 'lane' },
  { pts: [[-88, -58], [-46, -57], [-8, -60], [30, -58], [88, -55]], width: 4.4, kind: 'lane' },
  { pts: [[-88, 42], [-40, 40], [-4, 44], [34, 41], [88, 43]], width: 4.4, kind: 'lane' },
  { pts: [[48, -58], [46, -28], [48, -2], [46, 24], [48, 44]], width: 3.6, kind: 'lane' },
  { pts: [[-48, -57], [-50, -28], [-48, -2], [-50, 24], [-48, 40]], width: 3.6, kind: 'lane' },
  // narrow alleys that break up the big blocks (some of them dead ends)
  { pts: [[-70, -36], [-68, -6], [-70, 22]], width: 2.9, kind: 'alley' },
  { pts: [[-30, -52], [-28, -22], [-30, 4], [-28, 30]], width: 2.7, kind: 'alley' },
  { pts: [[20, -50], [18, -20], [20, 6], [18, 30]], width: 2.7, kind: 'alley' },
  { pts: [[60, -34], [58, -6], [60, 20]], width: 2.7, kind: 'alley' },
  { pts: [[-66, 22], [-40, 24], [-18, 22]], width: 2.6, kind: 'alley' },
  { pts: [[4, 26], [30, 28], [60, 26]], width: 2.6, kind: 'alley' },
  { pts: [[36, -34], [44, -32]], width: 2.5, kind: 'deadend' },
  { pts: [[-62, 12], [-54, 10]], width: 2.5, kind: 'deadend' },
  { pts: [[68, -22], [72, -16]], width: 2.5, kind: 'deadend' },
  { pts: [[-20, 62], [-8, 60]], width: 2.5, kind: 'deadend' },
  { pts: [[-88, 16], [-60, 18], [-40, 16]], width: 3.0, kind: 'alley' },
  { pts: [[30, 60], [56, 58]], width: 2.8, kind: 'alley' },
];

export const OPEN_SQUARE = { x0: 60, z0: -10, x1: 88, z1: 16 };

/* ---------------- planning grid ---------------- */

export function planCity(rng) {
  const N = Math.round(SIZE / PLAN_RES);
  const half = SIZE / 2;
  const grid = new Uint8Array(N * N);

  const idx = (x, z) => {
    const i = Math.floor((x + half) / PLAN_RES);
    const k = Math.floor((z + half) / PLAN_RES);
    if (i < 0 || k < 0 || i >= N || k >= N) return -1;
    return k * N + i;
  };
  const set = (x, z, v) => { const i = idx(x, z); if (i >= 0) grid[i] = v; };
  const get = (x, z) => { const i = idx(x, z); return i < 0 ? -1 : grid[i]; };

  // uneven, hand-worn street edges
  const wobble = (x, z) => 0.86 + 0.16 * (Math.sin(x * 0.7 + z * 0.31) * 0.5 + 0.5)
    + 0.08 * (Math.sin(x * 2.3 - z * 1.7) * 0.5 + 0.5);

  function carveSegment(ax, az, bx, bz, r) {
    const minX = Math.min(ax, bx) - r - 1, maxX = Math.max(ax, bx) + r + 1;
    const minZ = Math.min(az, bz) - r - 1, maxZ = Math.max(az, bz) + r + 1;
    for (let z = minZ; z <= maxZ; z += PLAN_RES) {
      for (let x = minX; x <= maxX; x += PLAN_RES) {
        const vx = bx - ax, vz = bz - az;
        const len2 = vx * vx + vz * vz || 1e-6;
        let t = ((x - ax) * vx + (z - az) * vz) / len2;
        t = Math.max(0, Math.min(1, t));
        const px = ax + vx * t, pz = az + vz * t;
        const dist = Math.hypot(x - px, z - pz);
        if (dist <= r * wobble(x, z)) set(x, z, STREET);
      }
    }
  }

  function carvePolyline(pts, width) {
    for (let i = 0; i < pts.length - 1; i++) {
      carveSegment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], width / 2);
    }
  }

  function markRect(r, v) {
    for (let z = r.z0; z <= r.z1; z += PLAN_RES) {
      for (let x = r.x0; x <= r.x1; x += PLAN_RES) set(x, z, v);
    }
  }

  for (const s of STREETS) carvePolyline(s.pts, s.width);
  markRect(PLAZA, PLAZA_CELL);
  markRect(OPEN_SQUARE, PLAZA_CELL);
  markRect(MOSQUE, BUILT);

  /* ---------- recursive subdivision into plots ---------- */
  const leaves = [];
  const limits = { x0: -half, z0: -half, x1: half, z1: half };

  function subdivide(x0, z0, x1, z1, depth) {
    const w = x1 - x0, d = z1 - z0;
    const big = w < 20 && d < 20 && rng.chance(0.10);
    if (depth > 9 || (w < 10.5 && d < 10.5) || big) { leaves.push({ x0, z0, x1, z1 }); return; }

    const alongX = w >= d;
    const len = alongX ? w : d;
    const frac = 0.36 + rng.next() * 0.28;
    const cut = (alongX ? x0 : z0) + len * frac;
    // some cuts are alleys (a real gap), most are party walls (buildings touch)
    let gap = 0.12 + rng.next() * 0.3;
    if (rng.chance(0.42) && len > 18) gap = 2.5 + rng.next() * 1.1;

    if (gap > 2.2) {
      const hw = gap / 2;
      if (alongX) carveSegment(cut - hw, z0 - 1, cut - hw, z1 + 1, 0.15), carveSegment(cut + hw, z0 - 1, cut + hw, z1 + 1, 0.15);
      else carveSegment(x0 - 1, cut - hw, x1 + 1, cut - hw, 0.15), carveSegment(x0 - 1, cut + hw, x1 + 1, cut + hw, 0.15);
      // carve the strip between the two edges too
      const r = { x0: alongX ? cut - hw : x0, x1: alongX ? cut + hw : x1, z0: alongX ? z0 : cut - hw, z1: alongX ? z1 : cut + hw };
      markRect(r, STREET);
    }

    const hw = gap / 2;
    if (alongX) {
      subdivide(x0, z0, cut - hw, z1, depth + 1);
      subdivide(cut + hw, z0, x1, z1, depth + 1);
    } else {
      subdivide(x0, z0, x1, cut - hw, depth + 1);
      subdivide(x0, cut + hw, x1, z1, depth + 1);
    }
  }
  subdivide(limits.x0, limits.z0, limits.x1, limits.z1, 0);

  /* ---------- largest free rectangle inside each leaf ---------- */
  function largestFreeRect(x0, z0, x1, z1) {
    const i0 = Math.max(0, Math.floor((x0 + half) / PLAN_RES));
    const i1 = Math.min(N - 1, Math.ceil((x1 + half) / PLAN_RES));
    const k0 = Math.max(0, Math.floor((z0 + half) / PLAN_RES));
    const k1 = Math.min(N - 1, Math.ceil((z1 + half) / PLAN_RES));
    const W = i1 - i0 + 1, H = k1 - k0 + 1;
    if (W < 2 || H < 2) return null;
    const hist = new Int32Array(W);
    let best = null;
    for (let k = 0; k < H; k++) {
      for (let i = 0; i < W; i++) {
        const v = grid[(k0 + k) * N + (i0 + i)];
        hist[i] = v === FREE ? hist[i] + 1 : 0;
      }
      // maximal rectangle in the histogram
      const stack = [];
      for (let i = 0; i <= W; i++) {
        const h = i === W ? 0 : hist[i];
        while (stack.length && hist[stack[stack.length - 1]] >= h) {
          const top = stack.pop();
          const height = hist[top];
          const left = stack.length ? stack[stack.length - 1] + 1 : 0;
          const width = i - left;
          if (!best || height * width > best.h * best.w) best = { h: height, w: width, i: left, k: k - height + 1 };
        }
        stack.push(i);
      }
    }
    if (!best || best.w < 3 || best.h < 3) return null;
    return {
      x0: (i0 + best.i) * PLAN_RES - half + 0.1,
      z0: (k0 + best.k) * PLAN_RES - half + 0.1,
      x1: (i0 + best.i + best.w) * PLAN_RES - half - 0.1,
      z1: (k0 + best.k + best.h) * PLAN_RES - half - 0.1,
    };
  }

  /* ---------- distance to the souq, for shop fronts ---------- */
  function distanceToSouq(x, z) {
    let best = 1e9;
    for (let i = 0; i < SOUQ_PATH.length - 1; i++) {
      const [ax, az] = SOUQ_PATH[i], [bx, bz] = SOUQ_PATH[i + 1];
      const vx = bx - ax, vz = bz - az;
      const len2 = vx * vx + vz * vz || 1e-6;
      let t = ((x - ax) * vx + (z - az) * vz) / len2;
      t = Math.max(0, Math.min(1, t));
      best = Math.min(best, Math.hypot(x - (ax + vx * t), z - (az + vz * t)));
    }
    return best;
  }

  const inside = (r, x, z, pad = 0) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;

  const buildings = [];
  for (const leaf of leaves) {
    const rect = largestFreeRect(leaf.x0, leaf.z0, leaf.x1, leaf.z1);
    if (!rect) continue;
    const w = rect.x1 - rect.x0, d = rect.z1 - rect.z0;
    if (w * d < 26 || w < 4.6 || d < 4.6) continue;
    const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
    if (inside(MOSQUE, cx, cz, 1.2)) continue;
    if (inside(PLAZA, cx, cz, 0.8)) continue;
    if (Math.hypot(cx - GATE.x, cz - GATE.z) < 11) continue;

    // mark as built so nothing overlaps it
    for (let z = rect.z0; z <= rect.z1; z += PLAN_RES) {
      for (let x = rect.x0; x <= rect.x1; x += PLAN_RES) {
        const i = idx(x, z); if (i >= 0) grid[i] = BUILT;
      }
    }

    const area = w * d;
    const nearSouq = distanceToSouq(cx, cz) < 12;
    const tint = Math.abs(Math.floor((cx + 88) / 26) + Math.floor((cz + 88) / 26) * 2) % 5;

    const pushBuilding = (r2, type, floors, opts = {}) => {
      const w2 = r2.x1 - r2.x0, d2 = r2.z1 - r2.z0;
      buildings.push({
        rect: r2, w: w2, d: d2,
        cx: (r2.x0 + r2.x1) / 2, cz: (r2.z0 + r2.z1) / 2,
        type, floors, tint, nearSouq,
        mafraj: type === 'tower' && floors >= 5 && rng.chance(0.55),
        quoins: rng.chance(0.55),
        band: rng.chance(0.7),
        shop: type === 'tower' && nearSouq && rng.chance(0.5),
        seed: Math.floor(rng.next() * 1e6),
        ...opts,
      });
    };

    if (area > 112 && rng.chance(0.5)) {
      // a big plot: a low house behind a walled yard
      pushBuilding(rect, 'courtyard', 2 + (rng.chance(0.4) ? 1 : 0));
    } else if (area > 88 && rng.chance(0.22)) {
      pushBuilding(rect, 'garden', 0);
    } else {
      // the plot carries a row of towers
      const tall = 4 + Math.floor(rng.next() * 2.4) + (nearSouq && rng.chance(0.55) ? 1 : 0);
      const alongX = w >= d;
      const len = alongX ? w : d;
      const cross = alongX ? d : w;
      const count = Math.max(1, Math.min(3, Math.round(len / 10)));
      const step = len / count;
      for (let i = 0; i < count; i++) {
        const a = (alongX ? rect.x0 : rect.z0) + step * i + (i > 0 ? 0.09 : 0);
        const b2 = (alongX ? rect.x0 : rect.z0) + step * (i + 1) - (i < count - 1 ? 0.09 : 0);
        const r2 = alongX
          ? { x0: a, x1: b2, z0: rect.z0, z1: rect.z1 }
          : { x0: rect.x0, x1: rect.x1, z0: a, z1: b2 };
        if ((r2.x1 - r2.x0) * (r2.z1 - r2.z0) < 24) continue;
        const floors = Math.max(3, Math.min(7, tall + (rng.chance(0.3) ? (rng.chance(0.5) ? 1 : -1) : 0)));
        pushBuilding(r2, 'tower', floors);
      }
    }
  }

  /* ---------- collision: a finer raster of everything solid ---------- */
  const CN = Math.round(SIZE / COLL_RES);
  const solid = new Uint8Array(CN * CN);
  const solidIdx = (x, z) => {
    const i = Math.floor((x + half) / COLL_RES), k = Math.floor((z + half) / COLL_RES);
    if (i < 0 || k < 0 || i >= CN || k >= CN) return -1;
    return k * CN + i;
  };
  const blockRect = (r) => {
    for (let z = r.z0; z <= r.z1; z += COLL_RES) {
      for (let x = r.x0; x <= r.x1; x += COLL_RES) {
        const i = solidIdx(x, z); if (i >= 0) solid[i] = 1;
      }
    }
  };

  for (const b of buildings) blockRect({ x0: b.rect.x0 - 0.12, x1: b.rect.x1 + 0.12, z0: b.rect.z0 - 0.12, z1: b.rect.z1 + 0.12 });
  blockRect(MOSQUE);
  // mosque courtyard walls / gate towers
  blockRect({ x0: GATE.x - 3, x1: GATE.x + 3, z0: GATE.z - 12.5, z1: GATE.z - GATE.width / 2 - 0.1 });
  blockRect({ x0: GATE.x - 3, x1: GATE.x + 3, z0: GATE.z + GATE.width / 2 + 0.1, z1: GATE.z + 12.5 });

  return {
    size: SIZE, half, streets: STREETS, souqPath: SOUQ_PATH, buildings,
    plaza: PLAZA, mosque: MOSQUE, gate: GATE, openSquare: OPEN_SQUARE,
    collision: { grid: solid, res: COLL_RES, n: CN, half },
    distanceToSouq,
  };
}

export function blockedAt(plan, x, z) {
  const c = plan.collision;
  const i = Math.floor((x + c.half) / c.res), k = Math.floor((z + c.half) / c.res);
  if (i < 0 || k < 0 || i >= c.n || k >= c.n) return true;
  return c.grid[k * c.n + i] === 1;
}
