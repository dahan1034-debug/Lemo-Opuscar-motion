// The architecture: Sana'a tower houses, courtyard houses, walls and gardens,
// the great mosque with its minaret, and the Yemen gate.
import * as THREE from 'three';
import { archWallGeometry } from './geometry.js';
import { blockedAt } from './city.js';

const FH = 3.25;      // upper floor height
const GH = 3.95;      // ground floor height
const PLINTH = 0.22;
const TILE = { mud: 2.4, brick: 1.15, white: 2.0, frieze: [1.2, 0.3], stone: 1.6, earth: 2.6 };

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

function addBox(B, key, w, h, d, x, y, z, opts = {}) {
  B.add(box(w, h, d), key, { pos: [x, y, z], rotY: opts.rotY || 0, tile: opts.tile || TILE.mud, ...opts });
}

/* four facades of a rectangular volume, with a helper that returns world points */
export function facades(w, d, cx, cz) {
  return [
    { name: '+z', yaw: 0, len: w, at: (t, y, out = 0) => [cx + t, y, cz + d / 2 + out] },
    { name: '-z', yaw: Math.PI, len: w, at: (t, y, out = 0) => [cx - t, y, cz - d / 2 - out] },
    { name: '+x', yaw: Math.PI / 2, len: d, at: (t, y, out = 0) => [cx + w / 2 + out, y, cz - t] },
    { name: '-x', yaw: -Math.PI / 2, len: d, at: (t, y, out = 0) => [cx - w / 2 - out, y, cz + t] },
  ];
}

/* which side looks onto open space (a street, the plaza or a yard)? */
export function streetFacade(plan, b, jitter = 0) {
  const fs = facades(b.w, b.d, b.cx, b.cz);
  let best = fs[0], bestScore = -1e9;
  for (const f of fs) {
    const p = f.at(jitter, 1.5, 1.3);
    const open = blockedAt(plan, p[0], p[2]) ? -1 : 1;
    // prefer the side closest to the souq: more life there
    const score = (open > 0 ? 1000 : 0) - plan.distanceToSouq(p[0], p[2]);
    if (score > bestScore) { bestScore = score; best = f; }
  }
  return best;
}

/* a row of qamariya windows on one floor of one facade */
function windowRow(ctx, f, y, opts = {}) {
  const { w = 1.5, h = 2.15, max = 3, minGap = 2.6 } = opts;
  const count = Math.max(1, Math.min(max, Math.round(f.len / minGap)));
  const step = f.len / count;
  for (let i = 0; i < count; i++) {
    const t = -f.len / 2 + step * (i + 0.5);
    ctx.I.qam.add(f.at(t, y, 0.05), f.yaw, [w, h, 1]);
  }
}

/* ------------------------------------------------------------------ */
/* tower house                                                         */
/* ------------------------------------------------------------------ */

