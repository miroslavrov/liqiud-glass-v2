import { Spring, springFromResponse } from '../core/spring.js';

// Press / drag response tuned frame by frame against iOS 27 (reference/shots/button-press.mp4):
// a held glass button grows ~1.2x in ~0.3 s together with its content, follows the finger
// by only a couple of points, and on release springs back with ~5% undershoot.
// Velocity stretch is kept tiny; pull() adds rubber-band lean when dragged past an edge.
// content: true moves/scales the whole element (label, icons) instead of only the glass.
// inertia (slider/toggle knob, out/stop/slider.mp4): when the knob itself speeds up or stops (finger
// stop or end of track), the lens stretches/squashes along the motion with the leading edge kept in
// place, peaking ~0.2 s later: e.g. a 200 pt/s stop gives -5.2% width / +5.3% height, rebound +0.7%.
export class Jelly {
  constructor(glass, o = {}) {
    this.glass = glass;
    this.o = { response: 0.3, damping: 0.7, stretch: 0.00012, maxStretch: 0.06, lag: 0.002, maxLag: 2, pullMax: 4, pullShift: 0.5, pullStretch: 0.3, content: false, inertia: null, pop: null, ...o };
    this.popY = 1;
    this.ss = 0;
    this.sdx = 0;
    this._pop = null;
    const wobble = springFromResponse(this.o.response, this.o.damping);
    const firm = springFromResponse(0.3, 0.7);
    this.sx = new Spring(1, wobble);
    this.sy = new Spring(1, wobble);
    this.x = new Spring(0, wobble);
    this.y = new Spring(0, wobble);
    this.scale = new Spring(1, firm);
    this.opacity = new Spring(glass.options.opacity ?? 1, firm);
    this.glow = new Spring(0, springFromResponse(0.25, 1));
    this._pull = { x: 0, y: 0 };
    // strain along the knob's own motion: impulse-driven damped spring (no target), per iOS frames
    this.strain = { s: 0, v: 0, dir: 1, pos: null, vel: 0, t: 0 };
    this._touch = null;
    this.vx = 0;
    this.vy = 0;
    this._last = null;
    this._stop = null;
  }

  configure(o) {
    Object.assign(this.o, o);
    const w = springFromResponse(this.o.response, this.o.damping);
    for (const s of [this.sx, this.sy, this.x, this.y]) Object.assign(s, w);
  }

  // Feed pointer positions (css px) while dragging.
  track(px, py, t = performance.now()) {
    const l = this._last;
    if (l && t > l.t) {
      const dt = Math.max((t - l.t) / 1000, 1 / 240);
      const k = Math.min(1, dt * 30);
      this.vx += ((px - l.x) / dt - this.vx) * k;
      this.vy += ((py - l.y) / dt - this.vy) * k;
    }
    this._last = { x: px, y: py, t };
    this._fresh = true;
    this.kick();
  }

  release() {
    this._last = null;
    this._pop = null;
    this._held = false;
    this._moving = false;
    this._pull = { x: 0, y: 0 };
    this.glow.target = 0;
    this.kick();
  }

  // Feed the knob's actual (clamped) position in css px; velocity changes kick the strain spring.
  follow(x, t = performance.now()) {
    const st = this.strain;
    if (st.pos != null && t > st.t) {
      const dt = Math.max((t - st.t) / 1000, 1 / 240);
      const v = (x - st.pos) / dt;
      const vs = st.vel + (v - st.vel) * Math.min(1, dt * 40);
      if (Math.abs(vs) > 20) st.dir = Math.sign(vs);
      st.v += (this.o.inertia?.k ?? 0) * (vs - st.vel) * st.dir;
      st.vel = vs;
    }
    st.pos = x;
    st.t = t;
    this.kick();
  }

  // Offset of the finger from where the press started (css px).
  pull(dx, dy) {
    const m = this.o.pullMax;
    if (!(m > 0)) {
      this._pull = { x: 0, y: 0 };
      this.kick();
      return;
    }
    const rb = (d) => Math.sign(d) * m * (1 - 1 / ((Math.abs(d) * 0.55) / m + 1));
    this._pull = { x: rb(dx), y: rb(dy) };
    this.kick();
  }

  // Light the glass under a client-space point while pressed.
  touch(px, py, on = true) {
    this._touch = { x: px, y: py };
    this.glow.target = on ? 1 : 0;
    this.kick();
  }

  // `aspect` > 1 grows the pressed shape more vertically (iOS tab lens: x1.22 wide, x1.33 tall).
  press(scale = 1, opacity, aspect = 1) {
    this._aspect = scale > 1 ? aspect : 1;
    // iOS: grows critically-ish (~0.3 s), springs back underdamped (~24% of the step undershoot)
    const ps = this.o.press;
    if (ps && scale > 1 && scale >= this.scale.target) {
      // o.press: { response, damping, v0 (step fractions / s at touch-down), snap (opacity jumps) }
      Object.assign(this.scale, springFromResponse(ps.response, ps.damping));
      this.scale.velocity = ps.v0 * (scale - this.scale.value);
      if (ps.snap && opacity != null) this.opacity.set(opacity);
    } else Object.assign(this.scale, scale >= this.scale.target ? springFromResponse(0.35, 0.85) : springFromResponse(0.4, 0.41));
    this.scale.target = scale;
    if (opacity != null) this.opacity.target = opacity;
    this._pop = scale > 1 && this.o.pop ? { t0: performance.now() + this.o.pop.delay * 1000, amp: this.o.pop.amp } : null;
    this._held = scale > 1;
    this.kick();
  }

