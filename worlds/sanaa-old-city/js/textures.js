// Procedural canvas textures for Old Sana'a.
// Everything is drawn at load time: no image files, no network.
// Real-world tile sizes are in metres, so brick courses and stone slabs keep
// the same physical scale on every building.
import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/* ---------- generic helpers ---------- */

function rgba(r, g, b, a) { return `rgba(${r | 0},${g | 0},${b | 0},${a})`; }

// draw a blob that wraps around the tile edges (keeps textures seamless)
function blob(g, W, H, x, y, r, color, alpha) {
  for (const dx of [-W, 0, W]) {
    for (const dy of [-H, 0, H]) {
      const px = x + dx, py = y + dy;
      if (px < -r || px > W + r || py < -r || py > H + r) continue;
      const grad = g.createRadialGradient(px, py, 0, px, py, r);
      grad.addColorStop(0, rgba(color[0], color[1], color[2], alpha));
      grad.addColorStop(1, rgba(color[0], color[1], color[2], 0));
      g.fillStyle = grad;
      g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
    }
  }
}

function speckle(g, W, H, n, rnd, opts = {}) {
  const { min = 0.6, max = 1.8, alpha = 0.10, dark = [60, 42, 28], light = [235, 220, 195] } = opts;
  for (let i = 0; i < n; i++) {
    const x = rnd() * W, y = rnd() * H, r = min + rnd() * (max - min);
    const c = rnd() < 0.55 ? dark : light;
    g.fillStyle = rgba(c[0], c[1], c[2], alpha * (0.4 + rnd()));
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    // wrapped duplicates near the seam
    if (x < 4) { g.beginPath(); g.arc(x + W, y, r, 0, Math.PI * 2); g.fill(); }
    if (y < 4) { g.beginPath(); g.arc(x, y + H, r, 0, Math.PI * 2); g.fill(); }
  }
}

function grain(g, W, H, rnd, alpha = 0.05, step = 2) {
  // per-pixel pass: far cheaper than thousands of fillRect calls
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      const v = rnd();
      let k = 1, add = 0;
      if (v > 0.55) k = 1 - alpha * v;             // darker grit
      else if (v < 0.2) add = 255 * alpha * (0.5 + v); // lighter grit
      if (k === 1 && add === 0) continue;
      for (let dy = 0; dy < step && y + dy < H; dy++) {
        for (let dx = 0; dx < step && x + dx < W; dx++) {
          const i = ((y + dy) * W + (x + dx)) * 4;
          d[i] = d[i] * k + add;
          d[i + 1] = d[i + 1] * k + add;
          d[i + 2] = d[i + 2] * k + add;
        }
      }
    }
  }
  g.putImageData(img, 0, 0);
}

