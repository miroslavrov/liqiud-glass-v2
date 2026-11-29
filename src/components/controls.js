import { Glass } from '../glass.js';
import { Jelly } from './jelly.js';

const CSS = `
.lg-btn{position:relative;overflow:visible}
.lg-btn::after{content:"";position:absolute;inset:0;border-radius:inherit;background:rgba(255,255,255,0);transition:background .1s;pointer-events:none;z-index:1}
.lg-btn.lg-held::after{background:rgba(255,255,255,.17)}
.lg-btn.lg-prominent.lg-held::after{background:rgba(255,255,255,.32)}
.lg-btn.lg-held{color:rgba(92,92,92,.82)}
.lg-dark .lg-btn.lg-held{color:#fff}
.lg-btn{position:relative;isolation:isolate;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:48px;padding:0 20px;border:0;background:none;font:600 17px/1 -apple-system,system-ui,sans-serif;color:#1c1c1e;cursor:pointer;touch-action:none;user-select:none;-webkit-tap-highlight-color:transparent}
.lg-btn.lg-prominent{color:#fff}
.lg-dark .lg-btn{color:#fff}
.lg-slider{position:relative;height:40px;touch-action:none;user-select:none;cursor:pointer}
.lg-slider .lg-track{position:absolute;left:0;right:0;top:50%;height:6px;margin-top:-3px;border-radius:3px;background:rgba(120,120,128,.2);overflow:hidden}
.lg-slider .lg-fill{position:absolute;left:0;top:0;bottom:0;background:#0088ff;border-radius:3px}
.lg-knob{position:absolute;top:50%;width:38px;height:24px;margin:-12px 0 0 -19px;isolation:isolate}
.lg-knob::before{content:"";position:absolute;inset:0;border-radius:12px;background:#fff;box-shadow:0 0.5px 4px rgba(0,0,0,.12),0 6px 13px rgba(0,0,0,.12);transition:opacity .18s,transform .3s cubic-bezier(.3,1.4,.5,1)}
.lg-knob.lg-on::before{opacity:0;transform:scale(1.55)}
.lg-lens{position:absolute;inset:1.5px;border-radius:999px;overflow:hidden;opacity:0;pointer-events:none}
.lg-lens-in{position:absolute;left:0;top:0;width:100%;height:100%}
.lg-lens-in>div{position:absolute}
.lg-toggle{position:relative;width:64px;height:28px;border-radius:14px;background:rgba(120,120,128,.16);touch-action:none;user-select:none;cursor:pointer;transition:background .25s}
.lg-toggle.lg-checked{background:#34c759}
.lg-toggle .lg-knob{left:21px}
.lg-seg{position:relative;display:flex;height:28px;padding:2px;border-radius:16px;background:rgba(120,120,128,.12);touch-action:none;user-select:none;font:500 14px/1 -apple-system,system-ui,sans-serif}
.lg-seg button{flex:1;position:relative;z-index:1;border:0;background:none;font:inherit;color:inherit;cursor:pointer}
.lg-seg .lg-pill{position:absolute;top:2px;bottom:2px;left:2px;isolation:isolate}
.lg-seg .lg-pill::before{content:"";position:absolute;inset:0;border-radius:14px;background:#fff;box-shadow:0 3px 8px rgba(0,0,0,.12);transition:opacity .18s}
.lg-seg .lg-pill.lg-on::before{opacity:0}
.lg-dark .lg-seg .lg-pill::before{background:rgba(255,255,255,.28)}
.lg-dark .lg-seg button{color:#fff}
.lg-dark .lg-stepper{background:rgba(255,255,255,.08)}
.lg-dark .lg-toggle{background:rgba(255,255,255,.28)}
.lg-dark .lg-toggle.lg-checked{background:#30d158}
.lg-dark .lg-slider .lg-fill,.lg-dark .lg-progress>div{background:#0091ff}

.lg-tabbar{box-sizing:border-box;position:relative;isolation:isolate;display:flex;height:62px;padding:4px 10.5px;touch-action:none;user-select:none;font:500 10px/1 -apple-system,system-ui,sans-serif}
.lg-tabbar button{flex:1;position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding-top:8px;gap:3px;border:0;background:none;font:inherit;color:#1c1c1e;cursor:pointer}
.lg-dark .lg-tabbar button{color:#fff}
.lg-tabbar button.lg-sel{color:#0088ff}
.lg-tabbar .lg-tabpill{position:absolute;top:4px;bottom:4px;left:10.5px;border-radius:27px;background:none;isolation:isolate}
.lg-stepper{position:relative;isolation:isolate;display:flex;width:94px;height:29px;border-radius:14.5px;overflow:hidden;background:rgba(120,120,128,.16);touch-action:none;user-select:none;font:500 19px/1 -apple-system,system-ui,sans-serif;color:#1c1c1e}
.lg-stepper button{flex:1;position:relative;z-index:1;border:0;background:none;font:inherit;color:inherit;cursor:pointer;padding:0 0 2px;-webkit-tap-highlight-color:transparent}
.lg-stepper button+button{border-left:1px solid rgba(120,120,128,.22)}
.lg-stepper button:active{opacity:.55}
.lg-dark .lg-stepper{color:#fff}
.lg-progress{position:relative;height:4px;border-radius:2px;background:rgba(120,120,128,.18);overflow:hidden}
.lg-progress>div{position:absolute;left:0;top:0;bottom:0;border-radius:inherit;background:#0088ff}
`;
let styled = false;
function style() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.append(s);
}
const el = (tag, cls, parent) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent?.append(e);
  return e;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));