export function buildTower(ctx, b) {
  const { B } = ctx;
  const { w, d, cx, cz } = b;
  const floors = Math.max(3, Math.min(7, b.floors));
  const mud = 'mud' + (b.tint % 5);
  const totalH = PLINTH + GH + (floors - 1) * FH;
  const street = streetFacade(ctx.plan, b);

  // stone plinth, wider than the walls above it
  addBox(B, 'stone', w + 0.26, PLINTH * 2, d + 0.26, cx, PLINTH * 0.5, cz, { tile: TILE.stone });

  for (let f = 0; f < floors; f++) {
    const base = PLINTH + (f === 0 ? 0 : GH + (f - 1) * FH);
    const h = f === 0 ? GH : FH;
    // a very slight batter: each floor sits a few centimetres inside the one below
    const fw = w - f * 0.02;
    const fd = d - f * 0.02;
    const key = f === 0 ? (b.whiteGround !== false ? 'white' : mud) : mud;
    addBox(B, key, fw, h, fd, cx, base + h / 2, cz,
      { tile: f === 0 ? TILE.white : TILE.mud });

    // gypsum band on the floor line (and a brick belt where the family could afford one)
    addBox(B, 'white', fw + 0.16, 0.19, fd + 0.16, cx, base + h, cz, { tile: TILE.white });
    if (b.band && f > 0) {
      addBox(B, 'brick', fw + 0.11, 0.12, fd + 0.11, cx, base + h - 0.2, cz, { tile: TILE.brick });
    }

    const fs = facades(fw, fd, cx, cz);
    if (f === 0) {
      // ground floor: a heavy door on the street side, small grilled windows elsewhere
      const doorT = (ctx.rng.next() - 0.5) * Math.max(0, street.len - 2.6);
      ctx.I.door.add(street.at(doorT, 1.32, 0.075), street.yaw, [1.78, 2.62, 1]);
      // door frame: two jambs and a lintel of baked brick, proud of the wall
      for (const side of [-1, 1]) {
        const jp = street.at(doorT + side * 1.02, 1.42, 0.05);
        addBox(B, 'brick', 0.24, 2.9, 0.16, jp[0], jp[1], jp[2], { rotY: street.yaw, tile: TILE.brick });
      }
      const lp = street.at(doorT, 2.94, 0.05);
      addBox(B, 'brick', 2.28, 0.3, 0.17, lp[0], lp[1], lp[2], { rotY: street.yaw, tile: TILE.brick });
      const dp = street.at(doorT, 1.2, 0.05);
      for (const other of fs) {
        if (other.name === street.name) continue;
        const n = Math.max(1, Math.round(other.len / 4.5));
        for (let i = 0; i < n; i++) {
          const t = -other.len / 2 + (other.len / n) * (i + 0.5);
          ctx.I.grille.add(other.at(t, 2.35, 0.05), other.yaw, [0.95, 0.95, 1]);
        }
      }
      // stone threshold in front of the door
      addBox(B, 'stone', 2.1, 0.16, 0.7, dp[0], 0.08, dp[2], { rotY: street.yaw, tile: TILE.stone });
    } else {
      for (const f2 of fs) {
        if (f2.len < 3.2) continue;
        windowRow(ctx, f2, base + h * 0.56);
      }
    }
  }

  // corner quoins of baked brick, like the real towers
  if (b.quoins) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(B, 'brick', 0.3, totalH, 0.3,
          cx + sx * (w / 2 - 0.15), totalH / 2, cz + sz * (d / 2 - 0.15), { tile: TILE.brick });
      }
    }
  }

  // timber beam ends under the roof
  const beamY = totalH - 0.45;
  for (const f of facades(w, d, cx, cz)) {
    const n = Math.max(2, Math.round(f.len / 1.5));
    for (let i = 0; i < n; i++) {
      const t = -f.len / 2 + (f.len / n) * (i + 0.5);
      const p = f.at(t, beamY, 0.16);
      addBox(B, 'woodDark', 0.17, 0.17, 0.42, p[0], p[1], p[2], { rotY: f.yaw });
    }
  }

  let roofY = totalH;
  let topW = w, topD = d;

  // the mafraj: the glass room at the top, wider than the tower below it
  if (b.mafraj) {
    const mw = w + 0.55, md = d + 0.55, mh = 3.05;
    addBox(B, 'mud' + ((b.tint + 2) % 5), mw, mh, md, cx, roofY + mh / 2, cz, { tile: TILE.mud });
    addBox(B, 'white', mw + 0.2, 0.22, md + 0.2, cx, roofY + mh, cz, { tile: TILE.white });
    const mfs = facades(mw, md, cx, cz);
    for (const f of mfs) {
      if (f.len < 2.8) continue;
      const wide = Math.min(f.len - 0.9, 5.4);
      ctx.I.qamWide.add(f.at(0, roofY + 1.55, 0.06), f.yaw, [wide, wide * 0.36, 1]);
    }
    roofY += mh;
    topW = mw; topD = md;
  }

  // flat roof, parapet and its frieze
  addBox(B, 'earth', topW - 0.16, 0.16, topD - 0.16, cx, roofY + 0.08, cz, { tile: TILE.earth });
  const cw = 0.3, ph = 0.95;
  addBox(B, 'frieze', topW, ph, cw, cx, roofY + ph / 2, cz + topD / 2 - cw / 2, { tile: TILE.frieze });
  addBox(B, 'frieze', topW, ph, cw, cx, roofY + ph / 2, cz - topD / 2 + cw / 2, { tile: TILE.frieze });
  addBox(B, 'frieze', cw, ph, topD - cw * 2, cx + topW / 2 - cw / 2, roofY + ph / 2, cz, { tile: TILE.frieze, rotY: Math.PI / 2 });
  addBox(B, 'frieze', cw, ph, topD - cw * 2, cx - topW / 2 + cw / 2, roofY + ph / 2, cz, { tile: TILE.frieze, rotY: Math.PI / 2 });
  // white coping on the parapet
  addBox(B, 'white', topW + 0.14, 0.13, 0.42, cx, roofY + ph + 0.06, cz + topD / 2 - cw / 2, { tile: TILE.white });
  addBox(B, 'white', topW + 0.14, 0.13, 0.42, cx, roofY + ph + 0.06, cz - topD / 2 + cw / 2, { tile: TILE.white });
  addBox(B, 'white', 0.42, 0.13, topD, cx + topW / 2 - cw / 2, roofY + ph + 0.06, cz, { tile: TILE.white });
  addBox(B, 'white', 0.42, 0.13, topD, cx - topW / 2 + cw / 2, roofY + ph + 0.06, cz, { tile: TILE.white });

  // a stone waterspout pushing rain off the roof
  if (ctx.rng.chance(0.6)) {
    const f = ctx.rng.pick(facades(topW, topD, cx, cz));
    const p = f.at((ctx.rng.next() - 0.5) * f.len * 0.6, roofY + 0.15, 0.35);
    addBox(B, 'stone', 0.34, 0.24, 1.0, p[0], p[1], p[2], { rotY: f.yaw, tile: TILE.stone });
  }

  // the shop that opens onto the souq
  if (b.shop) ctx.shopFront(ctx, street, null, b);

  ctx.roofProps(ctx, b, cx, cz, roofY, topW, topD, street);
  return { roofY, topW, topD };
}