function texture(canvas, { repeat = [1, 1], srgb = true, renderer } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/* ---------- mud brick walls (zabur) ---------- */

function mudCanvas(seed = 1) {
  const S = 512, W = S, H = S;
  const c = makeCanvas(W, H), g = c.getContext('2d');
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);

  g.fillStyle = '#b98c62'; g.fillRect(0, 0, W, H);

  // broad colour variation between mud batches
  for (let i = 0; i < 46; i++) {
    const light = rnd() < 0.5;
    blob(g, W, H, rnd() * W, rnd() * H, 40 + rnd() * 130,
      light ? [205, 166, 126] : [150, 105, 71], 0.35);
  }
  // vertical weather streaks (rain washing down the wall)
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W, w = 6 + rnd() * 26;
    const grad = g.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, rgba(120, 88, 60, 0));
    grad.addColorStop(0.5, rgba(120, 88, 60, 0.10));
    grad.addColorStop(1, rgba(120, 88, 60, 0));
    g.fillStyle = grad; g.fillRect(x, 0, w, H);
  }

  // mud-brick courses: about 0.25 m high, 0.5 m long on a 2.4 m tile
  const courseH = H / 10;
  const brickW = W / 5;
  for (let row = 0; row < 10; row++) {
    const y = row * courseH;
    for (let col = -1; col < 6; col++) {
      const x = col * brickW + (row % 2 ? brickW * 0.5 : 0);
      // each brick sits a touch proud or sunken
      g.fillStyle = rgba(rnd() < 0.5 ? 210 : 130, rnd() < 0.5 ? 172 : 96, rnd() < 0.5 ? 132 : 64, 0.05 + rnd() * 0.05);
      g.fillRect(x + 1, y + 1, brickW - 2, courseH - 2);
    }
    // joint
    g.strokeStyle = 'rgba(92,64,42,0.16)'; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke();
  }
  // vertical joints, staggered
  for (let row = 0; row < 10; row++) {
    const y = row * courseH;
    for (let col = 0; col < 6; col++) {
      const x = col * brickW + (row % 2 ? brickW * 0.5 : 0);
      g.strokeStyle = 'rgba(92,64,42,0.11)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(x, y + 1); g.lineTo(x, y + courseH - 1); g.stroke();
    }
  }

  // straw fibres and grit in the mud
  for (let i = 0; i < 900; i++) {
    const x = rnd() * W, y = rnd() * H, len = 2 + rnd() * 6, a = rnd() * Math.PI;
    g.strokeStyle = rgba(226, 208, 176, 0.10 + rnd() * 0.12); g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
  }
  speckle(g, W, H, 2600, rnd, { alpha: 0.09 });
  grain(g, W, H, rnd, 0.045, 2);

  // a few repaired patches of newer plaster
  for (let i = 0; i < 7; i++) {
    const x = rnd() * W, y = rnd() * H, w = 30 + rnd() * 90, h = 20 + rnd() * 60;
    g.fillStyle = rgba(198, 165, 128, 0.20);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w, y + (rnd() - 0.5) * 10);
    g.lineTo(x + w * (0.7 + rnd() * 0.3), y + h);
    g.lineTo(x + (rnd() - 0.5) * 12, y + h * (0.6 + rnd() * 0.4));
    g.closePath(); g.fill();
  }
  return c;
}

function mudBumpCanvas(seed = 1) {
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d');
  let s = seed * 7331 + 1237;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, S, S);
  const courseH = S / 10, brickW = S / 5;
  for (let row = 0; row < 10; row++) {
    const y = row * courseH;
    for (let col = -1; col < 6; col++) {
      const x = col * brickW + (row % 2 ? brickW * 0.5 : 0);
      g.fillStyle = rgba(255, 255, 255, 0.05 + rnd() * 0.08);
      g.fillRect(x + 2, y + 2, brickW - 4, courseH - 4);
    }
    g.strokeStyle = 'rgba(40,40,40,0.5)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke();
  }
  for (let i = 0; i < 1200; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.12)';
    g.beginPath(); g.arc(rnd() * S, rnd() * S, 0.7 + rnd() * 2, 0, Math.PI * 2); g.fill();
  }
  return c;
}

/* ---------- baked brick (ajur) ---------- */

function brickCanvas(seed = 3) {
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d');
  let s = seed * 4211 + 17;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = '#cfc1a6'; g.fillRect(0, 0, S, S);              // pale mortar bed
  const rows = 12, bw = S / 4, bh = S / rows;
  const palette = [[150, 74, 50], [168, 86, 56], [131, 62, 43], [176, 99, 66], [144, 68, 47], [120, 58, 42]];
  for (let r = 0; r < rows; r++) {
    for (let col = -1; col < 5; col++) {
      const x = col * bw + (r % 2 ? bw * 0.5 : 0);
      const colr = palette[Math.floor(rnd() * palette.length)];
      const jitterC = 0.82 + rnd() * 0.3;
      g.fillStyle = rgba(colr[0] * jitterC, colr[1] * jitterC, colr[2] * jitterC, 1);
      g.fillRect(x + 1.6, r * bh + 1.6, bw - 3.2, bh - 3.2);
      // slight face shading at the bottom of each brick
      g.fillStyle = 'rgba(50,26,16,0.18)';
      g.fillRect(x + 1.6, r * bh + bh - 4.5, bw - 3.2, 2.6);
    }
  }
  speckle(g, S, S, 2200, rnd, { alpha: 0.10, dark: [50, 26, 16], light: [232, 214, 186] });
  // whitewash residue that collects on old brick
  for (let i = 0; i < 12; i++) blob(g, S, S, rnd() * S, rnd() * S, 25 + rnd() * 70, [232, 226, 208], 0.14);
  grain(g, S, S, rnd, 0.04, 2);
  return c;
}