// Tears down what a control added to its host node: glasses, observers, children.
function teardown(node, inst, glasses) {
  for (const g of glasses) g?.destroy?.();
  for (const c of [...node.childNodes]) if (!inst._orig.has(c)) c.remove();
  node.classList.remove(...(inst._cls || []));
}
function snapshot(node, cls) {
  return { _orig: new Set(node.childNodes), _cls: cls };
}
// (teardown reads _orig/_cls off the snapshot object)

// Shared press/drag plumbing: pointer capture + jelly feed.
function drag(target, { down, move, up }) {
  let id = null;
  target.addEventListener('pointerdown', (e) => {
    if (id != null) return;
    id = e.pointerId;
    try { target.setPointerCapture(id); } catch {}
    down?.(e);
  });
  target.addEventListener('pointermove', (e) => e.pointerId === id && move?.(e));
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    up?.(e);
  };
  target.addEventListener('pointerup', end);
  target.addEventListener('pointercancel', end);
}

// Glass knob used by sliders and toggles: white pill at rest, lens while held.
// Measured on iOS 27 slider/toggle recordings: white knob gone in one frame,
// lens peaking at ~0.1 s; knob stop inertia -5.2%/+5.3% strain at ~0.2 s.
const KNOB_PRESS = { response: 0.3, damping: 0.75, v0: 25, snap: true };
const KNOB_INERTIA = { k: 0.003, period: 1.08, zeta: 0.6, max: 0.08 };
function knob(parent, opts) {
  const k = el('div', 'lg-knob', parent);
  const g = new Glass(k, { variant: 'knob', radius: 'capsule', opacity: 0, overflow: 30, magnify: opts.magnify ?? 1.22, ...opts.glass });
  const j = new Jelly(g, { press: KNOB_PRESS, inertia: KNOB_INERTIA, stretch: 0, pullMax: 0, ...opts.jelly });
  // Magnified copy of whatever sits under the knob (track, fill) shown through the lens.
  const lens = el('div', 'lg-lens', k);
  const inner = el('div', 'lg-lens-in', lens);
  const mag = opts.magnify ?? 1.22;
  j.onFrame = () => {
    const sx = j.sx.value * j.scale.value * (1 + j.ss), sy = j.sy.value * j.scale.value * (1 - j.ss);
    lens.style.transform = `translate(${j.x.value + j.sdx}px,${j.y.value}px) scale(${sx},${sy})`;
    lens.style.opacity = (j.opacity.value * 0.9).toFixed(3);
    inner.style.transform = `scale(${mag / sx},${mag / sy})`;
  };
  return { k, g, j, inner, on(v) { k.classList.toggle('lg-on', v); j.press(v ? 1.55 : 1, v ? 1 : 0); } };
}
// Lay out lens content: rects are in parent coords, converted to knob-local ones.
function lensLayer(kn, rects, kx, ky) {
  const kids = kn.inner.children;
  rects.forEach((r, i) => {
    const d = kids[i] || el('div', '', kn.inner);
    Object.assign(d.style, { left: `${r.x - kx - 1.5}px`, top: `${r.y - ky - 1.5}px`, width: `${r.w}px`, height: `${r.h}px`, borderRadius: `${r.r}px`, background: r.c });
  });
}