/* ------------------------------------------------------------------ */
/* courtyard house: a low house behind a walled yard                    */
/* ------------------------------------------------------------------ */

export function buildCourtyard(ctx, b) {
  const { B, rng } = ctx;
  const { w, d, cx, cz } = b;
  const street = streetFacade(ctx.plan, b);
  const wallH = 3.3, t = 0.4;

  // perimeter walls, with a gate gap on the street side
  const gateT = (rng.next() - 0.5) * Math.max(0, street.len - 3);
  for (const f of facades(w, d, cx, cz)) {
    if (f.name === street.name) {
      // two wall pieces either side of the gate
      const leftLen = f.len / 2 + gateT - 1.0;
      const rightLen = f.len / 2 - gateT - 1.0;
      for (const [len, tOff] of [[leftLen, -f.len / 2 + leftLen / 2], [rightLen, f.len / 2 - rightLen / 2]]) {
        if (len < 0.6) continue;
        const p = f.at(tOff, wallH / 2, 0);
        addBox(B, 'mud' + (b.tint % 5), len, wallH, t, p[0], p[1], p[2],
          { rotY: f.yaw, tile: TILE.mud });
        addBox(B, 'white', len, 0.16, t + 0.12, p[0], wallH, p[2], { rotY: f.yaw, tile: TILE.white });
      }
      // wooden gate
      const gp = f.at(gateT, 1.35, 0.02);
      ctx.I.door.add(gp, f.yaw, [1.85, 2.7, 1]);
    } else {
      const p = f.at(0, wallH / 2, 0);
      addBox(B, 'mud' + (b.tint % 5), f.len, wallH, t, p[0], p[1], p[2],
        { rotY: f.yaw, tile: TILE.mud });
      addBox(B, 'white', f.len, 0.16, t + 0.12, p[0], wallH, p[2], { rotY: f.yaw, tile: TILE.white });
    }
  }

  // the house itself: two floors pushed to the back of the plot
  const hw = w * 0.72, hd = d * 0.62;
  const push = street.at(0, 0, 1);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const hx = clamp(cx - (push[0] - cx) * 0.22, b.rect.x0 + hw / 2 + 0.5, b.rect.x1 - hw / 2 - 0.5);
  const hz = clamp(cz - (push[2] - cz) * 0.22, b.rect.z0 + hd / 2 + 0.5, b.rect.z1 - hd / 2 - 0.5);
  const floors = 2 + (rng.chance(0.4) ? 1 : 0);
  const totalH = PLINTH + GH + (floors - 1) * FH;
  addBox(B, 'stone', hw + 0.2, PLINTH * 2, hd + 0.2, hx, PLINTH * 0.5, hz, { tile: TILE.stone });
  addBox(B, 'white', hw, GH, hd, hx, PLINTH + GH / 2, hz, { tile: TILE.white });
  for (let f = 1; f < floors; f++) {
    const base = PLINTH + GH + (f - 1) * FH;
    addBox(B, 'mud' + (b.tint % 5), hw, FH, hd, hx, base + FH / 2, hz, { tile: TILE.mud });
    addBox(B, 'white', hw + 0.14, 0.18, hd + 0.14, hx, base + FH, hz, { tile: TILE.white });
    for (const f2 of facades(hw, hd, hx, hz)) {
      if (f2.len < 3) continue;
      windowRow(ctx, f2, base + FH * 0.58, { max: 2 });
    }
  }
  addBox(B, 'earth', hw - 0.1, 0.16, hd - 0.1, hx, totalH + 0.08, hz, { tile: TILE.earth });
  addBox(B, 'frieze', hw, 0.85, 0.28, hx, totalH + 0.42, hz + hd / 2 - 0.14, { tile: TILE.frieze });
  addBox(B, 'frieze', hw, 0.85, 0.28, hx, totalH + 0.42, hz - hd / 2 + 0.14, { tile: TILE.frieze });
  addBox(B, 'frieze', 0.28, 0.85, hd, hx + hw / 2 - 0.14, totalH + 0.42, hz, { tile: TILE.frieze, rotY: Math.PI / 2 });
  addBox(B, 'frieze', 0.28, 0.85, hd, hx - hw / 2 + 0.14, totalH + 0.42, hz, { tile: TILE.frieze, rotY: Math.PI / 2 });
  ctx.I.door.add(street.at(gateT ?? 0, 1.3, 0.06), street.yaw, [1.7, 2.5, 1]);

  ctx.yardProps(ctx, b, cx, cz, w, d, wallH);
  ctx.roofProps(ctx, b, hx, hz, totalH + 0.85, hw, hd, street);
  return { roofY: totalH + 0.85, topW: hw, topD: hd };
}

