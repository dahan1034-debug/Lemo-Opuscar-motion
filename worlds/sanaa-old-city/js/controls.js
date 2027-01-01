// First-person explorer: walk the alleys (with collision), or fly over the roofs.
// Works with pointer lock, with a plain mouse drag, and with two thumbs on a phone.
import * as THREE from 'three';
import { blockedAt } from './city.js';

export class Explorer {
  constructor(camera, dom, plan) {
    this.camera = camera;
    this.dom = dom;
    this.plan = plan;
    this.pos = new THREE.Vector3(-46, 1.68, -1);
    this.yaw = -Math.PI / 2;
    this.pitch = -0.02;
    this.mode = 'walk';
    this.eye = 1.68;
    this.radius = 0.34;
    this.keys = new Set();
    this.locked = false;
    this.dragging = false;
    this.enabled = true;
    this.bob = 0;
    this.vel = new THREE.Vector2();
    this.speedWalk = 3.2;
    this.speedRun = 6.4;
    this.speedFly = 12;

    this._onKeyDown = (e) => {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      this.keys.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.code === 'KeyF') this.toggleMode();
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onBlur = () => this.keys.clear();

    this._onMouseDown = (e) => {
      if (e.button !== 0) return;
      this.dragging = true;
      this.dom.style.cursor = 'grabbing';
      if (!this.locked && this.dom.requestPointerLock) {
        try {
          const r = this.dom.requestPointerLock();
          if (r && r.catch) r.catch(() => {});
        } catch (_) { /* an iframe without allow="pointer-lock": drag-look still works */ }
      }
    };
    this._onMouseUp = () => { this.dragging = false; this.dom.style.cursor = 'grab'; };
    this._onMouseMove = (e) => {
      if (!this.enabled) return;
      if (this.locked) this.look(e.movementX || 0, e.movementY || 0);
      else if (this.dragging) this.look(e.movementX || 0, e.movementY || 0);
    };
    this._onLockChange = () => {
      this.locked = document.pointerLockElement === this.dom;
      this.dom.style.cursor = this.locked ? 'none' : 'grab';
    };

    // two thumbs: left half of the screen walks, right half looks
    this.moveTouch = null;
    this.lookTouch = null;
    this._onTouchStart = (e) => {
      for (const t of e.changedTouches) {
        if (t.clientX < window.innerWidth * 0.42 && !this.moveTouch) {
          this.moveTouch = { id: t.identifier, x0: t.clientX, y0: t.clientY, dx: 0, dy: 0 };
        } else if (!this.lookTouch) {
          this.lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
        }
      }
    };
    this._onTouchMove = (e) => {
      for (const t of e.changedTouches) {
        if (this.moveTouch && t.identifier === this.moveTouch.id) {
          this.moveTouch.dx = Math.max(-1, Math.min(1, (t.clientX - this.moveTouch.x0) / 70));
          this.moveTouch.dy = Math.max(-1, Math.min(1, (t.clientY - this.moveTouch.y0) / 70));
        } else if (this.lookTouch && t.identifier === this.lookTouch.id) {
          this.look((t.clientX - this.lookTouch.x) * 1.4, (t.clientY - this.lookTouch.y) * 1.4);
          this.lookTouch.x = t.clientX; this.lookTouch.y = t.clientY;
        }
      }
      e.preventDefault();
    };
    this._onTouchEnd = (e) => {
      for (const t of e.changedTouches) {
        if (this.moveTouch && t.identifier === this.moveTouch.id) this.moveTouch = null;
        if (this.lookTouch && t.identifier === this.lookTouch.id) this.lookTouch = null;
      }
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    this.dom.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('pointerlockchange', this._onLockChange);
    this.dom.addEventListener('touchstart', this._onTouchStart, { passive: true });
    this.dom.addEventListener('touchmove', this._onTouchMove, { passive: false });
    this.dom.addEventListener('touchend', this._onTouchEnd);
    this.dom.addEventListener('touchcancel', this._onTouchEnd);
    this.dom.style.cursor = 'grab';
    this.setPose(this.pos.x, this.pos.y, this.pos.z, this.yaw, this.pitch);
  }

  look(dx, dy) {
    const s = 0.0024;
    this.yaw -= dx * s;
    this.pitch -= dy * s;
    const lim = Math.PI / 2 - 0.05;
    this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
  }

  toggleMode() {
    if (this.mode === 'walk') {
      this.mode = 'fly';
    } else if (!blockedAt(this.plan, this.pos.x, this.pos.z)) {
      // land only where there is open ground under you, never inside a roof
      this.mode = 'walk';
      this.pos.y = this.eye;
    }
    return this.mode;
  }

  setPose(x, y, z, yaw, pitch = this.pitch) {
    this.pos.set(x, y, z);
    this.yaw = yaw;
    this.pitch = pitch;
    this.applyCamera(0);
  }

  applyCamera(bobOffset = 0) {
    this.camera.position.set(this.pos.x, this.pos.y + bobOffset, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  blockedCircle(x, z) {
    const r = this.radius;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (blockedAt(this.plan, x + Math.cos(a) * r, z + Math.sin(a) * r)) return true;
    }
    return blockedAt(this.plan, x, z);
  }

  update(dt) {
    if (!this.enabled) return;
    dt = Math.min(dt, 0.05);
    const k = this.keys;
    let fwd = 0, side = 0, up = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft') || k.has('KeyQ')) side -= 1;
    if (k.has('KeyD') || k.has('ArrowRight') || k.has('KeyE')) side += 1;
    if (k.has('Space')) up += 1;
    if (k.has('ShiftLeft') || k.has('ShiftRight')) up -= 0;
    if (k.has('ControlLeft') || k.has('KeyC')) up -= 1;
    if (this.moveTouch) { fwd += -this.moveTouch.dy; side += this.moveTouch.dx; }

    const run = k.has('ShiftLeft') || k.has('ShiftRight');
    const speed = this.mode === 'fly' ? this.speedFly * (run ? 2.2 : 1) : (run ? this.speedRun : this.speedWalk);

    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    // flatten the look direction for walking; use it fully in flight
    const pitchFactor = this.mode === 'fly' ? Math.cos(this.pitch) : 1;
    let dx = (-sinY * fwd * pitchFactor + cosY * side) * speed;
    let dz = (-cosY * fwd * pitchFactor - sinY * side) * speed;

    // ease in and out so the walk has weight
    this.vel.x += (dx - this.vel.x) * Math.min(1, dt * 12);
    this.vel.y += (dz - this.vel.y) * Math.min(1, dt * 12);
    const moveX = this.vel.x * dt;
    const moveZ = this.vel.y * dt;

    const bound = this.plan.half - 2;
    const flying = this.mode === 'fly' && this.pos.y > 2.2;
    if (flying || !this.blockedCircle(this.pos.x + moveX, this.pos.z)) {
      this.pos.x = Math.max(-bound, Math.min(bound, this.pos.x + moveX));
    }
    if (flying || !this.blockedCircle(this.pos.x, this.pos.z + moveZ)) {
      this.pos.z = Math.max(-bound, Math.min(bound, this.pos.z + moveZ));
    }

    if (this.mode === 'fly') {
      // look up to climb, look down to dive, Space/C for straight vertical
      const climb = Math.sin(this.pitch) * fwd * speed * 0.75;
      this.pos.y = Math.max(1.2, Math.min(70, this.pos.y + (up * speed * 0.85 + climb) * dt));
    } else {
      this.pos.y += (this.eye - this.pos.y) * Math.min(1, dt * 8);
    }

    // a soft head bob while walking
    const moving = Math.abs(this.vel.x) + Math.abs(this.vel.y) > 0.6;
    if (moving && this.mode === 'walk') this.bob += dt * (run ? 12 : 7.5);
    else this.bob += dt * 1.5;
    const bobOffset = this.mode === 'walk' ? Math.sin(this.bob) * 0.028 * (moving ? 1 : 0.2) : 0;
    this.applyCamera(bobOffset);
  }
}
