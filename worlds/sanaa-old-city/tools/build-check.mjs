// Headless build check: runs the whole city generation without a GPU.
const W = new URL('../js/', import.meta.url).href;

function makeCtx() {
  const gradient = { addColorStop() {} };
  const base = {
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
    measureText: () => ({ width: 10 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  };
  return new Proxy(base, {
    get(t, p) {
      if (p in t) return t[p];
      t[p] = function () {};
      return t[p];
    },
    set(t, p, v) { t[p] = v; return true; },
  });
}

globalThis.document = {
  createElement() {
    return { width: 0, height: 0, getContext: () => makeCtx(), style: {} };
  },
};
globalThis.window = globalThis;
globalThis.self = globalThis;

const THREE = await import('three');
const { makeRng } = await import(W + 'rng.js');
const { buildTextures, buildSigns } = await import(W + 'textures.js');
const { buildMaterials } = await import(W + 'materials.js');
const { Builder, InstanceBatch, plane } = await import(W + 'geometry.js');
const { planCity, blockedAt } = await import(W + 'city.js');
const { buildTower, buildCourtyard, buildGarden, buildMosque, buildGate } = await import(W + 'buildings.js');
const { attachProps } = await import(W + 'props.js');

const t0 = Date.now();
const T = buildTextures(null);
T.signs = buildSigns(null);
const M = buildMaterials(T);
const signMats = T.signs.map(() => new THREE.MeshStandardMaterial());
console.log('textures+materials', Date.now() - t0, 'ms');

const rng = makeRng(1419);
const plan = planCity(rng);
console.log('plan', Date.now() - t0, 'ms · buildings', plan.buildings.length);

const group = new THREE.Group();
const B = new Builder();
const I = {
  qam: new InstanceBatch(plane(1, 1), M.qamariya, group),
  qamWide: new InstanceBatch(plane(1, 1), M.qamariyaWide, group),
  grille: new InstanceBatch(plane(1, 1), M.grille, group),
  door: new InstanceBatch(plane(1, 1), M.doorPlane, group),
  shutter: new InstanceBatch(plane(1, 1), M.shutter, group),
  cloth: new InstanceBatch(plane(1, 1), M.cloth, group),
  signs: [],
};
const ctx = { B, I, M, T, plan, rng, wires: [], signMats, scene: group };
attachProps(ctx);

for (const s of plan.streets) {
  for (let i = 0; i < s.pts.length - 1; i++) {
    const [ax, az] = s.pts[i], [bx, bz] = s.pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const yaw = Math.atan2(-(bz - az), bx - ax);
    B.add(new THREE.BoxGeometry(len + s.width * 0.9, 0.14, s.width + 0.5), 'stone', {
      pos: [(ax + bx) / 2, 0.06, (az + bz) / 2], rotY: yaw, tile: 3.0,
    });
  }
}

let types = { tower: 0, courtyard: 0, garden: 0 };
for (const b of plan.buildings) {
  try {
    if (b.type === 'tower') { buildTower(ctx, b); types.tower++; }
    else if (b.type === 'courtyard') { buildCourtyard(ctx, b); types.courtyard++; }
    else { buildGarden(ctx, b); types.garden++; }
  } catch (e) {
    console.error('FAILED building', b.type, b.rect, e);
    process.exit(1);
  }
}
try { buildMosque(ctx); } catch (e) { console.error('mosque failed', e); process.exit(1); }
try { buildGate(ctx); } catch (e) { console.error('gate failed', e); process.exit(1); }
try { ctx.streetProps(plan); } catch (e) { console.error('street props failed', e); process.exit(1); }

console.log('built', types, 'in', Date.now() - t0, 'ms');
console.log('merged pieces', B.count, '· instances',
  I.qam.matrices.length, I.qamWide.matrices.length, I.grille.matrices.length,
  I.door.matrices.length, I.shutter.matrices.length, I.cloth.matrices.length,
  '· signs', I.signs.length, '· wires', ctx.wires.length);

const meshes = B.finish(M, group);
let tris = 0, bad = 0;
for (const [k, m] of Object.entries(meshes)) {
  const pos = m.geometry.attributes.position;
  tris += pos.count / 3;
  for (let i = 0; i < pos.count; i++) {
    if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) { bad++; break; }
  }
  const uv = m.geometry.attributes.uv;
  if (!uv) console.warn('no uv on', k);
}
console.log('merged meshes', Object.keys(meshes).length, '· triangles', Math.round(tris), '· broken', bad);

I.qam.build(); I.qamWide.build(); I.grille.build(); I.door.build(); I.shutter.build(); I.cloth.build();

// spawn sanity: every viewpoint must stand on open ground
const viewpoints = [[-52, -1.2], [2, -17], [-29, 8], [62, 2.6]];
for (const [x, z] of viewpoints) {
  console.log('viewpoint', x, z, blockedAt(plan, x, z) ? 'BLOCKED' : 'open');
}
// streets must be walkable end to end
let blockedStreetSamples = 0;
for (const s of plan.streets) {
  for (let i = 0; i < s.pts.length - 1; i++) {
    const [ax, az] = s.pts[i], [bx, bz] = s.pts[i + 1];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      if (blockedAt(plan, ax + (bx - ax) * t, az + (bz - az) * t)) blockedStreetSamples++;
    }
  }
}
console.log('blocked street samples', blockedStreetSamples);
console.log('total time', Date.now() - t0, 'ms');