/* ------------------------------------------------------------------ */
/* walled garden / orchard                                             */
/* ------------------------------------------------------------------ */

export function buildGarden(ctx, b) {
  const { B, rng } = ctx;
  const { w, d, cx, cz } = b;
  const wallH = 3.1, t = 0.38;
  for (const f of facades(w, d, cx, cz)) {
    const p = f.at(0, wallH / 2, 0);
    addBox(B, 'mud' + (b.tint % 5), f.len, wallH, t, p[0], p[1], p[2],
      { rotY: f.yaw, tile: TILE.mud });
    addBox(B, 'white', f.len, 0.16, t + 0.1, p[0], wallH, p[2], { rotY: f.yaw, tile: TILE.white });
  }
  addBox(B, 'earth', w - 0.8, 0.1, d - 0.8, cx, 0.05, cz, { tile: TILE.earth });
  const trees = 2 + Math.floor(rng.next() * 3);
  for (let i = 0; i < trees; i++) {
    const tx = cx + (rng.next() - 0.5) * (w - 3);
    const tz = cz + (rng.next() - 0.5) * (d - 3);
    ctx.tree(ctx, tx, tz, 2.6 + rng.next() * 2.6);
  }
  // a small tool hut
  const hs = Math.min(3.2, w * 0.32);
  addBox(B, 'mud' + ((b.tint + 1) % 5), hs, 2.6, hs * 0.8, cx + w * 0.24, 1.3, cz - d * 0.24, { tile: TILE.mud });
  addBox(B, 'white', hs + 0.12, 0.14, hs * 0.8 + 0.12, cx + w * 0.24, 2.66, cz - d * 0.24, { tile: TILE.white });
  ctx.yardProps(ctx, b, cx, cz, w, d, wallH, true);
  return null;
}

/* ------------------------------------------------------------------ */
/* the great mosque                                                    */
/* ------------------------------------------------------------------ */