/* ---------- white gypsum / nura whitewash ---------- */

function whiteCanvas(seed = 5) {
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d');
  let s = seed * 2141 + 91;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = '#e9e1cf'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) {
    blob(g, S, S, rnd() * S, rnd() * S, 40 + rnd() * 120,
      rnd() < 0.6 ? [246, 240, 226] : [196, 182, 158], 0.28);
  }
  // hairline cracks
  for (let i = 0; i < 26; i++) {
    let x = rnd() * S, y = rnd() * S;
    g.strokeStyle = rgba(150, 132, 108, 0.25); g.lineWidth = 0.9 + rnd() * 0.6;
    g.beginPath(); g.moveTo(x, y);
    const steps = 3 + rnd() * 6;
    for (let k = 0; k < steps; k++) {
      x += (rnd() - 0.5) * 26; y += (rnd() - 0.3) * 26;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // grime gathering near the joints of the wall
  for (let i = 0; i < 16; i++) blob(g, S, S, rnd() * S, rnd() * S, 20 + rnd() * 50, [150, 128, 98], 0.10);
  speckle(g, S, S, 1400, rnd, { alpha: 0.06, dark: [140, 120, 96], light: [255, 252, 244] });
  grain(g, S, S, rnd, 0.028, 2);
  return c;
}

/* ---------- decorative brick frieze on the parapet ---------- */

function friezeCanvas() {
  const W = 512, H = 128, c = makeCanvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#e7dfcc'; g.fillRect(0, 0, W, H);
  // top and bottom gypsum mouldings
  g.fillStyle = '#f2ecdc'; g.fillRect(0, 0, W, 12); g.fillRect(0, H - 14, W, 14);
  g.fillStyle = 'rgba(120,96,70,0.35)'; g.fillRect(0, 12, W, 2); g.fillRect(0, H - 16, W, 2);

  const unit = 64;                                   // one motif every 0.3 m at a 1.2 m tile
  for (let i = 0; i < W / unit; i++) {
    const x = i * unit;
    // diamond of red brick
    g.fillStyle = '#a8543a';
    g.beginPath();
    g.moveTo(x + unit / 2, 20); g.lineTo(x + unit - 8, 64);
    g.lineTo(x + unit / 2, H - 22); g.lineTo(x + 8, 64);
    g.closePath(); g.fill();
    // white square inside the diamond
    g.fillStyle = '#eee7d5';
    g.beginPath();
    g.moveTo(x + unit / 2, 44); g.lineTo(x + unit - 20, 64);
    g.lineTo(x + unit / 2, H - 42); g.lineTo(x + 20, 64);
    g.closePath(); g.fill();
    // brick dot in the middle
    g.fillStyle = '#9c4a33'; g.beginPath(); g.arc(x + unit / 2, 64, 7, 0, Math.PI * 2); g.fill();
    // side straps
    g.fillStyle = '#b25c3f'; g.fillRect(x, 20, 6, H - 44);
  }
  return c;
}

/* ---------- stone paving and packed earth ---------- */

function stoneCanvas(seed = 11) {
  const S = 1024, c = makeCanvas(S, S), g = c.getContext('2d');
  let s = seed * 3771 + 29;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = '#5f564a'; g.fillRect(0, 0, S, S);           // dark grout

  // irregular stone slabs laid in rough courses (3 m tile)
  const rows = 9;
  const rowH = S / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 60;
    while (x < S) {
      const w = 55 + rnd() * 110, h = rowH - 3 - rnd() * 4;
      const tone = 0.72 + rnd() * 0.5;
      const base = [132, 120, 103];
      g.fillStyle = rgba(base[0] * tone, base[1] * tone, base[2] * tone, 1);
      const y = r * rowH + 1.5 + rnd() * 2;
      g.beginPath();
      g.moveTo(x + 2, y + rnd() * 3);
      g.lineTo(x + w - 2, y + rnd() * 3);
      g.lineTo(x + w - 3 - rnd() * 4, y + h);
      g.lineTo(x + 3 + rnd() * 4, y + h);
      g.closePath(); g.fill();
      // top-lit bevel
      g.strokeStyle = 'rgba(215,205,185,0.22)'; g.lineWidth = 1.2; g.stroke();
      // dust in the joints
      g.fillStyle = 'rgba(30,26,22,0.25)';
      g.fillRect(x + w - 1.5, y, 3, h);
      x += w;
    }
  }
  // dust and sand drifted over the paving
  for (let i = 0; i < 30; i++) blob(g, S, S, rnd() * S, rnd() * S, 40 + rnd() * 150, [172, 152, 124], 0.22);
  for (let i = 0; i < 12; i++) blob(g, S, S, rnd() * S, rnd() * S, 30 + rnd() * 90, [70, 62, 52], 0.18);
  speckle(g, S, S, 4200, rnd, { alpha: 0.10, dark: [45, 38, 30], light: [214, 201, 176] });
  grain(g, S, S, rnd, 0.05, 2);
  return c;
}

