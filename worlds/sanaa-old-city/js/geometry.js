// Geometry helpers: world-scale UVs, a merge builder, instanced batches.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

/**
 * Axis-aligned box with UVs measured in world metres (so every wall uses the
 * same physical texture scale: brick courses line up from building to building).
 */
export function box(w, h, d, tile = 2.4) {
  const g = new THREE.BoxGeometry(w, h, d);
  return g;
}

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();

/** Re-project a geometry's UVs from its world-space position and normal. */
export function projectUVs(geo, tile = 2.4, offset = [0, 0]) {
  const tu = Array.isArray(tile) ? tile[0] : tile;
  const tv = Array.isArray(tile) ? tile[1] : tile;
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  if (!nor) geo.computeVertexNormals();
  const n = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    let u, v;
    if (nx >= ny && nx >= nz) { u = z; v = y; }
    else if (ny >= nx && ny >= nz) { u = x; v = z; }
    else { u = x; v = y; }
    uv[i * 2] = u / tu + offset[0];
    uv[i * 2 + 1] = v / tv + offset[1];
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/**
 * Collects geometry per material key, then merges each bucket into one mesh.
 * Keeps the draw-call count low enough to hold 60 fps in a dense city.
 */
export class Builder {
  constructor() {
    this.buckets = new Map();
    this.count = 0;
  }

  /**
   * @param {THREE.BufferGeometry} geo  source geometry (not reused afterwards)
   * @param {string} key                material key
   * @param {object} o                  { pos:[x,y,z], rotY, rx, rz, tile, uvOffset, keepUV }
   */
  add(geo, key, o = {}) {
    const { pos = [0, 0, 0], rotY = 0, rx = 0, rz = 0, tile = 2.4, keepUV = false } = o;
    _m.makeRotationFromEuler(new THREE.Euler(rx, rotY, rz, 'YXZ'));
    _m.setPosition(pos[0], pos[1], pos[2]);
    geo.applyMatrix4(_m);
    if (!keepUV) projectUVs(geo, tile, o.uvOffset);
    const flat = geo.index ? geo.toNonIndexed() : geo;
    if (flat !== geo) geo.dispose();
    let arr = this.buckets.get(key);
    if (!arr) { arr = []; this.buckets.set(key, arr); }
    arr.push(flat);
    this.count++;
    return this;
  }

  /** Merge every bucket and add the meshes to a parent. */
  finish(materials, parent, opts = {}) {
    const meshes = {};
    for (const [key, list] of this.buckets) {
      if (!list.length) continue;
      const mat = materials[key];
      if (!mat) { console.warn('missing material', key); continue; }
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!merged) { console.warn('merge failed for', key); continue; }
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = opts.castShadow !== false && !mat.userData.noShadow;
      mesh.receiveShadow = true;
      mesh.name = 'merged:' + key;
      parent.add(mesh);
      meshes[key] = mesh;
      for (const g of list) if (g !== merged) g.dispose();
    }
    this.buckets.clear();
    return meshes;
  }
}

/** Instanced flat planes: windows, doors, laundry, signs. */
export class InstanceBatch {
  constructor(geometry, material, parent, name) {
    this.geometry = geometry;
    this.material = material;
    this.matrices = [];
    this.parent = parent;
    this.name = name;
  }
  add(pos, rotY = 0, scale = [1, 1, 1], rotX = 0) {
    const m = new THREE.Matrix4();
    m.makeRotationFromEuler(new THREE.Euler(rotX, rotY, 0, 'YXZ'));
    m.scale(new THREE.Vector3(scale[0], scale[1], scale[2]));
    m.setPosition(pos[0], pos[1], pos[2]);
    this.matrices.push(m);
  }
  build({ castShadow = false, receiveShadow = true } = {}) {
    if (!this.matrices.length) return null;
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, this.matrices.length);
    this.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.frustumCulled = true;
    mesh.name = this.name || 'instances';
    this.parent.add(mesh);
    return mesh;
  }
}

/** Flat annular shape used for arches (extruded). */
export function archWallGeometry({ width, height, archW, archH, depth, archY }) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(width / 2, height);
  shape.lineTo(-width / 2, height);
  shape.lineTo(-width / 2, 0);
  const hole = new THREE.Path();
  const r = archW / 2;
  const y0 = archY;
  hole.moveTo(-r, 0);
  hole.lineTo(-r, y0);
  hole.absarc(0, y0, r, Math.PI, 0, true);
  hole.lineTo(r, 0);
  hole.lineTo(-r, 0);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 14 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

export function plane(w, h) {
  return new THREE.PlaneGeometry(w, h);
}