export function buildMosque(ctx) {
  const { B, rng } = ctx;
  const r = ctx.plan.mosque;
  const w = r.x1 - r.x0, d = r.z1 - r.z0;
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
  const H = 9.6;

  // prayer hall
  addBox(B, 'stone', w + 0.5, 0.7, d + 0.5, cx, 0.35, cz, { tile: TILE.stone });
  addBox(B, 'mud1', w, H, d, cx, 0.5 + H / 2, cz, { tile: TILE.mud });
  for (let y = 2.4; y < H; y += 2.4) {
    addBox(B, 'white', w + 0.18, 0.2, d + 0.18, cx, 0.5 + y, cz, { tile: TILE.white });
  }
  // rhythmic bays on the courtyard side: brick pilasters and small windows
  const bays = 7;
  const bayW = w / bays;
  for (let i = 0; i <= bays; i++) {
    const x = r.x0 + i * bayW;
    addBox(B, 'brick', 0.55, H, 0.6, x, 0.5 + H / 2, r.z1 + 0.12, { tile: TILE.brick });
    addBox(B, 'white', 0.75, 0.3, 0.8, x, 0.5 + H - 0.2, r.z1 + 0.12, { tile: TILE.white });
  }
  for (let i = 0; i < bays; i++) {
    const x = r.x0 + bayW * (i + 0.5);
    ctx.I.qam.add([x, 4.4, r.z1 + 0.12], 0, [1.35, 1.9, 1]);
    ctx.I.grille.add([x, 7.4, r.z1 + 0.12], 0, [0.9, 0.9, 1]);
  }
  // entrance portal: a pointed arch cut through the wall, with an open door
  const portal = archWallGeometry({ width: 7.2, height: 7.6, archW: 3.4, archH: 5.0, archY: 3.1, depth: 1.1 });
  B.add(portal, 'brick', { pos: [cx, 0.5, r.z1 + 0.2], tile: TILE.brick });
  ctx.I.door.add([cx, 1.85, r.z1 + 0.6], 0, [2.7, 4.0, 1]);

  // roof, parapet, crenellations
  const roofY = 0.5 + H;
  addBox(B, 'earth', w - 0.2, 0.2, d - 0.2, cx, roofY + 0.1, cz, { tile: TILE.earth });
  addBox(B, 'frieze', w, 1.0, 0.35, cx, roofY + 0.5, cz + d / 2 - 0.17, { tile: TILE.frieze });
  addBox(B, 'frieze', w, 1.0, 0.35, cx, roofY + 0.5, cz - d / 2 + 0.17, { tile: TILE.frieze });
  addBox(B, 'frieze', 0.35, 1.0, d, cx + w / 2 - 0.17, roofY + 0.5, cz, { tile: TILE.frieze, rotY: Math.PI / 2 });
  addBox(B, 'frieze', 0.35, 1.0, d, cx - w / 2 + 0.17, roofY + 0.5, cz, { tile: TILE.frieze, rotY: Math.PI / 2 });
  // brick merlons along the roof edge
  const merlon = (x, z, rot) => addBox(B, 'brick', 0.5, 0.65, 0.42, x, roofY + 1.32, z, { rotY: rot, tile: TILE.brick });
  for (let x = r.x0 + 0.6; x <= r.x1 - 0.6; x += 1.15) { merlon(x, r.z1 - 0.17, 0); merlon(x, r.z0 + 0.17, 0); }
  for (let z = r.z0 + 0.6; z <= r.z1 - 0.6; z += 1.15) { merlon(r.x1 - 0.17, z, Math.PI / 2); merlon(r.x0 + 0.17, z, Math.PI / 2); }

  // the white dome over the qibla side
  const domeX = cx, domeZ = r.z0 + d * 0.3, domeR = 5.2;
  addBox(B, 'white', domeR * 2.1, 1.6, domeR * 2.1, domeX, roofY + 0.8, domeZ, { tile: TILE.white });
  const drum = new THREE.CylinderGeometry(domeR * 0.98, domeR * 0.98, 1.5, 24);
  B.add(drum, 'white', { pos: [domeX, roofY + 2.35, domeZ], tile: TILE.white });
  const dome = new THREE.SphereGeometry(domeR, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  B.add(dome, 'dome', { pos: [domeX, roofY + 3.1, domeZ], tile: 3.4 });
  const finial = new THREE.CylinderGeometry(0.1, 0.16, 1.5, 8);
  B.add(finial, 'steel', { pos: [domeX, roofY + 3.1 + domeR + 0.7, domeZ] });
  const ball = new THREE.SphereGeometry(0.22, 10, 8);
  B.add(ball, 'steel', { pos: [domeX, roofY + 3.1 + domeR + 1.2, domeZ] });

  // courtyard: paving, arcade on the south and east, a well in the middle
  const yard = { x0: r.x0, x1: r.x1, z0: r.z1 + 0.5, z1: ctx.plan.plaza.z1 - 0.6 };
  addBox(B, 'stone', yard.x1 - yard.x0, 0.14, yard.z1 - yard.z0, (yard.x0 + yard.x1) / 2, 0.07, (yard.z0 + yard.z1) / 2, { tile: TILE.stone });
  const arcade = (x0, z0, x1, z1, along) => {
    const n = 5;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const px = along === 'x' ? x0 + (x1 - x0) * t : x0;
      const pz = along === 'x' ? z0 : z0 + (z1 - z0) * t;
      addBox(B, 'brick', 0.62, 4.0, 0.62, px, 2.0, pz, { tile: TILE.brick });
    }
    // spandrels between the piers
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      const px0 = along === 'x' ? x0 + (x1 - x0) * t0 : x0;
      const px1 = along === 'x' ? x0 + (x1 - x0) * t1 : x0;
      const pz0 = along === 'x' ? z0 : z0 + (z1 - z0) * t0;
      const pz1 = along === 'x' ? z0 : z0 + (z1 - z0) * t1;
      const mx = (px0 + px1) / 2, mz = (pz0 + pz1) / 2;
      addBox(B, 'white', along === 'x' ? Math.abs(px1 - px0) : 0.5, 1.1,
        along === 'x' ? 0.5 : Math.abs(pz1 - pz0), mx, 4.45, mz, { tile: TILE.white });
    }
    // roof slab over the arcade
    if (along === 'x') addBox(B, 'earth', Math.abs(x1 - x0) + 0.9, 0.28, 2.7, (x0 + x1) / 2, 4.95, z0, { tile: TILE.earth });
    else addBox(B, 'earth', 2.7, 0.28, Math.abs(z1 - z0) + 0.9, x0, 4.95, (z0 + z1) / 2, { tile: TILE.earth });
  };
  arcade(yard.x0 + 0.8, yard.z1 - 1.6, yard.x1 - 0.8, yard.z1 - 1.6, 'x');
  arcade(yard.x1 - 1.6, yard.z0 + 0.8, yard.x1 - 1.6, yard.z1 - 0.8, 'z');

  // well and a few jars in the courtyard
  const well = new THREE.CylinderGeometry(0.85, 0.95, 1.0, 14);
  B.add(well, 'stone', { pos: [(yard.x0 + yard.x1) / 2 - 4, 0.5, (yard.z0 + yard.z1) / 2 + 1], tile: 1.2 });
  ctx.well(ctx, (yard.x0 + yard.x1) / 2 - 4, (yard.z0 + yard.z1) / 2 + 1);

  // the minaret, at the corner where the courtyard meets the prayer hall
  buildMinaret(ctx, r.x0 - 2.0, r.z1 + 2.4, 22.5);

  return null;
}