function stoneBumpCanvas(seed = 11) {
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d');
  let s = seed * 991 + 7;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = '#3a3a3a'; g.fillRect(0, 0, S, S);
  const rows = 9, rowH = S / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 30;
    while (x < S) {
      const w = 28 + rnd() * 50, h = rowH - 2;
      g.fillStyle = rgba(200, 200, 200, 0.35 + rnd() * 0.4);
      g.fillRect(x + 1, r * rowH + 1, w - 2, h - 2);
      x += w;
    }
  }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.15)';
    g.beginPath(); g.arc(rnd() * S, rnd() * S, 0.8 + rnd() * 2.2, 0, Math.PI * 2); g.fill();
  }
  return c;
}

function earthCanvas(seed = 13) {
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d');
  let s = seed * 6151 + 3;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = '#9c8468'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) blob(g, S, S, rnd() * S, rnd() * S, 30 + rnd() * 120,
    rnd() < 0.5 ? [176, 154, 124] : [122, 102, 79], 0.3);
  speckle(g, S, S, 3600, rnd, { alpha: 0.11, dark: [70, 56, 42], light: [214, 196, 166] });
  for (let i = 0; i < 120; i++) {   // straw and grit
    const x = rnd() * S, y = rnd() * S;
    g.strokeStyle = 'rgba(220,202,164,0.20)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 14, y + (rnd() - 0.5) * 14); g.stroke();
  }
  grain(g, S, S, rnd, 0.05, 2);
  return c;
}

/* ---------- wood ---------- */

function woodCanvas(seed = 17, base = [86, 58, 36]) {
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d');
  let s = seed * 3571 + 11;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = rgba(base[0], base[1], base[2], 1); g.fillRect(0, 0, S, S);
  for (let i = 0; i < 220; i++) {                     // grain
    const y = rnd() * S;
    g.strokeStyle = rgba(base[0] * (0.7 + rnd() * 0.5), base[1] * (0.7 + rnd() * 0.5), base[2] * (0.7 + rnd() * 0.5), 0.35);
    g.lineWidth = 0.8 + rnd() * 1.6;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= S; x += 32) g.lineTo(x, y + Math.sin((x / S) * 7 + i) * 2.5 + (rnd() - 0.5) * 2);
    g.stroke();
  }
  // plank joints
  for (let i = 1; i < 6; i++) {
    g.strokeStyle = 'rgba(20,12,6,0.5)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo((S / 6) * i, 0); g.lineTo((S / 6) * i, S); g.stroke();
  }
  speckle(g, S, S, 1400, rnd, { alpha: 0.08, dark: [24, 14, 8], light: [150, 112, 72] });
  return c;
}

/* ---------- door (two carved leaves + gypsum fanlight) ---------- */