export class GlassButton {
  constructor(node, o = {}) {
    style();
    this.el = node;
    node.classList.add('lg-btn');
    if (o.tint) node.classList.add('lg-prominent');
    this.glass = new Glass(node, { variant: 'small', radius: 'capsule', overflow: 24, ...o });
    const bw = node.offsetWidth || 82;
    this.jelly = new Jelly(this.glass, { maxLag: 6, pullMax: 1e4, pullShift: 0.057 * bw / 82, pullStretch: 0.0207 * (bw / 82) ** 1.4, pullCross: 1.9, ...o.jelly });
    let sx = 0, sy = 0;
    drag(node, {
      down: (e) => {
        sx = e.clientX; sy = e.clientY;
        node.classList.add('lg-held');
        if (o.tint && o.pressScale == null) this.jelly.press(1.184, 1, 0.974);
        else this.jelly.press(o.pressScale ?? (1 + 16.5 / bw));
        this.jelly.track(e.clientX, e.clientY);
        this.jelly.touch(e.clientX, e.clientY);
      },
      move: (e) => {
        this.jelly.track(e.clientX, e.clientY);
        this.jelly.touch(e.clientX, e.clientY);
        this.jelly.pull(e.clientX - sx, e.clientY - sy);
      },
      up: () => { node.classList.remove('lg-held'); this.jelly.release(); this.jelly.press(1); },
    });
  }
  destroy() { this.glass.destroy(); }
}

export class GlassSlider {
  constructor(node, o = {}) {
    style();
    this._snap = snapshot(node, ['lg-slider']);
    this.o = { min: 0, max: 1, step: 0, ...o, value: o.value ?? 0.5 };
    this.el = node;
    node.classList.add('lg-slider');
    node.setAttribute('role', 'slider');
    node.tabIndex = 0;
    const track = el('div', 'lg-track', node);
    this.fill = el('div', 'lg-fill', track);
    this.knob = knob(node, o);
    this.value = this.o.value;
    let grab = 0;
    drag(node, {
      down: (e) => {
        const r = this._ratioAt(e.clientX);
        const cur = this._ratio();
        grab = Math.abs(r - cur) * node.clientWidth < 24 ? r - cur : 0;
        this.knob.on(true);
        this._setRatio(r - grab, true);
        this.knob.j.track(e.clientX, e.clientY);
      },
      move: (e) => {
        this.knob.j.track(e.clientX, e.clientY);
        const r = this._ratioAt(e.clientX) - grab;
        this._setRatio(r, true);
        const over = (r < 0 ? r : r > 1 ? r - 1 : 0) * (node.clientWidth - 38);
        this.knob.j.pull(over, 0);
      },
      up: () => { this.knob.j.release(); this.knob.on(false); },
    });
    node.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
      if (d) { e.preventDefault(); this._setRatio(this._ratio() + d * 0.05, true); }
    });
    this._ro = new ResizeObserver(() => this._layout());
    this._ro.observe(node);
    this._layout();
  }
  destroy() { this._ro.disconnect(); teardown(this.el, this._snap, [this.knob.g]); }
  _ratioAt(x) {
    const r = this.el.getBoundingClientRect();
    return (x - r.left - 19) / Math.max(r.width - 38, 1);
  }
  _ratio() { return (this.value - this.o.min) / (this.o.max - this.o.min); }
  _setRatio(r, emit) {
    r = clamp(r, 0, 1);
    let v = this.o.min + r * (this.o.max - this.o.min);
    if (this.o.step) v = Math.round(v / this.o.step) * this.o.step;
    this.value = v;
    this._layout();
    this.el.setAttribute('aria-valuenow', v);
    if (emit) this.o.onInput?.(v);
  }
  set(v) { this.value = v; this._layout(); }
  _layout() {
    const w = this.el.clientWidth - 38;
    const x = 19 + this._ratio() * w;
    this.knob.k.style.left = `${x}px`;
    this.fill.style.width = `${x}px`;
    this.knob.j.follow(x);
    const cy = this.el.clientHeight / 2;
    const ti = this.el.querySelector('.lg-track');
    lensLayer(this.knob, [
      { x: 0, y: cy - 3, w: this.el.clientWidth, h: 6, r: 3, c: getComputedStyle(ti).backgroundColor },
      { x: 0, y: cy - 3, w: x, h: 6, r: 3, c: getComputedStyle(this.fill).backgroundColor },
    ], x - 19, cy - 12);
    this.knob.g.invalidate();
  }
}

