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
    anchor.addEventListener('click', () => this.toggle());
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
    this.glass = new Glass(menu, { variant: 'small', radius: 22, overflow: 24, ...this.o.glass });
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
    this.glass?.destroy();
    this.menu?.remove();
  }
}

/**
 * Control Center style vertical slider (volume / brightness): a tall glass
 * block whose white fill rises from the bottom as you drag, with the glyph
 * composited through the fill.
 */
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
    this.glass = new Glass(node, { variant: 'small', radius: 24, overflow: 20, ...o.glass });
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