function doorCanvas() {
  const W = 512, H = 768, c = makeCanvas(W, H), g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  // brick surround
  g.fillStyle = '#a4553c'; g.fillRect(0, 0, W, H);
  for (let r = 0; r < 26; r++) {
    for (let i = 0; i < 9; i++) {
      const x = i * 58 + (r % 2 ? 29 : 0), y = r * 30;
      g.fillStyle = rgba(150 + Math.random() * 40, 70 + Math.random() * 30, 46 + Math.random() * 20, 1);
      g.fillRect(x + 1, y + 1, 56, 28);
    }
  }
  // gypsum frame around the opening
  const ox = 62, oy = 120, ow = W - 124, oh = H - 150;
  g.fillStyle = '#efe8d8';
  g.fillRect(ox - 16, oy - 16, ow + 32, oh + 32);
  // fanlight arch over the door
  g.fillStyle = '#211a12';
  g.beginPath();
  g.moveTo(ox, oy + 60); g.arc(W / 2, oy + 60, ow / 2, Math.PI, 0); g.lineTo(ox + ow, oy + 60);
  g.closePath(); g.fill();
  g.strokeStyle = '#efe8d8'; g.lineWidth = 7;
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI + (i / 10) * Math.PI;
    g.beginPath();
    g.moveTo(W / 2, oy + 60);
    g.lineTo(W / 2 + Math.cos(a) * ow / 2, oy + 60 + Math.sin(a) * ow / 2);
    g.stroke();
  }
  g.beginPath(); g.arc(W / 2, oy + 60, ow * 0.28, Math.PI, 0); g.stroke();
  // door leaves
  const dy = oy + 60, dh = oh - 60;
  const leaves = [[ox, ow / 2], [ox + ow / 2, ow / 2]];
  for (const [lx, lw] of leaves) {
    g.fillStyle = '#4b3120'; g.fillRect(lx + 4, dy, lw - 8, dh);
    // planks
    for (let i = 0; i < 4; i++) {
      const px = lx + 8 + i * (lw - 16) / 4;
      g.fillStyle = i % 2 ? 'rgba(30,18,10,0.35)' : 'rgba(110,78,48,0.25)';
      g.fillRect(px, dy + 3, (lw - 16) / 4 - 2, dh - 6);
    }
    // carved panels
    for (let i = 0; i < 3; i++) {
      const py = dy + 20 + i * (dh - 40) / 3, ph = (dh - 40) / 3 - 16;
      g.strokeStyle = 'rgba(212,170,96,0.55)'; g.lineWidth = 3;
      g.strokeRect(lx + 18, py, lw - 36, ph);
      g.strokeStyle = 'rgba(24,14,8,0.7)'; g.lineWidth = 2;
      g.strokeRect(lx + 24, py + 6, lw - 48, ph - 12);
      // rosette
      const cx = lx + lw / 2, cy = py + ph / 2, r = Math.min(ph, lw) * 0.17;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        g.fillStyle = 'rgba(206,164,92,0.5)';
        g.beginPath(); g.arc(cx + Math.cos(a) * r * 1.5, cy + Math.sin(a) * r * 1.5, r * 0.45, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = 'rgba(120,84,40,0.8)';
      g.beginPath(); g.arc(cx, cy, r * 0.6, 0, Math.PI * 2); g.fill();
    }
    // brass studs
    g.fillStyle = 'rgba(214,176,92,0.9)';
    for (let i = 0; i < 6; i++) {
      for (let k = 0; k < 2; k++) {
        g.beginPath();
        g.arc(lx + 26 + k * (lw - 52), dy + 24 + i * (dh - 48) / 5, 4.5, 0, Math.PI * 2);
        g.fill();
      }
    }
    // iron ring handle
    g.strokeStyle = 'rgba(40,40,44,0.9)'; g.lineWidth = 5;
    g.beginPath(); g.arc(lx + lw * (lx < W / 2 ? 0.8 : 0.2), dy + dh * 0.55, 14, 0, Math.PI * 2); g.stroke();
  }
  // threshold
  g.fillStyle = '#8d8577'; g.fillRect(ox - 18, H - 32, ow + 36, 32);
  g.fillStyle = 'rgba(40,36,30,0.35)'; g.fillRect(ox - 18, H - 32, ow + 36, 4);
  return c;
}

