import { createProgram, createQuad, createTarget } from './gl.js';
import { FIELD_VS, FIELD_FS } from './shaders/field.js';
import { OCEAN_VS, OCEAN_FS, TRAIL_MAX } from './shaders/ocean.js';
import { BOAT_VS, BOAT_FS } from './shaders/boat.js';
import { perspective, lookAt, multiply, normalize } from './math.js';
import { SWELL_DIR } from './world.js';

const FIELD_TEX = 1024;      // résolution de la carte de relief
const FIELD_SPAN = 440;      // côté couvert, en mètres
const FIELD_SLACK = 60;      // dérive tolérée avant recentrage
const BAKE_STRIPS = 4;       // recuit étalé pour éviter le à-coup

export const VIEW_HEIGHT = 70;          // hauteur visible au niveau de la mer (m)
export const TILT = 20 * Math.PI / 180; // inclinaison depuis la verticale
const FOVY = 35 * Math.PI / 180;

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 indisponible sur ce navigateur.');
    this.gl = gl;
    this.canvas = canvas;

    this.quad = createQuad(gl);
    this.field = createProgram(gl, FIELD_VS, FIELD_FS);
    this.ocean = createProgram(gl, OCEAN_VS, OCEAN_FS);
    this.boat = createProgram(gl, BOAT_VS, BOAT_FS);

    this.targets = [createTarget(gl, FIELD_TEX), createTarget(gl, FIELD_TEX)];
    this.encode = this.targets[0].float ? [1, 0] : [1 / 128, 0.5];
    this.decode = this.targets[0].float ? [1, 0] : [128, 0.5];

    this.active = 0;
    this.activeOrigin = [0, 0];
    this.pending = null;
    this.strip = 0;

    this.sun = normalize([-0.25, 0.93, -0.27]);
    this.trailBuf = new Float32Array(TRAIL_MAX * 4);
    this.view = new Float32Array(16);
    this.proj = new Float32Array(16);
    this.viewProj = new Float32Array(16);
  }

  /** Coin monde de la fenêtre de champ, aligné sur la grille de texels. */
  originFor(cx, cz) {
    const texel = FIELD_SPAN / FIELD_TEX;
    return [
      Math.round((cx - FIELD_SPAN / 2) / texel) * texel,
      Math.round((cz - FIELD_SPAN / 2) / texel) * texel,
    ];
  }

  bakeStrips(target, origin, from, count) {
    const gl = this.gl;
    const h = FIELD_TEX / BAKE_STRIPS;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.useProgram(this.field.program);
    gl.bindVertexArray(this.quad);
    gl.uniform2f(this.field.u.uOrigin, origin[0], origin[1]);
    gl.uniform1f(this.field.u.uSize, FIELD_SPAN);
    gl.uniform1f(this.field.u.uTexSize, FIELD_TEX);
    gl.uniform2f(this.field.u.uEncode, this.encode[0], this.encode[1]);
    for (let i = 0; i < count; i++) {
      gl.viewport(0, (from + i) * h, FIELD_TEX, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Maintient la carte de relief centrée sur la caméra, un ruban par image. */
  updateField(cx, cz) {
    if (this.pending) {
      this.bakeStrips(this.targets[1 - this.active], this.pending, this.strip, 1);
      if (++this.strip >= BAKE_STRIPS) {
        this.active = 1 - this.active;
        this.activeOrigin = this.pending;
        this.pending = null;
      }
      return;
    }
    const cxo = this.activeOrigin[0] + FIELD_SPAN / 2;
    const czo = this.activeOrigin[1] + FIELD_SPAN / 2;
    if (Math.hypot(cx - cxo, cz - czo) > FIELD_SLACK) {
      this.pending = this.originFor(cx, cz);
      this.strip = 0;
    }
  }

  bakeNow(cx, cz) {
    this.activeOrigin = this.originFor(cx, cz);
    this.bakeStrips(this.targets[this.active], this.activeOrigin, 0, BAKE_STRIPS);
  }

  camera(cx, cz) {
    const dist = VIEW_HEIGHT / (2 * Math.tan(FOVY / 2));
    return {
      eye: [cx, dist * Math.cos(TILT), cz + dist * Math.sin(TILT)],
      target: [cx, 0, cz],
      dist,
    };
  }

  render(state) {
    const gl = this.gl;
    const { boat, cam, wind, time } = state;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;

    this.updateField(cam.x, cam.z);

    const c = this.camera(cam.x, cam.z);
    const basis = lookAt(this.view, c.eye, c.target, [0, 1, 0]);
    perspective(this.proj, FOVY, W / H, 1, c.dist * 4);
    multiply(this.viewProj, this.proj, this.view);

    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);

    // --- Océan
    const o = this.ocean;
    gl.useProgram(o.program);
    gl.bindVertexArray(this.quad);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.targets[this.active].tex);
    gl.uniform1i(o.u.uField, 0);
    gl.uniform2f(o.u.uRes, W, H);
    gl.uniform1f(o.u.uTime, time);
    gl.uniform3fv(o.u.uCamPos, c.eye);
    gl.uniform3fv(o.u.uCamFwd, basis.fwd);
    gl.uniform3fv(o.u.uCamRight, basis.right);
    gl.uniform3fv(o.u.uCamUp, basis.up);
    gl.uniform1f(o.u.uTanHalf, Math.tan(FOVY / 2));
    gl.uniform2fv(o.u.uFieldOrigin, this.activeOrigin);
    gl.uniform1f(o.u.uFieldSize, FIELD_SPAN);
    gl.uniform1f(o.u.uFieldTexel, FIELD_SPAN / FIELD_TEX);
    gl.uniform2fv(o.u.uDecode, this.decode);
    gl.uniform3fv(o.u.uSunDir, this.sun);
    gl.uniform1f(o.u.uSwellDir, SWELL_DIR);
    gl.uniform2f(o.u.uBoatPos, boat.x, boat.z);
    gl.uniform2fv(o.u.uBoatFwd, boat.fwd);
    const n = boat.packTrail(this.trailBuf, time);
    gl.uniform4fv(o.u.uTrail, this.trailBuf);
    gl.uniform1i(o.u.uTrailCount, n);
    gl.uniform1f(o.u.uWake, Math.min(1, boat.speed / 2.6));
    gl.uniform1f(o.u.uViewRange, VIEW_HEIGHT * 2.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // --- Voilier (alpha prémultiplié)
    const b = this.boat;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(b.program);

    const cr = Math.cos(boat.roll), sr = Math.sin(boat.roll);
    const cp = Math.cos(boat.pitch), sp = Math.sin(boat.pitch);
    const [fx, fz] = boat.fwd, [rx, rz] = boat.right;

    gl.uniformMatrix4fv(b.u.uViewProj, false, this.viewProj);
    gl.uniform3f(b.u.uOrigin, boat.x, 0.40 + boat.surge, boat.z);
    gl.uniform3f(b.u.uRight, rx * cr, sr, rz * cr);
    gl.uniform3f(b.u.uFwd, fx * cp, sp, fz * cp);
    gl.uniform2f(b.u.uHalf, 4.2, 4.6);
    gl.uniform1f(b.u.uSheet, boat.sheet);
    gl.uniform3fv(b.u.uSunDir, this.sun);
    gl.uniform1f(b.u.uHeel, boat.roll);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