export function buildMinaret(ctx, x, z, height = 22) {
  const { B } = ctx;
  // square brick base
  const baseH = height * 0.38;
  addBox(B, 'brick', 3.4, baseH, 3.4, x, baseH / 2, z, { tile: TILE.brick });
  for (let y = 2; y < baseH; y += 2.1) addBox(B, 'white', 3.55, 0.18, 3.55, x, y, z, { tile: TILE.white });
  // shaft: a tapered octagon
  const shaftH = height * 0.34;
  const shaft = new THREE.CylinderGeometry(1.35, 1.65, shaftH, 8);
  B.add(shaft, 'brick', { pos: [x, baseH + shaftH / 2, z], tile: TILE.brick });
  for (let y = 1.6; y < shaftH; y += 1.9) {
    const r = 1.68 - (y / shaftH) * 0.3;
    const ring = new THREE.CylinderGeometry(r, r, 0.16, 8);
    B.add(ring, 'white', { pos: [x, baseH + y, z], tile: TILE.white });
  }
  // balcony
  addBox(B, 'white', 3.6, 0.35, 3.6, x, baseH + shaftH, z, { tile: TILE.white });
  addBox(B, 'brick', 3.2, 0.5, 3.2, x, baseH + shaftH + 0.42, z, { tile: TILE.brick });
  // lantern kiosk with qamariya openings
  const kioskH = height * 0.16;
  const kioskY = baseH + shaftH + 0.7;
  addBox(B, 'brick', 2.5, kioskH, 2.5, x, kioskY + kioskH / 2, z, { tile: TILE.brick });
  for (const f of facades(2.5, 2.5, x, z)) {
    ctx.I.qam.add(f.at(0, kioskY + kioskH * 0.55, 0.05), f.yaw, [1.1, 1.55, 1]);
  }
  addBox(B, 'white', 2.9, 0.22, 2.9, x, kioskY + kioskH, z, { tile: TILE.white });
  // small dome and finial
  const dome = new THREE.SphereGeometry(1.25, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  B.add(dome, 'dome', { pos: [x, kioskY + kioskH + 0.2, z], tile: 1.6 });
  const spire = new THREE.CylinderGeometry(0.07, 0.12, 1.4, 6);
  B.add(spire, 'steel', { pos: [x, kioskY + kioskH + 1.5, z] });
  const repl = new THREE.SphereGeometry(0.2, 8, 6);
  for (let i = 0; i < 3; i++) B.add(repl, 'steel', { pos: [x, kioskY + kioskH + 1.0 - i * 0.35, z + 0.25] });
}

/* ------------------------------------------------------------------ */
/* Bab al-Yemen                                                        */
/* ------------------------------------------------------------------ */

export function buildGate(ctx) {
  const { B } = ctx;
  const g = ctx.plan.gate;
  const wallW = 13.0, wallH = 10.0, depth = 4.2;
  // the arched gate wall (extruded shape with a pointed-arch hole)
  const geo = archWallGeometry({ width: wallW, height: wallH, archW: g.width, archH: g.height, archY: 4.4, depth });
  B.add(geo, 'brick', { pos: [g.x, 0, g.z], rotY: Math.PI / 2, tile: TILE.brick });
  // gypsum bands and crenellations on the gate wall
  for (let y = 2.2; y < wallH; y += 2.2) {
    addBox(B, 'white', depth + 0.16, 0.2, wallW, g.x, y, g.z, { tile: TILE.white });
  }
  for (let i = -5; i <= 5; i++) {
    addBox(B, 'brick', depth, 0.66, 0.5, g.x, wallH + 0.33, g.z + i * 1.15, { tile: TILE.brick });
  }
  // two round bastions
  for (const sz of [-1, 1]) {
    const tz = g.z + sz * 7.6;
    const tower = new THREE.CylinderGeometry(3.5, 3.9, 12.5, 20);
    B.add(tower, 'brick', { pos: [g.x, 6.25, tz], tile: TILE.brick });
    for (let y = 2.0; y < 12; y += 2.0) {
      const ring = new THREE.CylinderGeometry(3.62 - (y / 12) * 0.35, 3.62 - (y / 12) * 0.35, 0.2, 20);
      B.add(ring, 'white', { pos: [g.x, y, tz], tile: TILE.white });
    }
    const cap = new THREE.CylinderGeometry(3.15, 3.15, 0.5, 20);
    B.add(cap, 'white', { pos: [g.x, 12.7, tz], tile: TILE.white });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      addBox(B, 'brick', 0.6, 0.7, 0.6, g.x + Math.cos(a) * 2.9, 13.3, tz + Math.sin(a) * 2.9, { tile: TILE.brick });
    }
    // arrow slit
    ctx.I.grille.add([g.x + 3.92, 6.4, tz], Math.PI / 2, [0.7, 1.3, 1]);
  }
  // folded wooden leaves against the jambs
  for (const sz of [-1, 1]) {
    addBox(B, 'woodDark', 0.22, 4.2, 1.9, g.x + 1.6, 2.1, g.z + sz * (g.width / 2 - 1.0), { tile: 1.2 });
  }
}

export { FH, GH, TILE };
