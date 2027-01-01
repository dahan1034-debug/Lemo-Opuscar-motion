// Old Sana'a — a navigable 3D world.
// Everything (textures, buildings, props) is generated in the browser at load:
// no models, no image files, no network.
import * as THREE from 'three';
import { makeRng } from './rng.js';
import { buildTextures, buildSigns } from './textures.js';
import { buildMaterials } from './materials.js';
import { Builder, InstanceBatch, plane } from './geometry.js';
import { planCity } from './city.js';
import { buildTower, buildCourtyard, buildGarden, buildMosque, buildGate } from './buildings.js';
import { attachProps } from './props.js';
import { Explorer } from './controls.js';
import { createSky, createMountains, createOuterCity } from './sky.js';

const PARAMS = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');

const canvas = document.getElementById('scene');
const loading = document.getElementById('loading');
const loadingText = document.getElementById('loading-text');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  const el = document.getElementById('loading-text');
  if (el) el.textContent = 'المتصفّح لا يدعم WebGL2 — جرّب Chrome أو Firefox حديثًا.';
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.1, 1200);

/* ---------------- light ---------------- */

const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
sun.castShadow = true;
const shadowSize = renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048;
sun.shadow.mapSize.set(shadowSize, shadowSize);
sun.shadow.camera.left = -110;
sun.shadow.camera.right = 110;
sun.shadow.camera.top = 110;
sun.shadow.camera.bottom = -110;
sun.shadow.camera.near = 20;
sun.shadow.camera.far = 520;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.06;
scene.add(sun);
scene.add(sun.target);

const hemi = new THREE.HemisphereLight(0xaecbe8, 0x9c8567, 0.55);
scene.add(hemi);

/* ---------------- build the world ---------------- */

const state = {
  plan: null,
  explorer: null,
  sky: null,
  hour: 15.6,
};

function buildCity(T, M, signMats) {
  const rng = makeRng(1419);
  const plan = planCity(rng);
  state.plan = plan;

  const city = new THREE.Group();
  city.name = 'city';
  scene.add(city);

  const B = new Builder();
  const I = {
    qam: new InstanceBatch(plane(1, 1), M.qamariya, city, 'qamariya'),
    qamWide: new InstanceBatch(plane(1, 1), M.qamariyaWide, city, 'qamariya-wide'),
    grille: new InstanceBatch(plane(1, 1), M.grille, city, 'grille'),
    door: new InstanceBatch(plane(1, 1), M.doorPlane, city, 'door'),
    shutter: new InstanceBatch(plane(1, 1), M.shutter, city, 'shutter'),
    cloth: new InstanceBatch(plane(1, 1), M.cloth, city, 'cloth'),
    signs: [],
  };

  const ctx = { B, I, M, T, plan, rng, wires: [], signMats, scene };
  attachProps(ctx);

  // paving under the streets, so the city reads as built, not scattered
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

  // the plaza and the open square by the gate
  for (const p of [plan.plaza, plan.openSquare]) {
    B.add(new THREE.BoxGeometry(p.x1 - p.x0, 0.12, p.z1 - p.z0), 'stone', {
      pos: [(p.x0 + p.x1) / 2, 0.05, (p.z0 + p.z1) / 2], tile: 3.0,
    });
  }

  // buildings
  let towers = 0, courts = 0, gardens = 0;
  for (const b of plan.buildings) {
    if (b.type === 'tower') { buildTower(ctx, b); towers++; }
    else if (b.type === 'courtyard') { buildCourtyard(ctx, b); courts++; }
    else { buildGarden(ctx, b); gardens++; }
  }
  buildMosque(ctx);
  buildGate(ctx);
  ctx.streetProps(plan);

  // merge everything by material
  B.finish(M, city);

  I.qam.build(); I.qamWide.build(); I.grille.build(); I.door.build();
  I.shutter.build(); I.cloth.build();

  // shop signs: one instanced mesh per painted board
  const byMat = new Map();
  for (const s of I.signs) {
    if (!byMat.has(s.mat)) byMat.set(s.mat, []);
    byMat.get(s.mat).push(s);
  }
  for (const [mat, list] of byMat) {
    const batch = new InstanceBatch(plane(1, 1), mat, city, 'shop-sign');
    for (const s of list) batch.add(s.pos, s.yaw, [s.scale[0], s.scale[1], 1]);
    batch.build();
  }

  // the wire tangle above every alley
  const wirePts = [];
  for (const [a, b] of ctx.wires) {
    const dist = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const sag = Math.min(1.4, dist * 0.055);
    const segs = 6;
    let prev = null;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag,
        a[2] + (b[2] - a[2]) * t,
      ];
      if (prev) wirePts.push(...prev, ...p);
      prev = p;
    }
  }
  if (wirePts.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
    const wires = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2b2723, fog: true }));
    wires.name = 'wires';
    scene.add(wires);
  }

  return { towers, courts, gardens, buildings: plan.buildings.length, wires: ctx.wires.length };
}

