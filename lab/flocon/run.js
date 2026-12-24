// Une croissance complète : calculée à l'avance par petites tranches, puis rejouée à volonté.
import {Gel, Vapeur, vapeurParams} from './engine.js?v=1';
export const RAYON = {gel: 88, vapeur: 160};
const LIMITE = 30000, REPERE = 4;

export class Run {
  constructor(s, R = RAYON[s.mode]) {
    this.mode = s.mode; this.R = R;
    this.p = s.mode === 'gel' ? {rule: s.rule.slice()} : vapeurParams(s);
    const make = () => s.mode === 'gel' ? new Gel(this.p, R) : new Vapeur(this.p, R);
    this.lead = make(); this.view = make();
    this.at = [0];                               // at[r] = pas où le flocon atteint le rayon r
    this.marks = [this.lead.save()];
    this.ready = false;
  }
  get max() { return this.at.length - 1; }       // plus grand rayon connu
  work(ms) {
    const end = performance.now() + ms, s = this.lead;
    while (!this.ready && performance.now() < end) for (let k = 0; k < 8 && !this.ready; k++) {
      s.advance();
      while (s.r > this.max) this.at.push(s.step);
      if (s.r - this.marks[this.marks.length - 1].r >= REPERE) this.marks.push(s.save());
      if (s.done || s.step >= LIMITE) this.ready = true;
    }
    return this.ready;
  }
  stepAt(r) { r = Math.max(0, Math.min(this.max, r)); const i = Math.floor(r), a = this.at[i], b = this.at[i + 1] ?? a; return Math.floor(a + (b - a) * (r - i) + 1e-6); }
  radiusAt(t) {
    const A = this.at; let lo = 0, hi = A.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (A[m] <= t) lo = m; else hi = m - 1; }
    return lo + (lo < A.length - 1 ? (t - A[lo]) / (A[lo + 1] - A[lo]) : 0);
  }
  goto(step) {
    const v = this.view; if (v.step === step) return false;
    let best = null; for (const m of this.marks) if (m.step <= step) best = m; else break;
    if (step < v.step || best.step > v.step) v.load(best);
    while (v.step < step && !v.done) v.advance();
    return true;
  }
}