export class GlassToggle {
  constructor(node, o = {}) {
    style();
    this._snap = snapshot(node, ['lg-toggle']);
    this.o = o;
    this.el = node;
    node.classList.add('lg-toggle');
    node.setAttribute('role', 'switch');
    node.tabIndex = 0;
    this.knob = knob(node, o);
    this.checked = !!o.checked;
    let x0 = 0, moved = false, start = false;
    drag(node, {
      down: (e) => { x0 = e.clientX; moved = false; start = this.checked; this.knob.on(true); this.knob.j.track(e.clientX, e.clientY); },
      move: (e) => {
        this.knob.j.track(e.clientX, e.clientY);
        const dx = e.clientX - x0;
        if (Math.abs(dx) > 4) moved = true;
        if (!moved) return;
        const p = (start ? 1 : 0) + dx / 22;
        this._pos(clamp(p, 0, 1));
        this.knob.j.pull((p < 0 ? p : p > 1 ? p - 1 : 0) * 22, 0);
      },
      up: (e) => {
        this.knob.j.release();
        const p = moved ? parseFloat(node.dataset.p) > 0.5 : !this.checked;
        this.setChecked(p, true);
        setTimeout(() => this.knob.on(false), 140);
      },
    });
    node.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.setChecked(!this.checked, true); } });
    this.setChecked(this.checked);
  }
  _pos(p) {
    this.el.dataset.p = p;
    this.knob.k.style.left = `${21 + p * 22}px`;
    this.knob.j.follow(p * 22);
    this.el.classList.toggle('lg-checked', p > 0.5);
    lensLayer(this.knob, [{ x: 0, y: 0, w: 64, h: 28, r: 14, c: p > 0.5 ? '#34c759' : 'rgba(120,120,128,.16)' }], 2 + p * 22, 2);
    this.knob.g.invalidate();
  }
  setChecked(v, emit) {
    const was = this.checked;
    this.checked = v;
    this.el.setAttribute('aria-checked', v);
    this._pos(v ? 1 : 0);
    if (emit && was !== v) { this.knob.j.impulse(v ? 900 : -900); this.o.onChange?.(v); }
  }
  destroy() { teardown(this.el, this._snap, [this.knob.g]); }
}