function setupWorld() {
  const T = buildTextures(renderer);
  T.signs = buildSigns(renderer);
  const M = buildMaterials(T);
  const signMats = T.signs.map((tex) => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0 }));

  // ground
  const groundTex = T.earth.clone();
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(180, 180);
  groundTex.needsUpdate = true;
  const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, metalness: 0, color: 0xc0ab8f });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);

  // sky, mountains, the city beyond the wall
  state.sky = createSky(scene);
  scene.add(createMountains());
  const rng = makeRng(5309);
  scene.add(createOuterCity(rng));

  scene.fog = new THREE.Fog(0xd6cfc0, 80, 1000);

  const stats = buildCity(T, M, signMats);
  console.info('Sana\'a:', stats);
  return stats;
}

/* ---------------- sun and sky over the day ---------------- */

const skyKeys = {
  dawn: { top: 0x33507e, horizon: 0xe8c9a0, sun: 0xffcf9a, fog: 0xe0c9ad, exposure: 0.92 },
  noon: { top: 0x2360a6, horizon: 0xd9d9cd, sun: 0xfff8e8, fog: 0xd8d2c4, exposure: 1.02 },
  dusk: { top: 0x2c4a72, horizon: 0xf0c79a, sun: 0xffb877, fog: 0xdcbfa8, exposure: 0.9 },
};

function setTime(hour) {
  state.hour = hour;
  const t = Math.min(1, Math.max(0, (hour - 6) / 12));
  const elev = Math.sin(t * Math.PI) * THREE.MathUtils.degToRad(64) + 0.02;
  const az = 0.18 + t * (Math.PI - 0.36);
  const dir = new THREE.Vector3(
    Math.cos(elev) * Math.cos(az),
    Math.sin(elev),
    Math.cos(elev) * Math.sin(az),
  ).normalize();

  state.sunDir = dir.clone();
  sun.position.copy(dir).multiplyScalar(240);
  sun.target.position.set(0, 0, 0);
  const up = Math.max(0, Math.sin(elev));
  sun.intensity = 0.9 + 3.1 * Math.pow(up, 0.55);
  sun.color.setHSL(0.09 - 0.03 * up, 0.55 - 0.4 * up, 0.62 + 0.3 * up);

  hemi.intensity = 0.35 + 0.35 * up;
  hemi.color.setHSL(0.58, 0.35, 0.55 + 0.15 * up);

  if (state.sky) {
    const { uniforms } = state.sky;
    uniforms.uSunDir.value.copy(dir);
    // blend the sky through dawn / noon / dusk
    const topDawn = new THREE.Color(skyKeys.dawn.top), topNoon = new THREE.Color(skyKeys.noon.top), topDusk = new THREE.Color(skyKeys.dusk.top);
    const horDawn = new THREE.Color(skyKeys.dawn.horizon), horNoon = new THREE.Color(skyKeys.noon.horizon), horDusk = new THREE.Color(skyKeys.dusk.horizon);
    const c = new THREE.Color();
    if (t < 0.5) {
      const k = t / 0.5;
      uniforms.uTop.value.copy(c.copy(topDawn).lerp(topNoon, k));
      uniforms.uHorizon.value.copy(c.copy(horDawn).lerp(horNoon, k));
    } else {
      const k = (t - 0.5) / 0.5;
      uniforms.uTop.value.copy(c.copy(topNoon).lerp(topDusk, k));
      uniforms.uHorizon.value.copy(c.copy(horNoon).lerp(horDusk, k));
    }
    uniforms.uSunColor.value.copy(sun.color);
    uniforms.uExposure.value = 0.92 + 0.12 * up;
    if (scene.fog) scene.fog.color.copy(uniforms.uHorizon.value);
    renderer.toneMappingExposure = 0.94 + 0.1 * up;
  }
}

/* ---------------- minimap ---------------- */

const minimap = { canvas: null, ctx: null, base: null, scale: 1, half: 88 };