  // Throw an impulse into the springs (e.g. when a selection jumps).
  impulse(vx, vy = 0) {
    this.sx.velocity += Math.abs(vx) * this.o.stretch * 3;
    this.sy.velocity -= Math.abs(vx) * this.o.stretch * 1.5;
    this.x.velocity -= vx * this.o.lag * 3;
    this.y.velocity -= vy * this.o.lag * 3;
    this.kick();
  }

  kick() {
    if (this._stop) return;
    this._stop = this.glass.animate((dt) => this._step(dt));
  }

  _step(dt) {
    const o = this.o;
    if (!this._fresh) {
      const d = Math.exp(-dt * 14);
      this.vx *= d;
      this.vy *= d;
    }
    this._fresh = false;
    const sp = Math.hypot(this.vx, this.vy);
    const s = Math.min(sp * o.stretch, o.maxStretch);
    const ax = sp > 1e-3 ? Math.abs(this.vx) / sp : 1;
    const ay = 1 - ax;
    const el = this.glass.el;
    const pw = Math.abs(this._pull.x) / Math.max(el.offsetWidth, 1) * o.pullStretch;
    const ph = Math.abs(this._pull.y) / Math.max(el.offsetHeight, 1) * o.pullStretch;
    const pc = o.pullCross ?? 0.5;
    this.sx.target = 1 + s * ax - s * 0.5 * ay + pw - ph * pc;
    this.sy.target = (1 + s * ay - s * 0.5 * ax + ph - pw * pc) * (this._aspect || 1);
    const clampLag = (v) => Math.max(-o.maxLag, Math.min(o.maxLag, -v * o.lag));
    this.x.target = clampLag(this.vx) + this._pull.x * o.pullShift;
    this.y.target = clampLag(this.vy) + this._pull.y * o.pullShift;
    for (const k of ['sx', 'sy', 'x', 'y', 'scale', 'opacity', 'glow']) this[k].step(dt);
    const st = this.strain, In = o.inertia;
    if (In) {
      // knob stopped receiving positions: treat as standing still
      if (performance.now() - st.t > 50 && st.vel !== 0) { st.v -= In.k * st.vel * st.dir; st.vel = 0; }
      const om = (2 * Math.PI) / In.period;
      let h = Math.min(dt, 0.064);
      while (h > 0) {
        const q = Math.min(h, 1 / 240);
        st.v += (-om * om * st.s - 2 * In.zeta * om * st.v) * q;
        st.s += st.v * q;
        h -= q;
      }
      st.s = Math.max(-In.max, Math.min(In.max, st.s));
      if (Math.abs(st.s) < 1e-4 && Math.abs(st.v) < 1e-3) { st.s = 0; st.v = 0; }
    }
    const ss = In ? st.s : 0;
    // tab lens pop (out/stop/tab2.mp4): after press, and again once a drag comes to rest
    const P = o.pop;
    if (P && this._held) {
      if (sp > 150) this._moving = true;
      else if (this._moving && sp < 20) { this._moving = false; this._pop = { t0: performance.now() + P.stopDelay * 1000, amp: P.stopAmp }; }
    }
    let py = 1;
    if (P && this._pop) {
      const tau = (performance.now() - this._pop.t0) / 1000;
      const sm = (u) => u * u * (3 - 2 * u);
      if (tau >= P.rise + P.fall) this._pop = null;
      else if (tau > 0) py = 1 + this._pop.amp * (tau < P.rise ? sm(tau / P.rise) : 1 - sm((tau - P.rise) / P.fall));
    }
    this.popY = py;
    if (this._touch) this.glass.setTouch(this._touch.x, this._touch.y, Math.max(0, this.glow.value));
    this.glass.options.opacity = Math.max(0, Math.min(1, this.opacity.value));
    if (o.content) {
      const sc = this.scale.value;
      el.style.transform = `translate(${this.x.value}px,${this.y.value}px) scale(${this.sx.value * sc},${this.sy.value * sc * py})`;
      this.glass.setDeform({ sx: 1, sy: 1, x: 0, y: 0, scale: 1 });
    } else {
      const w = el.offsetWidth * this.scale.value * this.sx.value;
      this.ss = ss; this.sdx = -st.dir * ss * w / 2;
      this.glass.setDeform({ sx: this.sx.value * (1 + ss), sy: this.sy.value * (1 - ss) * py, x: this.x.value - st.dir * ss * w / 2, y: this.y.value, scale: this.scale.value });
    }
    this.onFrame?.(this);
    const settled = sp < 0.5 && !this._pop && (!In || (st.s === 0 && st.v === 0 && st.vel === 0)) && ['sx', 'sy', 'x', 'y', 'scale', 'opacity', 'glow'].every((k) => this[k].settled);
    if (settled) this._stop = null;
    return !settled;
  }
}
