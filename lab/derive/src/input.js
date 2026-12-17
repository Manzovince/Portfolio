import { clamp, wrapAngle } from './math.js';

const TURN_KEYS = { ArrowLeft: -1, KeyA: -1, KeyQ: -1, ArrowRight: 1, KeyD: 1 };
const TRIM_KEYS = { ArrowUp: 1, KeyW: 1, KeyZ: 1, ArrowDown: -1, KeyS: -1 };

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pointer = { active: false, x: 0, y: 0 };
    this.anyInput = false;

    addEventListener('keydown', (e) => {
      if (e.code in TURN_KEYS || e.code in TRIM_KEYS) e.preventDefault();
      this.keys.add(e.code);
      this.anyInput = true;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    const set = (e, active) => {
      const r = canvas.getBoundingClientRect();
      this.pointer.x = e.clientX - r.left;
      this.pointer.y = e.clientY - r.top;
      this.pointer.active = active;
      if (active) this.anyInput = true;
    };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      set(e, true);
    });
    canvas.addEventListener('pointermove', (e) => set(e, this.pointer.active));
    for (const ev of ['pointerup', 'pointercancel']) {
      canvas.addEventListener(ev, (e) => set(e, false));
    }
  }

  axis(map) {
    let v = 0;
    for (const code of this.keys) if (code in map) v += map[code];
    return clamp(v, -1, 1);
  }

  /** Commandes normalisées : barre et réglage de voilure. */
  compute(heading, canvas) {
    let turn = this.axis(TURN_KEYS);
    let trim = this.axis(TRIM_KEYS);

    if (this.pointer.active) {
      const cx = canvas.clientWidth / 2;
      const cy = canvas.clientHeight / 2;
      const dx = this.pointer.x - cx;
      const dy = this.pointer.y - cy;
      if (Math.hypot(dx, dy) > 24) {
        // Écran : +x = est, +y = sud (+Z). Cap voulu depuis ce vecteur.
        const desired = Math.atan2(dx, -dy);
        turn = clamp(wrapAngle(desired - heading) * 1.8, -1, 1);
      }
      if (trim === 0) trim = 0.5;   // à la souris, on borde progressivement
    }

    return { turn, trim };
  }
}