function initMinimap(plan) {
  const cv = document.getElementById('minimap');
  if (!cv) return;
  minimap.canvas = cv;
  minimap.ctx = cv.getContext('2d');
  minimap.half = plan.half;
  const S = cv.width;
  minimap.scale = S / (plan.half * 2);
  const base = document.createElement('canvas');
  base.width = S; base.height = S;
  const g = base.getContext('2d');
  g.fillStyle = '#171310';
  g.fillRect(0, 0, S, S);

  const toPx = (x, z) => [(x + plan.half) * minimap.scale, (z + plan.half) * minimap.scale];

  // the block fabric
  for (const b of plan.buildings) {
    const [px, pz] = toPx(b.rect.x0, b.rect.z0);
    const w = (b.rect.x1 - b.rect.x0) * minimap.scale;
    const h = (b.rect.z1 - b.rect.z0) * minimap.scale;
    g.fillStyle = b.type === 'tower' ? 'rgba(196, 160, 108, 0.55)'
      : b.type === 'courtyard' ? 'rgba(150, 132, 96, 0.55)' : 'rgba(104, 128, 84, 0.55)';
    g.fillRect(px, pz, Math.max(1, w), Math.max(1, h));
  }
  // streets
  g.strokeStyle = 'rgba(240, 226, 198, 0.55)';
  g.lineCap = 'round';
  for (const st of plan.streets) {
    g.lineWidth = Math.max(1.2, st.width * minimap.scale);
    g.beginPath();
    st.pts.forEach(([x, z], i) => {
      const [px, pz] = toPx(x, z);
      if (i === 0) g.moveTo(px, pz); else g.lineTo(px, pz);
    });
    g.stroke();
  }
  // plaza, mosque, gate
  for (const r of [plan.plaza, plan.openSquare]) {
    const [px, pz] = toPx(r.x0, r.z0);
    g.fillStyle = 'rgba(240, 226, 198, 0.20)';
    g.fillRect(px, pz, (r.x1 - r.x0) * minimap.scale, (r.z1 - r.z0) * minimap.scale);
  }
  const [mx, mz] = toPx(plan.mosque.x0, plan.mosque.z0);
  g.fillStyle = 'rgba(255, 240, 200, 0.75)';
  g.fillRect(mx, mz, (plan.mosque.x1 - plan.mosque.x0) * minimap.scale, (plan.mosque.z1 - plan.mosque.z0) * minimap.scale);
  const [gx, gz] = toPx(plan.gate.x, plan.gate.z);
  g.fillStyle = 'rgba(226, 140, 92, 0.95)';
  g.beginPath(); g.arc(gx, gz, 3.4, 0, Math.PI * 2); g.fill();

  minimap.base = base;
}