/* ---------- qamariya windows (gypsum fanlight + coloured glass) ---------- */

function archPath(g, x, y, w, h, archH) {
  // rectangle with a semicircular head; y is the top of the arch
  g.beginPath();
  g.moveTo(x, y + h);
  g.lineTo(x, y + archH);
  g.arc(x + w / 2, y + archH, w / 2, Math.PI, 0, false);
  g.lineTo(x + w, y + h);
  g.closePath();
}

const GLASS = [
  [34, 92, 62],     // deep green
  [29, 62, 104],    // cobalt
  [168, 106, 30],   // amber
  [122, 35, 24],    // oxblood
  [58, 88, 96],     // teal
];

function drawQamariya(g, W, H, opt = {}) {
  const { arches = 1, frameH = 10, shutters = true } = opt;
  g.clearRect(0, 0, W, H);

  const padX = W * 0.03;
  const unitW = (W - padX * 2) / arches;
  for (let a = 0; a < arches; a++) {
    const x = padX + a * unitW + 4;
    const w = unitW - 8;
    const archH = w * 0.5;
    const totalH = H * 0.96;
    const top = H * 0.02;

    g.save();
    archPath(g, x, top, w, totalH, archH);
    g.clip();

    // dark interior
    g.fillStyle = '#161310'; g.fillRect(x, top, w, totalH);

    // glass wedges in the fan
    const cx = x + w / 2, cy = top + archH;
    for (let i = 0; i < 16; i++) {
      const a0 = Math.PI + (i / 16) * Math.PI, a1 = Math.PI + ((i + 1) / 16) * Math.PI;
      g.fillStyle = rgba(...GLASS[i % GLASS.length], 0.92);
      g.beginPath();
      g.moveTo(cx, cy);
      g.arc(cx, cy, w / 2, a0, a1);
      g.closePath(); g.fill();
    }
    // gypsum tracery: concentric rings + spokes
    const rings = 4;
    for (let r = 1; r <= rings; r++) {
      g.strokeStyle = `rgba(238,232,216,${0.95 - r * 0.05})`;
      g.lineWidth = Math.max(3, w * 0.035);
      g.beginPath(); g.arc(cx, cy, (w / 2) * (r / (rings + 0.35)), Math.PI, 0); g.stroke();
    }
    g.lineWidth = Math.max(2.5, w * 0.022);
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI + (i / 16) * Math.PI;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * w / 2, cy + Math.sin(a) * w / 2); g.stroke();
    }
    // small white glass rosettes between rings
    for (let i = 0; i < 8; i++) {
      const a = Math.PI + ((i + 0.5) / 8) * Math.PI;
      const rr = (w / 2) * 0.62;
      g.fillStyle = '#efe9d9';
      g.beginPath(); g.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, Math.max(3, w * 0.045), 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(30,26,20,0.85)';
      g.beginPath(); g.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, Math.max(1.2, w * 0.018), 0, Math.PI * 2); g.fill();
    }

    if (shutters) {
      // lower half: two carved wooden leaves with a small gypsum grille between them
      const sy = top + archH * 1.05;
      const sh = top + totalH - sy;
      g.fillStyle = '#3f2a19'; g.fillRect(x, sy, w, sh);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = i % 2 ? 'rgba(28,17,9,0.4)' : 'rgba(104,72,44,0.28)';
        g.fillRect(x + (w / 5) * i, sy + 2, w / 5 - 2, sh - 4);
      }
      g.strokeStyle = '#eee7d6'; g.lineWidth = Math.max(3, w * 0.03);
      g.strokeRect(x + 2, sy + 2, w - 4, sh - 4);
      // gypsum lattice over the top part of the shutters
      const gh = sh * 0.32, gy = sy;
      g.fillStyle = 'rgba(238,232,214,0.94)';
      const step = w / 7;
      for (let row = 0; row < Math.ceil(gh / step); row++) {
        for (let col = 0; col < 7; col++) {
          const px = x + col * step + (row % 2 ? step / 2 : 0);
          const py = gy + row * step;
          g.beginPath();
          g.moveTo(px + step / 2, py);
          g.lineTo(px + step, py + step / 2);
          g.lineTo(px + step / 2, py + step);
          g.lineTo(px, py + step / 2);
          g.closePath(); g.fill();
        }
      }
      // carved chevrons on each leaf
      g.strokeStyle = 'rgba(206,164,96,0.45)'; g.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const py = sy + gh + 14 + i * (sh - gh - 24) / 4;
        g.beginPath();
        for (let k = 0; k <= 6; k++) g.lineTo(x + 10 + k * (w - 20) / 6, py + (k % 2 ? 8 : 0));
        g.stroke();
      }
    }
    // inner shadow of the reveal + bright gypsum frame
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 8; g.stroke();
    g.restore();

    // frame
    g.strokeStyle = '#efe8d7'; g.lineWidth = frameH;
    archPath(g, x, top, w, totalH, archH); g.stroke();
    g.strokeStyle = 'rgba(70,50,32,0.9)'; g.lineWidth = 2;
    archPath(g, x + frameH * 0.6, top + 2, w - frameH * 1.2, totalH - 4, archH - frameH * 0.6); g.stroke();
  }
}

