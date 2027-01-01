// Roof life and street life: water tanks, satellite dishes, washing lines,
// clay jars, spice sacks, awnings, shop signs, benches, trees, and the tangle
// of electric wire that runs from roof to roof over every alley.
import * as THREE from 'three';
import { blockedAt } from './city.js';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r1, r2, h, s = 12) => new THREE.CylinderGeometry(r1, r2, h, s);

export function attachProps(ctx) {
  const { B, rng, T } = ctx;

  /* ---------------- one tree ---------------- */
  ctx.tree = (c, x, z, height = 4) => {
    const trunkH = height * 0.45;
    B.add(cyl(0.12, 0.2, trunkH, 7), 'bark', { pos: [x, trunkH / 2, z] });
    const blobs = 3 + Math.floor(rng.next() * 3);
    for (let i = 0; i < blobs; i++) {
      const r = height * (0.22 + rng.next() * 0.16);
      const bx = x + (rng.next() - 0.5) * height * 0.5;
      const bz = z + (rng.next() - 0.5) * height * 0.5;
      const by = trunkH + height * 0.28 + (rng.next() - 0.5) * height * 0.3;
      B.add(new THREE.IcosahedronGeometry(r, 0), rng.chance(0.4) ? 'foliagePale' : 'foliage',
        { pos: [bx, by, bz], rotY: rng.next() * 3, keepUV: true });
    }
  };

  /* ---------------- well ---------------- */
  ctx.well = (c, x, z) => {
    B.add(cyl(1.0, 1.1, 1.0, 16), 'stone', { pos: [x, 0.5, z], tile: 1.2 });
    B.add(cyl(0.82, 0.82, 0.9, 16), 'water', { pos: [x, 0.62, z] });
    for (const sx of [-1, 1]) B.add(box(0.16, 2.4, 0.16), 'woodDark', { pos: [x + sx * 0.95, 1.3, z] });
    B.add(box(2.1, 0.14, 0.14), 'woodDark', { pos: [x, 2.4, z] });
    B.add(box(0.16, 0.5, 0.16), 'woodDark', { pos: [x + 0.25, 2.0, z] });
    B.add(cyl(0.16, 0.13, 0.28, 10), 'terracotta', { pos: [x + 0.05, 1.7, z] });
  };

  /* ---------------- zircon (water jar) ---------------- */
  const jar = (x, y, z, s = 1) => {
    const profile = [[0.03, 0], [0.16, 0.02], [0.27, 0.14], [0.31, 0.36], [0.26, 0.56], [0.15, 0.66], [0.13, 0.7]]
      .map((p) => new THREE.Vector2(p[0] * s, p[1] * s));
    B.add(new THREE.LatheGeometry(profile, 12), 'terracotta', { pos: [x, y, z], keepUV: true });
  };

  /* ---------------- crates, sacks, jars ---------------- */
  const crate = (x, y, z, ry = 0) =>
    B.add(box(0.62, 0.3, 0.42), rng.chance(0.5) ? 'woodPale' : 'wood', { pos: [x, y + 0.15, z], rotY: ry, tile: 0.8 });
  const sack = (x, y, z) => {
    B.add(cyl(0.26, 0.3, 0.5, 10), 'sack', { pos: [x, y + 0.25, z] });
    B.add(cyl(0.24, 0.24, 0.12, 10), rng.pick(['spiceA', 'spiceB', 'spiceC', 'spiceD']), { pos: [x, y + 0.55, z] });
  };

  /* ---------------- roof props ---------------- */
  ctx.roofProps = (c, b, cx, cz, roofY, w, d, street) => {
    const margin = 1.05;
    const inside = () => [cx + (rng.next() - 0.5) * Math.max(0.4, w - margin * 2),
      cz + (rng.next() - 0.5) * Math.max(0.4, d - margin * 2)];
    const y = roofY + 0.16;

    // the stair hut that gives access to the roof
    if (rng.chance(0.6)) {
      const hw = 1.25, hd = 1.1, hh = 1.95;
      const hx = cx + (rng.next() < 0.5 ? -1 : 1) * Math.max(0, w / 2 - hw * 0.9);
      const hz = cz + (rng.next() < 0.5 ? -1 : 1) * Math.max(0, d / 2 - hd * 0.9);
      B.add(box(hw, hh, hd), 'mud' + (b.tint % 5), { pos: [hx, y + hh / 2, hz], tile: 2.4 });
      B.add(box(hw + 0.12, 0.14, hd + 0.12), 'white', { pos: [hx, y + hh, hz], tile: 2.0 });
      ctx.I.door.add([hx, y + 1.0, hz + hd / 2 + 0.03], 0, [0.95, 1.5, 1]);
    }

    // plastic water tank on a steel stand
    if (rng.chance(0.75)) {
      const [tx, tz] = inside();
      B.add(cyl(0.55, 0.55, 0.95, 12), rng.chance(0.5) ? 'plastWhite' : 'plastBlue', { pos: [tx, y + 1.15, tz] });
      B.add(cyl(0.57, 0.57, 0.08, 12), 'plastBlack', { pos: [tx, y + 1.63, tz] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        B.add(box(0.06, 0.7, 0.06), 'steel', { pos: [tx + sx * 0.34, y + 0.35, tz + sz * 0.34] });
      }
    }

    // satellite dish, aimed at the same satellite as every other roof
    if (rng.chance(0.55)) {
      const [dx, dz] = inside();
      B.add(cyl(0.05, 0.05, 1.4, 6), 'steel', { pos: [dx, y + 0.7, dz] });
      const dish = new THREE.SphereGeometry(0.58, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42);
      B.add(dish, 'plastWhite', { pos: [dx, y + 1.5, dz], rx: -0.9, rz: 0.3, keepUV: true });
      B.add(box(0.05, 0.05, 0.5), 'steel', { pos: [dx, y + 1.55, dz + 0.3], rx: -0.6 });
    }

    // washing line with three or four things drying
    if (rng.chance(0.5) && (w > 4.4 || d > 4.4)) {
      const along = w > d;
      const len = Math.min(3.4, (along ? w : d) - margin * 2);
      if (len > 1.6) {
        const y0 = y + 1.25;
        const px = along ? cx - len / 2 : cx, pz = along ? cz : cz - len / 2;
        const qx = along ? cx + len / 2 : cx, qz = along ? cz : cz + len / 2;
        B.add(box(0.05, 1.3, 0.05), 'woodDark', { pos: [px, y + 0.65, pz] });
        B.add(box(0.05, 1.3, 0.05), 'woodDark', { pos: [qx, y + 0.65, qz] });
        B.add(box(along ? len : 0.03, 0.03, along ? 0.03 : len), 'woodDark', { pos: [cx, y0, cz] });
        const n = 3 + Math.floor(rng.next() * 2);
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n;
          const ox = along ? cx - len / 2 + len * t : cx;
          const oz = along ? cz : cz - len / 2 + len * t;
          const cw = 0.5 + rng.next() * 0.35, ch = 0.6 + rng.next() * 0.5;
          ctx.I.cloth.add([ox, y0 - ch / 2, oz], along ? 0 : Math.PI / 2, [cw, ch, 1]);
        }
      }
    }

    if (rng.chance(0.35)) {
      const [px, pz] = inside();
      B.add(cyl(0.2, 0.16, 0.32, 10), 'terracotta', { pos: [px, y + 0.16, pz] });
      B.add(new THREE.IcosahedronGeometry(0.26, 0), 'foliagePale', { pos: [px, y + 0.5, pz], keepUV: true });
    }
    if (rng.chance(0.3)) {
      const [px, pz] = inside();
      crate(px, y, pz, rng.next() * 3);
      if (rng.chance(0.5)) crate(px + 0.1, y + 0.3, pz - 0.05, rng.next() * 3);
    }
  };

  /* ---------------- courtyard / garden props ---------------- */
  ctx.yardProps = (c, b, cx, cz, w, d, wallH) => {
    const n = 1 + Math.floor(rng.next() * 3);
    for (let i = 0; i < n; i++) {
      const x = cx + (rng.next() - 0.5) * (w - 2.4);
      const z = cz + (rng.next() - 0.5) * (d - 2.4);
      jar(x, 0.02, z, 0.9 + rng.next() * 0.3);
    }
    if (rng.chance(0.6)) {
      const x = cx + (rng.next() - 0.5) * (w - 3);
      const z = cz + (rng.next() - 0.5) * (d - 3);
      sack(x, 0, z);
      if (rng.chance(0.5)) sack(x + 0.7, 0, z + 0.2);
    }
    if (rng.chance(0.7)) ctx.tree(c, cx + (rng.next() - 0.5) * (w - 3), cz + (rng.next() - 0.5) * (d - 3), 3 + rng.next() * 2.5);
    // mastaba: the stone bench that sits against every wall
    if (rng.chance(0.5)) {
      const along = w > d;
      const len = Math.min(2.6, (along ? w : d) - 3);
      if (len > 1) {
        B.add(box(along ? len : 0.55, 0.42, along ? 0.55 : len), 'stone',
          { pos: [cx, 0.21, cz + (along ? d / 2 - 0.5 : 0) * (rng.chance(0.5) ? 1 : -1)], tile: 1.2 });
      }
    }
  };

  /* ---------------- the shop front ---------------- */
  ctx.shopFront = (c, f, p, b) => {
    const mat = ctx.signMats[Math.floor(rng.next() * ctx.signMats.length)] || ctx.signMats[0];
    // awning: a slab of cloth pulled out over the street
    const aw = Math.min(3.2, Math.max(1.6, f.len - 1.2));
    const tAw = (rng.next() - 0.5) * Math.max(0, f.len - aw);
    const ap = f.at(tAw, 2.85, 0.85);
    // the roller shutter of the shop, centred under the awning
    ctx.I.shutter.add(f.at(tAw, 1.35, 0.07), f.yaw, [aw * 0.92, 2.5, 1]);
    B.add(box(aw, 0.06, 1.6), 'awning', { pos: [ap[0], ap[1], ap[2]], rotY: f.yaw, rx: 0.16, tile: 1.6 });
    B.add(box(aw + 0.1, 0.12, 0.1), 'woodDark', { pos: [ap[0], ap[1] + 0.24, ap[2]], rotY: f.yaw });
    // painted sign above the awning
    const tSign = tAw;
    const signW = Math.min(aw * 0.95, 2.6);
    ctx.I.signs.push({ pos: f.at(tSign, 3.55, 0.18), yaw: f.yaw, scale: [signW, signW * 0.25], mat });
    // goods in front: sacks of spice and stacked crates
    const tGoods = tAw + (rng.next() - 0.5) * 1.2;
    const gp = f.at(tGoods, 0, 0.9);
    for (let i = 0; i < 2 + Math.floor(rng.next() * 2); i++) {
      const ox = (rng.next() - 0.5) * 1.4, oz = (rng.next() - 0.5) * 1.2;
      if (rng.chance(0.5)) sack(gp[0] + ox, 0, gp[2] + oz);
      else crate(gp[0] + ox, 0, gp[2] + oz, rng.next() * 3);
    }
    // a bench by the door
    const tBench = tAw - Math.sign(tAw || 1) * (aw * 0.5 + 1.1);
    const bp = f.at(tBench, 0, 0.55);
    B.add(box(1.6, 0.4, 0.45), 'stone', { pos: [bp[0], 0.2, bp[2]], rotY: f.yaw, tile: 1.2 });
  };

  /* ---------------- street furniture ---------------- */
  ctx.streetProps = (plan) => {
    // benches, jars, crates and pots along the souq
    for (const s of plan.streets) {
      for (let i = 0; i < s.pts.length - 1; i++) {
        const [ax, az] = s.pts[i], [bx, bz] = s.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        const ang = Math.atan2(-(bz - az), bx - ax);
        const steps = Math.max(1, Math.floor(len / 7));
        for (let k = 0; k < steps; k++) {
          const t = (k + 0.5) / steps;
          const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          const off = (s.width / 2 - 0.75) * (rng.chance(0.5) ? 1 : -1);
          const nx = -(bz - az) / Math.max(1e-6, len), nz = (bx - ax) / Math.max(1e-6, len);
          const px = x + nx * off, pz = z + nz * off;
          if (blockedAt(plan, px, pz)) continue;
          const r = rng.next();
          if (r < 0.25) B.add(box(1.5, 0.42, 0.5), 'stone', { pos: [px, 0.21, pz], rotY: ang, tile: 1.2 });
          else if (r < 0.45) jar(px, 0.02, pz, 0.9 + rng.next() * 0.4);
          else if (r < 0.55) { crate(px, 0, pz, ang); if (rng.chance(0.5)) crate(px, 0.3, pz, ang); }
          else if (r < 0.68) {
            B.add(cyl(0.22, 0.17, 0.34, 9), 'terracotta', { pos: [px, 0.17, pz] });
            B.add(new THREE.IcosahedronGeometry(0.3, 0), 'foliagePale', { pos: [px, 0.55, pz], keepUV: true });
          } else if (r < 0.76 && s.kind === 'souq') {
            // a stall: cloth on four poles
            const sw = 2.2, sd = 1.8;
            for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
              B.add(box(0.06, 2.0, 0.06), 'woodDark', { pos: [px + sx * sw / 2, 1.0, pz + sz * sd / 2] });
            }
            B.add(box(sw + 0.2, 0.06, sd + 0.2), 'awning', { pos: [px, 2.05, pz], rotY: ang });
            crate(px - 0.3, 0, pz, ang); sack(px + 0.45, 0, pz + 0.2);
          } else if (r < 0.82) {
            // a low sand heap against the wall
            const heap = new THREE.SphereGeometry(0.7, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
            heap.scale(1, 0.45, 1);
            B.add(heap, 'earth', { pos: [px, 0, pz], keepUV: true });
          }
        }
      }
    }

    // trees and benches in the plaza and around the mosque courtyard
    const pl = plan.plaza;
    for (let i = 0; i < 7; i++) {
      const x = pl.x0 + 2 + rng.next() * (pl.x1 - pl.x0 - 4);
      const z = pl.z0 + 2 + rng.next() * (pl.z1 - pl.z0 - 4);
      if (blockedAt(plan, x, z)) continue;
      if (i < 5) ctx.tree(ctx, x, z, 4 + rng.next() * 3);
      else B.add(box(2.0, 0.42, 0.55), 'stone', { pos: [x, 0.21, z], rotY: rng.next() * 3, tile: 1.2 });
    }

    // a few street lamps on the main lanes
    for (const s of plan.streets) {
      if (s.kind === 'alley' || s.kind === 'deadend') continue;
      const i = Math.floor(s.pts.length / 2);
      const [x, z] = s.pts[i];
      if (!blockedAt(plan, x + 2.2, z)) {
        B.add(cyl(0.07, 0.09, 5.2, 8), 'metalDark', { pos: [x + 2.2, 2.6, z] });
        B.add(box(0.5, 0.12, 0.2), 'metalDark', { pos: [x + 2.0, 5.2, z] });
        B.add(box(0.34, 0.1, 0.34), 'lampGlass', { pos: [x + 1.85, 5.12, z] });
      }
    }

    // wires from roof to roof over the alleys
    const roofs = [];
    for (const b of plan.buildings) {
      if (b.type !== 'tower') continue;
      const h = 0.22 + 3.95 + (b.floors - 1) * 3.25 + (b.mafraj ? 3.0 : 0) + 0.9;
      roofs.push([b.cx, h, b.cz]);
    }
    for (let i = 0; i < roofs.length; i++) {
      for (let k = 0; k < 2; k++) {
        const j = i + 1 + Math.floor(rng.next() * 4);
        if (j >= roofs.length) break;
        const a = roofs[i], c2 = roofs[j];
        const dist = Math.hypot(a[0] - c2[0], a[2] - c2[2]);
        if (dist > 16 || dist < 3) continue;
        ctx.wires.push([a, c2]);
      }
    }
  };

  return ctx;
}
