// The highland sky of Sana'a (2 200 m): a deep blue zenith, a dusty horizon,
// a hard sun, and the mountains that ring the basin.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = `
uniform vec3 uTop, uHorizon, uSunColor, uGround;
uniform vec3 uSunDir;
uniform float uExposure;
varying vec3 vDir;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -1.0, 1.0);
  float t = pow(clamp(h, 0.0, 1.0), 0.62);
  vec3 sky = mix(uHorizon, uTop, t);
  // dust thickening towards the horizon
  sky = mix(sky, uHorizon, pow(1.0 - clamp(h, 0.0, 1.0), 6.0) * 0.55);

  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  sky += uSunColor * pow(sd, 1400.0) * 8.0;      // the disc
  sky += uSunColor * pow(sd, 18.0) * 0.28;       // tight glow
  sky += uSunColor * pow(sd, 3.0) * 0.07;        // wide bloom

  sky = mix(sky, uGround, smoothstep(0.0, -0.10, h));
  vec3 mapped = pow(aces(sky * uExposure), vec3(1.0 / 2.2));
  gl_FragColor = vec4(mapped, 1.0);
}`;

export function createSky(scene) {
  const uniforms = {
    uTop: { value: new THREE.Color(0x2a5f9e) },
    uHorizon: { value: new THREE.Color(0xd8d3c4) },
    uGround: { value: new THREE.Color(0xb09a7c) },
    uSunColor: { value: new THREE.Color(0xfff2d6) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.2) },
    uExposure: { value: 1.0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), mat);
  mesh.frustumCulled = false;
  mesh.name = 'sky';
  scene.add(mesh);
  return { mesh, uniforms };
}

/* a ring of hazy ridges, built as a silhouette wall around the basin */
export function createMountains(radius = 520, seed = 7) {
  const segs = 128;
  const positions = [];
  const colors = [];
  const indices = [];
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const ridge = (a) => {
    // two octaves of smooth noise for a believable skyline
    const n1 = Math.sin(a * 3.1 + 1.2) * 0.5 + 0.5;
    const n2 = Math.sin(a * 7.7 + 4.1) * 0.5 + 0.5;
    const n3 = Math.sin(a * 1.3 - 0.7) * 0.5 + 0.5;
    return 26 + n1 * 46 + n2 * 18 + n3 * 34;
  };
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const r = radius * (0.94 + rnd() * 0.12);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = ridge(a);
    positions.push(x, -20, z);
    colors.push(0.60, 0.55, 0.47);
    positions.push(x, h, z);
    colors.push(0.68, 0.63, 0.55);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'mountains';
  return mesh;
}

/* the modern city that has grown around the old wall: hazy, far, unlit by shadows */
export function createOuterCity(rng) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xb4a691, roughness: 1, metalness: 0 });
  const parts = [];
  const count = 170;
  for (let i = 0; i < count; i++) {
    const a = rng.next() * Math.PI * 2;
    const r = 150 + rng.next() * 190;
    const w = 8 + rng.next() * 18, d = 8 + rng.next() * 18, h = 4 + rng.next() * 22;
    const g = new THREE.BoxGeometry(w, h, d);
    g.rotateY(rng.next() * Math.PI);
    g.translate(Math.cos(a) * r, h / 2, Math.sin(a) * r);
    parts.push(g.toNonIndexed());
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = 'outer-city';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  return mesh;
}
