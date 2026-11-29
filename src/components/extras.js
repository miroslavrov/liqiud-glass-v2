import { Glass } from '../glass.js';
import { Jelly } from './jelly.js';

const CSS = `
.lg-menu{position:absolute;z-index:1000;min-width:230px;padding:6px;border-radius:22px;isolation:isolate;display:flex;flex-direction:column;font:400 16px/1.25 -apple-system,system-ui,sans-serif;color:#1c1c1e;transform-origin:top left;touch-action:none;user-select:none}
.lg-dark .lg-menu{color:#fff}
.lg-menu button{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;padding:9px 12px;border:0;border-radius:15px;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}
.lg-menu button:active,.lg-menu button.lg-hover{background:rgba(120,120,128,.14)}
.lg-menu button .lg-ico{width:20px;text-align:center;opacity:.75}
.lg-menu button>span:first-child{flex:1}
.lg-menu hr{position:relative;z-index:1;border:0;border-top:1px solid rgba(120,120,128,.22);margin:4px 10px}
.lg-ccslider{position:relative;isolation:isolate;width:76px;border-radius:24px;overflow:visible;touch-action:none;user-select:none;cursor:pointer}
.lg-ccslider .lg-ccclip{position:absolute;inset:0;border-radius:inherit;overflow:hidden;pointer-events:none;z-index:1}
.lg-ccslider .lg-ccfill{position:absolute;left:0;right:0;bottom:0;background:#fff;opacity:.95;pointer-events:none}
.lg-dark .lg-ccslider .lg-ccfill{background:rgba(255,255,255,.85)}
.lg-ccslider .lg-ccicon{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);z-index:2;font-size:19px;pointer-events:none;color:#1c1c1e;mix-blend-mode:plus-lighter}
.lg-cctile{position:relative;isolation:isolate;width:76px;height:76px;border-radius:26px;overflow:visible;touch-action:manipulation;user-select:none;cursor:pointer}
.lg-cctile .lg-ccstate{position:absolute;inset:0;border-radius:inherit;background:rgba(255,255,255,.92);opacity:0;transition:opacity .18s ease,background .18s ease;pointer-events:none;z-index:1}
.lg-cctile:not(.lg-on) .lg-ccstate{opacity:1;background:rgba(120,120,128,.22)}
.lg-dark .lg-cctile:not(.lg-on) .lg-ccstate{background:rgba(120,120,128,.32)}
.lg-cctile.lg-on .lg-ccstate{opacity:1}
.lg-cctile .lg-ccglyph2{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;z-index:2;color:#fff;pointer-events:none;transition:color .18s ease}
.lg-dark .lg-cctile .lg-ccglyph2{color:#fff}
.lg-cctile.lg-on .lg-ccglyph2{color:#1c1c1e}
.lg-cctile:not(.lg-on) .lg-ccglyph2{color:rgba(60,60,67,.85)}
.lg-dark .lg-cctile:not(.lg-on) .lg-ccglyph2{color:#fff}

.lg-ccglyph{position:absolute;left:50%;bottom:13px;transform:translateX(-50%);z-index:0;opacity:.45;font-size:19px;pointer-events:none;color:#1c1c1e}
.lg-dark .lg-ccglyph{color:#fff}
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

/**
 * Pull-down menu that grows out of a glass button and folds back into it,
 * like iOS UIButtonMenu / long-press context menus.
 * items: [{ title, icon?, destructive?, separator? }] or ['Title', '-', ...]
 */
export class GlassMenu {
  constructor(anchor, o = {}) {
    style();
    this.o = { items: [], placement: 'bottom', onSelect: null, ...o };
    this.anchor = anchor;
    this.open = false;
    this.trigger = o.trigger || 'click';
    this._click = () => { if (this.trigger === 'click') this.toggle(); };
    anchor.addEventListener('click', this._click);
    if (this.trigger === 'longpress') {
      let lp = null;
      anchor.addEventListener('pointerdown', (e) => {
        if (e.button === 2) return;
        lp = setTimeout(() => { lp = null; this.show(); }, 350);
      });
      const cancel = () => { if (lp) { clearTimeout(lp); lp = null; } };
      anchor.addEventListener('pointerup', cancel);
      anchor.addEventListener('pointermove', cancel);
      anchor.addEventListener('pointercancel', cancel);
      anchor.addEventListener('contextmenu', (e) => { e.preventDefault(); cancel(); this.show(); });
    }
    this._outside = (e) => {
      if (this.open && this.menu && !this.menu.contains(e.target) && e.target !== anchor) this.hide();
    };
    document.addEventListener('pointerdown', this._outside, true);
  }

  toggle() { this.open ? this.hide() : this.show(); }

  show() {
    if (this.open) return;
    this.open = true;
    const r = this.anchor.getBoundingClientRect();
    const menu = this.menu = el('div', 'lg-menu');
    menu.style.left = `${r.left + scrollX}px`;
    menu.style.top = `${r.bottom + scrollY + 6}px`;
    document.body.append(menu);
    for (const it of this.o.items) {
      if (it === '-' || it?.separator) { el('hr', '', menu); continue; }
      const item = typeof it === 'string' ? { title: it } : it;
      const b = el('button', '', menu);
      const t = el('span', '', b);
      t.textContent = item.title;
      if (item.icon) { const ic = el('span', 'lg-ico', b); ic.textContent = item.icon; }
      if (item.destructive) b.style.color = '#ff3b30';
      b.addEventListener('click', () => { this.o.onSelect?.(item); this.hide(); });
      b.addEventListener('pointerenter', () => b.classList.add('lg-hover'));
      b.addEventListener('pointerleave', b.classList.remove.bind(b.classList, 'lg-hover'));
    }
    this.glass = new Glass(menu, { variant: 'small', radius: 22, overflow: 24, composite: 'element', ...this.o.glass });
    // Grow out of the anchor point with a spring, like iOS.
    menu.style.transformOrigin = '8px 0px';
    const t0 = performance.now();
    const scaleFrom = Math.min(r.width / Math.max(menu.offsetWidth, 1), 0.4);
    const step = (now) => {
      if (!this.menu) return;
      const k = Math.min((now - t0) / 300, 1);
      // slight overshoot
      const e = 1 - Math.cos(k * Math.PI * 0.5);
      const over = 1 + 0.04 * Math.sin(k * Math.PI) * (1 - k);
      const s = (scaleFrom + (1 - scaleFrom) * e) * over;
      menu.style.transform = `scale(${s})`;
      menu.style.opacity = Math.min(k * 2.5, 1);
      this.glass.invalidate();
      if (k < 1) requestAnimationFrame(step);
      else menu.style.transform = '';
    };
    requestAnimationFrame(step);
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    const menu = this.menu;
    this.menu = null;
    if (!menu) return;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min((now - t0) / 160, 1);
      menu.style.opacity = 1 - k;
      menu.style.transform = `scale(${1 - 0.15 * k})`;
      if (k < 1) requestAnimationFrame(step);
      else { this.glass?.destroy(); menu.remove(); }
    };
    requestAnimationFrame(step);
  }

  destroy() {
    document.removeEventListener('pointerdown', this._outside, true);
    this.anchor.removeEventListener('click', this._click);
    this.glass?.destroy();
    this.menu?.remove();
  }
}

/**
 * Control Center style vertical slider (volume / brightness): a tall glass
 * block whose white fill rises from the bottom as you drag, with the glyph
 * composited through the fill.
 */
// Control Center connectivity tile: squircle glass tile with a glyph that
// toggles between frosted-inactive and filled-active states, like the
// Wi-Fi/Bluetooth tiles in the iOS Control Center grid.
export class GlassCCTile {
  constructor(node, o = {}) {
    style();
    this.o = { active: false, tint: null, label: '', onChange: null, ...o };
    this.el = node;
    node.classList.add('lg-cctile');
    node.setAttribute('role', 'switch');
    node.tabIndex = 0;
    node.setAttribute('aria-label', this.o.label || 'Connectivity toggle');
    this.glass = new Glass(node, { variant: 'small', radius: 26, overflow: 20, composite: 'element', ...o.glass });
    this.fill = el('div', 'lg-ccstate', node);
    this.icon = el('div', 'lg-ccglyph2', node);
    this.icon.innerHTML = this.o.icon || '';
    this.jelly = new Jelly(this.glass, { pressScale: 1, maxLag: 2, pullMax: 2.5 });
    const tap = () => this.set(!this.o.active, true);
    node.addEventListener('click', tap);
    node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); } });
    node.addEventListener('pointerdown', () => { this.jelly.press(1.06); });
    node.addEventListener('pointerup', () => { this.jelly.press(1); this.jelly.release(); });
    node.addEventListener('pointercancel', () => { this.jelly.press(1); this.jelly.release(); });
    this.set(this.o.active, false);
  }
  set(v, emit = true) {
    this.o.active = !!v;
    this.el.classList.toggle('lg-on', this.o.active);
    this.el.setAttribute('aria-checked', String(this.o.active));
    if (this.o.tint) this.fill.style.background = this.o.active ? this.o.tint : '';
    this.glass.invalidate();
    if (emit) this.o.onChange?.(this.o.active);
  }
  destroy() { this.glass.destroy(); }
}

export class GlassCCSlider {
  constructor(node, o = {}) {
    style();
    this.o = { value: 0.5, icon: '<svg width="19" height="19" viewBox="0 0 19 19" fill="currentColor"><path d="M3 6.5v6h3l4 3.5v-13L6 6.5H3zm9.5-2.2v10.4a5.4 5.4 0 000-10.4zm0-3.2v2a7.6 7.6 0 010 14.8v2a9.6 9.6 0 000-18.8z"/></svg>', height: 190, onInput: null, ...o };
    this.el = node;
    node.classList.add('lg-ccslider');
    node.style.height = `${this.o.height}px`;
    node.setAttribute('role', 'slider');
    node.setAttribute('aria-orientation', 'vertical');
    node.tabIndex = 0;
    this.glass = new Glass(node, { variant: 'small', radius: 24, overflow: 20, composite: 'element', ...o.glass });
    this.glyph = el('div', 'lg-ccglyph', node);
    this.glyph.innerHTML = this.o.icon;
    this.clip = el('div', 'lg-ccclip', node);
    this.clip.style.borderRadius = '24px';
    this.fill = el('div', 'lg-ccfill', this.clip);
    this.icon = el('div', 'lg-ccicon', node);
    this.icon.innerHTML = this.o.icon;
    this.value = this.o.value;
    let id = null;
    const set = (e, emit = true) => {
      const r = node.getBoundingClientRect();
      const p = clamp(1 - (e.clientY - r.top - 8) / (r.height - 16), 0, 1);
      this.value = p;
      this._layout();
      node.setAttribute('aria-valuenow', p.toFixed(2));
      if (emit) this.o.onInput?.(p);
    };
    node.addEventListener('pointerdown', (e) => { id = e.pointerId; try { node.setPointerCapture(id); } catch {} set(e); this._press(true); });
    node.addEventListener('pointermove', (e) => e.pointerId === id && set(e));
    const end = (e) => { if (e.pointerId === id) { id = null; this._press(false); } };
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
    node.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { e.preventDefault(); this.value = clamp(this.value + d * 0.06, 0, 1); this._layout(); this.o.onInput?.(this.value); }
    });
    this.jelly = new Jelly(this.glass, { pressScale: 1, maxLag: 2, pullMax: 3 });
    this._layout();
  }
  _press(v) { this.jelly.press(v ? 1.045 : 1); if (!v) this.jelly.release(); }
  set(v) { this.value = clamp(v, 0, 1); this._layout(); }
  _layout() {
    const h = this.el.clientHeight;
    this.fill.style.height = `${this.value * h}px`;
    // Glyph blends: white fill covers it from below, so the icon inverts
    // where the fill passes through it (plus-lighter over white reads dark).
    const fillTop = this.el.clientHeight - this.value * h;
    const iconY = this.el.clientHeight - 14 - 12;
    this.icon.style.color = fillTop < iconY ? '#1c1c1e' : '#fff';
    this.icon.style.mixBlendMode = fillTop < iconY ? 'normal' : 'plus-lighter';
    this.glass.invalidate();
  }
  destroy() { this.glass.destroy(); }
}

const SHEETCSS = `
.lg-sheet{position:fixed;left:8px;right:8px;bottom:8px;z-index:999;isolation:isolate;border-radius:28px;min-height:120px;padding:26px 18px 18px;box-sizing:border-box;touch-action:none;user-select:none;font:400 16px/1.3 -apple-system,system-ui,sans-serif;color:#1c1c1e}
.lg-dark .lg-sheet,.lg-sheet.lg-dark{color:#fff}
.lg-sheet .lg-grab{position:absolute;top:6px;left:50%;width:36px;height:5px;margin-left:-18px;border-radius:2.5px;background:rgba(120,120,128,.45);z-index:2}
.lg-sheet .lg-body{position:relative;z-index:1;padding:26px 18px 18px}
.lg-input{position:relative;isolation:isolate;display:flex;align-items:center;gap:7px;height:36px;padding:0 10px;border-radius:18px;font:400 16px/1 -apple-system,system-ui,sans-serif;color:#1c1c1e}
.lg-dark .lg-input{color:#fff}
.lg-input svg{flex:none;opacity:.55}
.lg-input input{flex:1;position:relative;z-index:1;border:0;outline:0;background:none;font:inherit;color:inherit;min-width:0}
.lg-input input::placeholder{color:rgba(60,60,67,.6)}
.lg-dark .lg-input input::placeholder{color:rgba(235,235,245,.6)}
.lg-input .lg-clear{flex:none;position:relative;z-index:1;width:16px;height:16px;border:0;border-radius:8px;background:rgba(120,120,128,.28);color:#fff;font-size:11px;line-height:16px;padding:0;cursor:pointer;display:none;text-align:center}
.lg-input .lg-clear.lg-vis{display:block}
.lg-banner{position:fixed;top:10px;left:8px;right:8px;z-index:1000;isolation:isolate;display:flex;align-items:center;gap:12px;min-height:76px;padding:12px 16px;border-radius:28px;font:400 15px/1.3 -apple-system,system-ui,sans-serif;color:#1c1c1e;touch-action:none;user-select:none}
.lg-dark .lg-banner{color:#fff}
.lg-banner .lg-bicon{width:34px;height:34px;flex:none;display:flex;align-items:center;justify-content:center;z-index:1}
.lg-banner .lg-btext{position:relative;z-index:1;min-width:0}
.lg-banner .lg-btitle{font-weight:600}
.lg-banner .lg-bsub{opacity:.65;font-size:13px}
.lg-window{position:relative;isolation:isolate;border-radius:12px;overflow:visible;font:400 13px/1.3 -apple-system,system-ui,sans-serif;color:#1c1c1e;box-shadow:0 22px 70px rgba(0,0,0,.28)}
.lg-dark .lg-window{color:#fff}
.lg-window .lg-wintitle{position:relative;z-index:1;display:flex;align-items:center;height:38px;padding:0 12px}
.lg-window .lg-winlights{display:flex;gap:8px}
.lg-window .lg-wl{width:12px;height:12px;border-radius:6px;display:block}
.lg-window .lg-wl-close{background:#ff5f57}
.lg-window .lg-wl-min{background:#febc2e}
.lg-window .lg-wl-zoom{background:#28c840}
.lg-window .lg-wintext{position:absolute;left:0;right:0;text-align:center;font-weight:600;pointer-events:none;opacity:.75}
`;
let sheetStyled = false;
function sheetStyle() {
  if (sheetStyled || typeof document === 'undefined') return;
  sheetStyled = true;
  const s = document.createElement('style');
  s.textContent = SHEETCSS;
  document.head.append(s);
}

/**
 * Bottom sheet in glass. detents: fractions of window height, e.g. [0.35, 0.95].
 * Drag or flick between detents; dragging below the smallest detent dismisses.
 */
export class GlassSheet {
  constructor(node, o = {}) {
    sheetStyle();
    this.o = { detents: [0.4, 0.92], detent: 0, dismissable: true, onDismiss: null, ...o };
    this.el = node;
    node.classList.add('lg-sheet');
    if (document.body.classList.contains('lg-dark') || matchMedia('(prefers-color-scheme: dark)').matches) node.classList.add('lg-dark');
    this.grab = el('div', 'lg-grab', node);
    node.prepend(this.grab);
    this.glass = new Glass(node, { variant: 'regular', radius: 28, overflow: 30, composite: 'element', scheme: document.body.classList.contains('lg-dark') || matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', fills: (document.body.classList.contains('lg-dark') || matchMedia('(prefers-color-scheme: dark)').matches) ? [['normal', '#1c1c1e', 0.8]] : [['normal', '#f4f5f4', 0.85]], fillStrength: 1, ...o.glass });
    this.detentIndex = this.o.detent;
    let startY = 0, startH = 0, vy = 0, lastT = 0, lastY = 0, id = null;
    node.addEventListener('pointerdown', (e) => {
      if (id != null) return;
      id = e.pointerId;
      try { node.setPointerCapture(id); } catch {}
      startY = lastY = e.clientY;
      startH = node.offsetHeight;
      vy = 0; lastT = e.timeStamp;
      node.style.transition = 'none';
    });
    node.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dy = e.clientY - startY;
      vy = (e.clientY - lastY) / Math.max(e.timeStamp - lastT, 1) * 1000;
      lastY = e.clientY; lastT = e.timeStamp;
      node.style.height = `${Math.max(startH - dy, 80)}px`;
      this.glass.invalidate();
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      const h = node.offsetHeight / innerHeight;
      const flick = vy > 500 ? -1 : vy < -500 ? 1 : 0;
      let target = this.o.detents.reduce((best, d, i) => {
        const dist = Math.abs(h - d);
        return dist < best.dist ? { i, dist } : best;
      }, { i: 0, dist: 1e9 }).i;
      if (flick) target = clamp(this.detentIndex + flick, 0, this.o.detents.length - 1);
      if (this.o.dismissable && h < this.o.detents[0] * 0.6) { this.dismiss(); return; }
      this.snap(target);
    };
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
    requestAnimationFrame(() => this.snap(this.detentIndex, true));
  }
  snap(i, instant) {
    this.detentIndex = clamp(i, 0, this.o.detents.length - 1);
    const target = innerHeight * this.o.detents[this.detentIndex];
    this.el.style.transition = instant ? 'none' : 'height .38s cubic-bezier(.32,.72,.35,1.05)';
    this.el.style.height = `${target}px`;
    const t0 = performance.now();
    const step = () => {
      this.glass.invalidate();
      if (performance.now() - t0 < 450) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  present() { this.snap(this.detentIndex); }
  dismiss() {
    this.el.style.transition = 'transform .3s cubic-bezier(.5,0,.8,.4)';
    this.el.style.transform = `translateY(${this.el.offsetHeight + 40}px)`;
    setTimeout(() => { this.el.style.display = 'none'; this.o.onDismiss?.(); }, 320);
  }
  destroy() { this.glass.destroy(); }
}

/**
 * iOS-style search / text field in glass: leading magnifier, trailing clear
 * button, focus lift. options: { placeholder, value, onInput, onSubmit, icon }
 */
export class GlassInput {
  constructor(node, o = {}) {
    sheetStyle();
    this.o = { placeholder: 'Search', value: '', onInput: null, onSubmit: null, ...o };
    this.el = node;
    node.classList.add('lg-input');
    const svg = '<svg width="15" height="15" viewBox="0 0 15 15" fill="none"><circle cx="6.5" cy="6.5" r="4.5" stroke="currentColor" stroke-width="1.6"/><path d="M10 10l3.2 3.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    const ic = document.createElement('span');
    ic.innerHTML = svg;
    ic.style.display = 'contents';
    node.append(ic);
    this.input = document.createElement('input');
    this.input.type = 'text';
    this.input.placeholder = this.o.placeholder;
    this.input.value = this.o.value;
    node.append(this.input);
    this.clear = document.createElement('button');
    this.clear.className = 'lg-clear';
    this.clear.textContent = '✕';
    this.clear.type = 'button';
    node.append(this.clear);
    this.glass = new Glass(node, { variant: 'small', radius: 'capsule', overflow: 20, ...o.glass });
    this.jelly = new Jelly(this.glass, { maxLag: 2, pullMax: 2 });
    const sync = () => this.clear.classList.toggle('lg-vis', !!this.input.value);
    this.input.addEventListener('input', () => { sync(); this.o.onInput?.(this.input.value); });
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.o.onSubmit?.(this.input.value); });
    this.clear.addEventListener('click', () => { this.input.value = ''; sync(); this.input.focus(); this.o.onInput?.(''); });
    this.input.addEventListener('focus', () => this.jelly.press(1.04));
    this.input.addEventListener('blur', () => { this.jelly.press(1); this.jelly.release(); });
    sync();
  }
  get value() { return this.input.value; }
  set value(v) { this.input.value = v; this.clear.classList.toggle('lg-vis', !!v); }
  destroy() { this.glass.destroy(); }
}

const ALERTCSS = `
.lg-alertback{position:fixed;inset:0;z-index:1100;display:flex;align-items:center;justify-content:center}
.lg-alert{position:relative;isolation:isolate;width:270px;border-radius:30px;overflow:visible;font:400 13px/1.35 -apple-system,system-ui,sans-serif;color:#1c1c1e;padding:20px 16px 14px}
.lg-dark .lg-alert,.lg-alert.lg-dark{color:#fff}
.lg-alert .lg-atitle{position:relative;z-index:1;font-weight:600;font-size:17px;text-align:left}
.lg-alert .lg-amsg{position:relative;z-index:1;text-align:left;padding:3px 0 0;color:rgba(60,60,67,.85)}
.lg-dark .lg-alert .lg-amsg,.lg-alert.lg-dark .lg-amsg{color:rgba(235,235,245,.8)}
.lg-alert .lg-acts{position:relative;z-index:1;display:flex;gap:9px;margin-top:16px}
.lg-alert .lg-acts.col{flex-direction:column}
.lg-alert .lg-acts button{flex:1;height:46px;border:0;border-radius:23px;background:rgba(120,120,128,.18);font:400 17px/1 -apple-system,system-ui,sans-serif;color:#1c1c1e;cursor:pointer;-webkit-tap-highlight-color:transparent;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.lg-dark .lg-alert .lg-acts button,.lg-alert.lg-dark .lg-acts button{background:rgba(120,120,128,.24);color:#fff}
.lg-alert .lg-acts button.lg-bold{font-weight:600}
.lg-alert .lg-acts button.lg-destr{color:#ff3b30}
.lg-alert .lg-acts button:active{opacity:.6}
`;
let alertStyled = false;
function alertStyle() {
  if (alertStyled || typeof document === 'undefined') return;
  alertStyled = true;
  const s = document.createElement('style');
  s.textContent = ALERTCSS;
  document.head.append(s);
}

/**
 * iOS-style alert dialog in glass.
 * actions: [{ title, style: 'default'|'bold'|'destructive', onTap }] — two actions
 * lay out side by side, three or more stack, like UIAlertController.
 */

// iOS-style notification banner: drops from the top edge with a spring,
// floats as a frosted capsule card, swipe up or timeout to dismiss.
export class GlassBanner {
  constructor(o = {}) {
    sheetStyle();
    this.o = { title: '', subtitle: '', icon: '', timeout: 4000, onDismiss: null, ...o };
    this.el = el('div', 'lg-banner');
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-live', 'polite');
    if (this.o.icon) { const i = el('div', 'lg-bicon', this.el); i.innerHTML = this.o.icon; }
    this._tx = el('div', 'lg-btext', this.el);
    this.glass = null;
    this._timer = null;
  }
  present(parent = document.body) {
    parent.append(this.el);
    // populate after insertion so live-region observers see a content update
    const t = el('div', 'lg-btitle', this._tx); t.textContent = this.o.title;
    if (this.o.subtitle) { const st = el('div', 'lg-bsub', this._tx); st.textContent = this.o.subtitle; }
    this.glass = new Glass(this.el, { variant: 'regular', radius: 28, overflow: 24, composite: 'element', ...this.o.glass });
    const h = () => Math.max(this.el.offsetHeight + 40, 80);
    this.el.style.transform = `translateY(${-h()}px)`;
    let vy = 0, y = -h(), target = 0, last = performance.now();
    const step = (now) => {
      const dt = Math.min((now - last) / 1000, 0.05); last = now;
      // critically-damped-ish spring toward the target offset
      const k = 180, c = 22;
      vy += (-k * (y - target) - c * vy) * dt;
      y += vy * dt;
      this.el.style.transform = `translateY(${y}px)`;
      this.glass?.invalidate();
      if (Math.abs(y - target) > 0.5 || Math.abs(vy) > 1) this._raf = requestAnimationFrame(step);
      else { this.el.style.transform = `translateY(${target}px)`; this._raf = null; }
    };
    this._raf = requestAnimationFrame(step);
    this._springTo = (t) => { target = t; last = performance.now(); if (!this._raf) this._raf = requestAnimationFrame(step); };
    if (this.o.timeout) this._timer = setTimeout(() => this.dismiss(), this.o.timeout);
    // swipe up to dismiss
    let id = null, y0 = 0, dy = 0;
    this.el.addEventListener('pointerdown', (e) => { id = e.pointerId; y0 = e.clientY; dy = 0; try { this.el.setPointerCapture(id); } catch {} });
    this.el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      dy = Math.min(e.clientY - y0, 0);
      this.el.style.transform = `translateY(${dy}px)`;
      this.glass?.invalidate();
    });
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      if (dy < -28) this.dismiss(); else this._springTo(0);
    };
    this.el.addEventListener('pointerup', up);
    this.el.addEventListener('pointercancel', up);
    return this;
  }
  dismiss() {
    clearTimeout(this._timer);
    this._springTo?.(-(this.el.offsetHeight + 60));
    setTimeout(() => { this.glass?.destroy(); this.el.remove(); this.o.onDismiss?.(); }, 400);
  }
}


// macOS-style window chrome: translucent title bar with traffic lights and a
// sidebar, composed from the same glass material as iOS elements — macOS 27
// uses the same liquid glass material system for window chrome.
export class GlassWindow {
  constructor(node, o = {}) {
    sheetStyle();
    this.o = { title: 'Window', ...o };
    this.el = node;
    node.classList.add('lg-window');
    this.bar = el('div', 'lg-wintitle', node);
    const lights = el('div', 'lg-winlights', this.bar);
    for (const c of ['close', 'min', 'zoom']) { const b = el('span', `lg-wl lg-wl-${c}`, lights); b.title = c; }
    const t = el('span', 'lg-wintext', this.bar);
    t.textContent = this.o.title;
    this.glass = new Glass(node, { variant: 'regular', radius: 12, overflow: 24, composite: 'element', ...o.glass });
  }
  destroy() { this.glass.destroy(); }
}

export class GlassAlert {
  constructor(o = {}) {
    alertStyle();
    this.o = { title: '', message: '', actions: [{ title: 'OK' }], ...o };
    this.back = el('div', 'lg-alertback');
    this.box = el('div', 'lg-alert', this.back);
    if (this.o.title) { const t = el('div', 'lg-atitle', this.box); t.textContent = this.o.title; }
    if (this.o.message) { const m = el('div', 'lg-amsg', this.box); m.textContent = this.o.message; }
    const acts = el('div', `lg-acts${this.o.actions.length > 2 ? ' col' : ''}`, this.box);
    for (const a of this.o.actions) {
      const b = el('button', a.style === 'bold' ? 'lg-bold' : a.style === 'destructive' ? 'lg-destr' : '', acts);
      b.textContent = a.title;
      b.addEventListener('click', () => { a.onTap?.(); this.dismiss(); });
    }
    this.glass = null;
  }
  present(parent = document.body) {
    parent.append(this.back);
    const dark = document.body.classList.contains('lg-dark') || matchMedia('(prefers-color-scheme: dark)').matches;
    if (dark) this.box.classList.add('lg-dark');
    this.glass = new Glass(this.box, { variant: 'regular', radius: 26, overflow: 24, composite: 'element', scheme: dark ? 'dark' : 'light', fills: dark ? [['normal', '#1c1c1e', 0.35]] : [['normal', '#ffffff', 0.48]], fillStrength: 1, ...this.o.glass });
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min((now - t0) / 220, 1);
      this.back.style.opacity = k;
      this.box.style.transform = `scale(${1.12 - 0.12 * (1 - Math.pow(1 - k, 2.4))})`;
      this.glass?.invalidate();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return this;
  }
  dismiss() {
    const back = this.back;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min((now - t0) / 160, 1);
      back.style.opacity = 1 - k;
      if (k < 1) requestAnimationFrame(step);
      else { this.glass?.destroy(); back.remove(); }
    };
    requestAnimationFrame(step);
  }
}
