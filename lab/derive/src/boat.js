import { seabed, waveHeight, waveSlope, SWELL_DIR } from './world.js';
import { clamp, damp, wrapAngle } from './math.js';
import { TRAIL_MAX } from './shaders/ocean.js';

const MAX_SPEED = 5.4;      // m/s ≈ 10,5 nœuds
const DRAFT = 1.15;         // tirant d'eau (m)
const TRAIL_LIFE = 4.2;     // s
const TRAIL_STEP = 1.5;     // m entre deux bouffées d'écume

export class Boat {
  constructor(x = 0, z = 0) {
    this.x = x;
    this.z = z;
    this.heading = 0;              // 0 = cap au nord (−Z)
    this.speed = 0;
    this.vx = 0;
    this.vz = 0;
    this.turnRate = 0;
    this.trim = 0.55;              // réglage de voile 0..1
    this.sheet = 0.4;              // angle d'écoute affiché
    this.aground = 0;              // 0..1, intensité du talonnage
    this.trail = [];
    this._lastPuff = [x, z];
  }

  get fwd() { return [Math.sin(this.heading), -Math.cos(this.heading)]; }
  get right() { return [Math.cos(this.heading), Math.sin(this.heading)]; }

  /** Efficacité de la voilure selon l'angle au vent (0 = vent debout). */
  static drive(phi) {
    const gate = smoothstep(0.60, 1.15, phi);          // ~34° → 66°
    return Math.max(0.22, gate * (0.55 + 0.45 * Math.sin(phi)));
  }

  update(dt, input, wind, time) {
    // --- Réglages joueur
    this.trim = clamp(this.trim + input.trim * dt * 0.8, 0, 1);

    // --- Vent
    const wx = Math.cos(wind.dir), wz = Math.sin(wind.dir);   // sens de propagation
    const [fx, fz] = this.fwd;
    const phi = Math.acos(clamp(-(fx * wx + fz * wz), -1, 1)); // angle au lit du vent
    const drive = Boat.drive(phi);

    // Bordage : la bôme s'ouvre à ~φ/2, sous le vent.
    const [rx, rz] = this.right;
    const lateral = -(wx * rx + wz * rz);                      // >0 : vent de tribord
    const targetSheet = -Math.sign(lateral || 1) * clamp(phi * 0.5, 0.16, 1.45);
    this.sheet = damp(this.sheet, targetSheet, 3.0, dt);

    // --- Vitesse
    const target = MAX_SPEED * this.trim * drive * wind.strength;
    const rate = target > this.speed ? 0.42 : 0.75;
    this.speed = damp(this.speed, target, rate, dt);

    // --- Barre : un voilier ne tourne bien qu'avec de l'erre.
    const auth = 0.30 + 0.70 * clamp(this.speed / 2.5, 0, 1);
    this.turnRate = damp(this.turnRate, input.turn * 0.85 * auth, 5.0, dt);
    this.heading = wrapAngle(this.heading + this.turnRate * dt);

    // --- Inertie latérale : la coque glisse un peu dans les virements.
    this.vx = damp(this.vx, fx * this.speed, 1.6, dt);
    this.vz = damp(this.vz, fz * this.speed, 1.6, dt);

    // --- Hauts-fonds : répulsion douce plutôt qu'un mur.
    const depth = -seabed(this.x, this.z);
    const clearance = depth - DRAFT;
    if (clearance < 1.6) {
      const e = 1.2;
      const gx = (seabed(this.x + e, this.z) - seabed(this.x - e, this.z)) / (2 * e);
      const gz = (seabed(this.x, this.z + e) - seabed(this.x, this.z - e)) / (2 * e);
      const push = clamp((1.6 - clearance) / 1.6, 0, 1);
      this.vx -= gx * push * 26 * dt;
      this.vz -= gz * push * 26 * dt;
      this.speed *= 1 - Math.min(0.9, push * 2.2 * dt);
      this.aground = damp(this.aground, clearance < 0.15 ? 1 : 0, 4, dt);
    } else {
      this.aground = damp(this.aground, 0, 3, dt);
    }

    this.x += this.vx * dt;
    this.z += this.vz * dt;

    this.updateTrail(time);

    // --- Assiette imposée par la houle + gîte due au vent traversier.
    this.surge = waveHeight(this.x, this.z, time, SWELL_DIR);
    const [sx, sz] = waveSlope(this.x, this.z, time, SWELL_DIR);
    const heelWind = -Math.sign(this.sheet) * drive * this.trim * wind.strength * 0.34;
    this.roll = clamp(sx * this.right[0] + sz * this.right[1], -0.35, 0.35) + heelWind;
    this.pitch = clamp(sx * fx + sz * fz, -0.3, 0.3);
    this.speedKnots = Math.hypot(this.vx, this.vz) * 1.94384;
    this.clearance = clearance;
    this.windAngle = phi;
  }

  updateTrail(time) {
    const dx = this.x - this._lastPuff[0], dz = this.z - this._lastPuff[1];
    if (dx * dx + dz * dz > TRAIL_STEP * TRAIL_STEP && this.speed > 0.35) {
      this.trail.push({ x: this.x, z: this.z, born: time, s: clamp(this.speed / 4, 0.25, 1) });
      this._lastPuff = [this.x, this.z];
      if (this.trail.length > TRAIL_MAX) this.trail.shift();
    }
    while (this.trail.length && (time - this.trail[0].born) / TRAIL_LIFE >= 1) {
      this.trail.shift();
    }
  }

  /** Remplit le tableau vec4 attendu par le shader océan. */
  packTrail(out, time) {
    let n = 0;
    for (const p of this.trail) {
      const age = (time - p.born) / TRAIL_LIFE;
      out[n * 4 + 0] = p.x;
      out[n * 4 + 1] = p.z;
      out[n * 4 + 2] = age;
      out[n * 4 + 3] = (1.1 + age * 3.4) * p.s + 0.5;
      n++;
    }
    return n;
  }
}

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