function drawMinimap() {
  if (!minimap.ctx || !state.explorer) return;
  const { ctx: g, canvas: cv, base } = minimap;
  const S = cv.width;
  g.clearRect(0, 0, S, S);
  g.drawImage(base, 0, 0);
  const p = state.explorer.pos;
  const px = (p.x + minimap.half) * minimap.scale;
  const pz = (p.z + minimap.half) * minimap.scale;
  // view cone
  const a = -state.explorer.yaw;
  g.save();
  g.translate(px, pz);
  g.rotate(a);
  g.fillStyle = 'rgba(255, 220, 150, 0.18)';
  g.beginPath();
  g.moveTo(0, 0);
  g.arc(0, 0, 26, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffe6b8';
  g.beginPath();
  g.moveTo(0, -4.5); g.lineTo(3.2, 3.4); g.lineTo(-3.2, 3.4);
  g.closePath(); g.fill();
  g.restore();
  // north
  g.fillStyle = 'rgba(255, 240, 210, 0.5)';
  g.fillRect(S / 2 - 0.5, 2, 1, 8);
}

/* ---------------- viewpoints and HUD ---------------- */

const VIEWPOINTS = [
  { id: 'souq', name: 'سوق الملح', x: -52, z: -1.2, yaw: -Math.PI / 2, pitch: 0.02, mode: 'walk' },
  { id: 'mosque', name: 'الجامع الكبير', x: 2, z: -17, yaw: 0, pitch: 0.14, mode: 'walk' },
  { id: 'alley', name: 'زقاق ضيّق', x: -29, z: 8, yaw: 0.1, pitch: 0.06, mode: 'walk' },
  { id: 'gate', name: 'باب اليمن', x: 62, z: 2.6, yaw: -Math.PI / 2, pitch: 0.05, mode: 'walk' },
  { id: 'roofs', name: 'فوق الأسطح', x: -6, z: 4, yaw: -1.1, pitch: -0.34, mode: 'fly', y: 34 },
];

function label() {
  const p = state.explorer.pos;
  if (p.y > 14) return 'فوق أسطح صنعاء';
  const pl = state.plan.plaza;
  if (p.x > pl.x0 && p.x < pl.x1 && p.z > pl.z0 && p.z < pl.z1) return 'ساحة الجامع الكبير';
  if (Math.hypot(p.x - state.plan.gate.x, p.z - state.plan.gate.z) < 16) return 'باب اليمن';
  if (state.plan.distanceToSouq(p.x, p.z) < 6) return 'سوق الملح';
  return 'أزقة صنعاء القديمة';
}

function wireHud() {
  const chips = document.getElementById('viewpoints');
  for (const v of VIEWPOINTS) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = v.name;
    b.addEventListener('click', () => {
      const ex = state.explorer;
      if (v.mode === 'fly') {
        ex.mode = 'fly';
        ex.setPose(v.x, v.y || 30, v.z, v.yaw, v.pitch);
      } else {
        ex.mode = 'walk';
        ex.setPose(v.x, ex.eye, v.z, v.yaw, v.pitch);
      }
      updateModeButton();
      document.getElementById('hud').classList.remove('open');
    });
    chips.appendChild(b);
  }

  const slider = document.getElementById('time');
  slider.value = String(((state.hour - 6) / 12) * 100);
  slider.addEventListener('input', () => {
    const h = 6 + (Number(slider.value) / 100) * 12;
    setTime(h);
    document.getElementById('time-label').textContent = timeLabel(h);
  });
  document.getElementById('time-label').textContent = timeLabel(state.hour);

  document.getElementById('mode-btn').addEventListener('click', () => {
    state.explorer.toggleMode();
    updateModeButton();
  });
  document.getElementById('legend-btn').addEventListener('click', () => {
    document.getElementById('legend').classList.toggle('open');
  });
  document.getElementById('legend-close').addEventListener('click', () => {
    document.getElementById('legend').classList.remove('open');
  });
  document.getElementById('hud-btn').addEventListener('click', () => {
    document.getElementById('hud').classList.toggle('open');
  });
  // H hides the interface, for a clean look at the city
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyH') document.body.classList.toggle('clean');
  });
  const start = document.getElementById('start-btn');
  start.addEventListener('click', () => {
    document.getElementById('intro').classList.add('gone');
  });
  updateModeButton();

  // location label
  setInterval(() => {
    if (!state.explorer) return;
    document.getElementById('location').textContent = label();
  }, 250);
}

function updateModeButton() {
  const b = document.getElementById('mode-btn');
  if (!b) return;
  b.textContent = state.explorer.mode === 'walk' ? 'مشي' : 'طيران';
  b.classList.toggle('active', state.explorer.mode === 'fly');
}

function timeLabel(h) {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/* ---------------- run ---------------- */

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();
  if (state.explorer) state.explorer.update(dt);
  // keep the sun's shadow box centred on the player
  if (state.explorer && state.sunDir) {
    const p = state.explorer.pos;
    sun.target.position.set(p.x, 0, p.z);
    sun.target.updateMatrixWorld();
    sun.position.set(
      p.x + state.sunDir.x * 240,
      state.sunDir.y * 240,
      p.z + state.sunDir.z * 240,
    );
  }
  renderer.render(scene, camera);
  drawMinimap();
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onResize);

function boot() {
  loadingText.textContent = 'جارٍ بناء المدينة…';
  requestAnimationFrame(() => {
    try {
      setupWorld();
    } catch (err) {
      console.error(err);
      loadingText.textContent = 'تعذّر بناء المدينة: ' + err.message;
      return;
    }
    const startHour = Number(PARAMS.get('t'));
    if (Number.isFinite(startHour) && startHour >= 6 && startHour <= 18) state.hour = startHour;
    setTime(state.hour);
    state.explorer = new Explorer(camera, canvas, state.plan);
    const wanted = PARAMS.get('view');
    const v = VIEWPOINTS.find((x) => x.id === wanted) || VIEWPOINTS[0];
    if (v.mode === 'fly') {
      state.explorer.mode = 'fly';
      state.explorer.setPose(v.x, v.y || 30, v.z, v.yaw, v.pitch);
    } else {
      state.explorer.setPose(v.x, state.explorer.eye, v.z, v.yaw, v.pitch);
    }
    initMinimap(state.plan);
    wireHud();
    document.getElementById('location').textContent = label();
    loading.classList.add('gone');
    animate();
  });
}

boot();