function qamariyaCanvas() {
  const W = 512, H = 704, c = makeCanvas(W, H);
  drawQamariya(c.getContext('2d'), W, H, { arches: 1, shutters: true });
  return c;
}

function qamariyaWideCanvas() {
  const W = 1400, H = 512, c = makeCanvas(W, H);
  drawQamariya(c.getContext('2d'), W, H, { arches: 5, shutters: true });
  return c;
}

function grilleCanvas() {
  const S = 256, c = makeCanvas(S, S), g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.fillStyle = '#15110d'; g.fillRect(8, 8, S - 16, S - 16);
  g.fillStyle = '#e9e2d0';
  const n = 6, step = (S - 24) / n;
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      const x = 12 + col * step + (r % 2 ? step / 2 : 0);
      const y = 12 + r * step;
      g.beginPath();
      g.moveTo(x + step / 2, y); g.lineTo(x + step, y + step / 2);
      g.lineTo(x + step / 2, y + step); g.lineTo(x, y + step / 2);
      g.closePath(); g.fill();
    }
  }
  g.strokeStyle = '#efe8d7'; g.lineWidth = 12; g.strokeRect(6, 6, S - 12, S - 12);
  return c;
}

/* ---------- small props ---------- */

function awningCanvas() {
  const W = 512, H = 256, c = makeCanvas(W, H), g = c.getContext('2d');
  const cols = ['#b8452f', '#e8dcc4'];
  for (let i = 0; i < 16; i++) {
    g.fillStyle = cols[i % 2];
    g.fillRect((W / 16) * i, 0, W / 16 + 1, H);
  }
  let s = 7;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  speckle(g, W, H, 2600, rnd, { alpha: 0.12, dark: [60, 40, 30], light: [255, 245, 225] });
  g.fillStyle = 'rgba(90,70,50,0.25)'; g.fillRect(0, H - 18, W, 18);
  return c;
}

function clothCanvas() {
  const S = 256, c = makeCanvas(S, S), g = c.getContext('2d');
  g.fillStyle = '#d8d2c4'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 3) {
    g.fillStyle = y % 6 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
    g.fillRect(0, y, S, 1.5);
  }
  for (let x = 0; x < S; x += 3) {
    g.fillStyle = x % 6 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.05)';
    g.fillRect(x, 0, 1.5, S);
  }
  return c;
}

function shutterCanvas() {
  const W = 512, H = 512, c = makeCanvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#7a7d76'; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 8) {
    g.fillStyle = x % 16 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.14)';
    g.fillRect(x, 0, 4, H);
  }
  let s = 23;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 26; i++) blob(g, W, H, rnd() * W, rnd() * H, 8 + rnd() * 40, [122, 78, 44], 0.3);
  speckle(g, W, H, 1800, rnd, { alpha: 0.10, dark: [40, 32, 26], light: [200, 198, 190] });
  return c;
}