// Shared sliding-selection logic for segmented controls and tab bars.
class Selector {
  constructor(node, o, cls, pillCls, glassOpts) {
    style();
    this._snap = snapshot(node, [cls]);
    this.o = o;
    this.el = node;
    node.classList.add(cls);
    this.buttons = (o.items || []).map((label, i) => {
      const b = el('button', '', node);
      b.innerHTML = typeof label === 'string' ? label : label.html;
      b.type = 'button';
      return b;
    });
    this.pill = el('div', pillCls, node);
    this.pill.style.zIndex = '0';
    this.pg = new Glass(this.pill, { radius: 'capsule', overflow: 24, ...glassOpts });
    this.jelly = new Jelly(this.pg, { stretch: 0.0009, inertia: { k: 0.0038, period: 1.08, zeta: 0.6, max: 0.08 }, ...o.jelly });
    this.index = o.index ?? 0;
    this.pos = this.index;
    let dragging = false;
    drag(node, {
      down: (e) => {
        dragging = this._at(e.clientX) === Math.round(this.pos);
        this._press(true);
        this._touch?.(e);
        this.jelly.track(e.clientX, e.clientY);
      },
      move: (e) => {
        this.jelly.track(e.clientX, e.clientY);
        this._touch?.(e);
        if (!dragging) return;
        const f = this._float(e.clientX), n = this.buttons.length - 1;
        this._place(clamp(f, 0, n));
        const w = (this.el.clientWidth - this._pad * 2) / this.buttons.length;
        this.jelly.pull((f < 0 ? f : f > n ? f - n : 0) * w, 0);
      },
      up: (e) => {
        this.jelly.release();
        this.select(dragging ? Math.round(this.pos) : this._at(e.clientX), true);
        this._press(false);
      },
    });
    this._ro = new ResizeObserver(() => this._place(this.pos));
    this._ro.observe(node);
    this._place(this.pos);
  }
  destroy() { this._ro.disconnect(); teardown(this.el, this._snap, [this.pg]); }
  _press() {}
  _float(x) {
    const r = this.el.getBoundingClientRect();
    const w = (r.width - this._pad * 2) / this.buttons.length;
    return (x - r.left - this._pad) / w - 0.5;
  }
  _at(x) { return clamp(Math.round(this._float(x)), 0, this.buttons.length - 1); }
  _place(p) {
    this.pos = p;
    const w = (this.el.clientWidth - this._pad * 2) / this.buttons.length;
    const extra = this._extraWidth;
    this.pill.style.width = `${w + extra}px`;
    this.pill.style.transform = `translateX(${p * w - extra / 2}px)`;
    this.jelly.follow(p * w);
    this.buttons.forEach((b, i) => b.classList.toggle('lg-sel', i === Math.round(p)));
    this.pg.invalidate();
  }
  select(i, emit) {
    const from = this.pos;
    const start = performance.now();
    const dur = 320;
    this.index = i;
    const w = (this.el.clientWidth - this._pad * 2) / this.buttons.length;
    this.jelly.impulse((i - from) * w * 6);
    const step = (t) => {
      const k = Math.min((t - start) / dur, 1);
      const e = 1 - Math.pow(1 - k, 3) * (1 - 1.6 * k * (1 - k));
      this._place(from + (i - from) * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    if (emit) this.o.onChange?.(i);
  }
}

export class GlassSegmented extends Selector {
  constructor(node, o = {}) {
    super(node, o, 'lg-seg', 'lg-pill', { variant: 'knob', opacity: 0, ...o.glass });
  }
  get _pad() { return 2; }
  get _extraWidth() { return 0; }
  _press(v) { this.pill.classList.toggle('lg-on', v); this.jelly.press(v ? 1.12 : 1, v ? 1 : 0); }
}

export class GlassTabBar extends Selector {
  constructor(node, o = {}) {
    // Create the bar material before the selection pill: direct screen-space
    // jobs are composited in construction order, and the pill must be on top.
    const bar = new Glass(node, { variant: 'small', radius: 'capsule', overflow: 20, ...o.barGlass });
    super(node, o, 'lg-tabbar', 'lg-tabpill', { variant: 'tabSelection', opacity: 1, ...o.glass });
    this.pillOpacity = this.pg.options.opacity ?? 1;
    this.bar = bar;
    this.barJelly = new Jelly(this.bar, { stretch: 0.0003, maxLag: 4, pullMax: 6 });
  }
  _touch(e) {
    this.barJelly.touch(e.clientX, e.clientY);
    const r = this.el.getBoundingClientRect();
    const out = (v, a, b) => (v < a ? v - a : v > b ? v - b : 0);
    this.barJelly.pull(out(e.clientX, r.left, r.right), out(e.clientY, r.top, r.bottom));
  }
  get _pad() { return 10.5; }
  get _extraWidth() { return 11; }
  _press(v) {
    this.pill.classList.toggle('lg-on', v);
    this.jelly.press(v ? 1.15 : 1, this.pillOpacity);
    this.barJelly?.press(v ? 1.03 : 1);
    if (!v) this.barJelly?.release();
  }
}

export class GlassStepper {
  constructor(node, o = {}) {
    style();
    this.o = { min: -Infinity, max: Infinity, step: 1, value: 0, ...o };
    this.el = node;
    node.classList.add('lg-stepper');
    node.setAttribute('role', 'spinbutton');
    node.tabIndex = 0;
    this.minus = el('button', '', node);
    this.plus = el('button', '', node);
    this.minus.type = this.plus.type = 'button';
    this.minus.textContent = '−';
    this.plus.textContent = '+';
    this.minus.setAttribute('aria-label', 'Decrease');
    this.plus.setAttribute('aria-label', 'Increase');
    const act = (dir, e) => {
      this.setValue(this.value + dir * this.o.step, true);
    };
    this.minus.addEventListener('click', (e) => act(-1, e));
    this.plus.addEventListener('click', (e) => act(1, e));
    node.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
      if (d) { e.preventDefault(); this.setValue(this.value + d * this.o.step, true); }
    });
    this.setValue(o.value ?? 0);
  }
  setValue(v, emit) {
    const next = clamp(v, this.o.min, this.o.max);
    const changed = next !== this.value;
    this.value = next;
    this.el.setAttribute('aria-valuenow', next);
    if (emit && changed) this.o.onChange?.(next);
  }
}

export class GlassProgress {
  constructor(node, o = {}) {
    style();
    this.o = { value: 0, max: 1, ...o };
    this.el = node;
    node.classList.add('lg-progress');
    node.setAttribute('role', 'progressbar');
    node.setAttribute('aria-valuemin', '0');
    node.setAttribute('aria-valuemax', this.o.max);
    this.fill = el('div', '', node);
    this.setValue(this.o.value);
  }
  setValue(v) {
    this.value = v;
    const p = clamp(v / Math.max(this.o.max, 1e-9), 0, 1);
    this.fill.style.width = `${p * 100}%`;
    this.el.setAttribute('aria-valuenow', v);
  }
}