function domeCanvas() {
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d');
  let s = 31;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = '#f0ead9'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) blob(g, S, S, rnd() * S, rnd() * S, 20 + rnd() * 80, [214, 202, 180], 0.25);
  // faint radial ribs read from a distance
  for (let i = 0; i < 24; i++) {
    g.strokeStyle = 'rgba(190,176,152,0.20)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(S / 2, S / 2);
    g.lineTo(S / 2 + Math.cos(i / 24 * Math.PI * 2) * S, S / 2 + Math.sin(i / 24 * Math.PI * 2) * S);
    g.stroke();
  }
  speckle(g, S, S, 1500, rnd, { alpha: 0.06, dark: [170, 158, 138], light: [255, 252, 244] });
  return c;
}

/* ---------- public API ---------- */

export function buildTextures(renderer) {
  const T = {};
  T.mud = texture(mudCanvas(3), { renderer });
  T.mudBump = texture(mudBumpCanvas(3), { srgb: false, renderer });
  T.brick = texture(brickCanvas(5), { renderer });
  T.white = texture(whiteCanvas(7), { renderer });
  T.frieze = texture(friezeCanvas(), { renderer });
  T.stone = texture(stoneCanvas(11), { renderer });
  T.stoneBump = texture(stoneBumpCanvas(11), { srgb: false, renderer });
  T.earth = texture(earthCanvas(13), { renderer });
  T.wood = texture(woodCanvas(17, [86, 58, 36]), { renderer });
  T.woodDark = texture(woodCanvas(19, [58, 38, 24]), { renderer });
  T.door = texture(doorCanvas(), { renderer });
  T.qamariya = texture(qamariyaCanvas(), { renderer });
  T.qamariyaWide = texture(qamariyaWideCanvas(), { renderer });
  T.grille = texture(grilleCanvas(), { renderer });
  T.awning = texture(awningCanvas(), { renderer });
  T.cloth = texture(clothCanvas(), { renderer });
  T.shutter = texture(shutterCanvas(), { renderer });
  T.dome = texture(domeCanvas(), { renderer });

  // window / door / cloth planes are not tiled: clamp them
  for (const k of ['door', 'qamariya', 'qamariyaWide', 'grille', 'awning', 'cloth', 'shutter']) {
    T[k].wrapS = T[k].wrapT = THREE.ClampToEdgeWrapping;
    T[k].repeat.set(1, 1);
  }
  return T;
}

export { makeCanvas };

/* ---------- shop signs (Arabic lettering drawn by the browser) ---------- */

const SHOP_WORDS = [
  ['بخور وعطور', '#2f2a22', '#e9dcb8'],
  ['عسل يمني', '#3a2418', '#f0d9a0'],
  ['قهوة وبن', '#241d16', '#e7dcc0'],
  ['فضة وحلي', '#26261f', '#e2d6b4'],
  ['سوق الملح', '#3b2c1c', '#efe6c8'],
  ['زبيب ولوز', '#2b2118', '#e8d8ac'],
];

function signTexture(word, bg, fg) {
  const W = 512, H = 128, c = makeCanvas(W, H), g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // worn paint border
  g.strokeStyle = fg; g.lineWidth = 5; g.globalAlpha = 0.75;
  g.strokeRect(9, 9, W - 18, H - 18);
  g.globalAlpha = 1;
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 62px "Noto Naskh Arabic", "Amiri", "Times New Roman", serif';
  g.fillText(word, W / 2, H / 2 + 4);
  // weathering
  let s = 41;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  speckle(g, W, H, 900, rnd, { alpha: 0.14, dark: [20, 16, 12], light: [240, 230, 200] });
  return c;
}

export function buildSigns(renderer) {
  return SHOP_WORDS.map(([w, bg, fg]) => texture(signTexture(w, bg, fg), { renderer }));
}
