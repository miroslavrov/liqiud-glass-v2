import { Glass, invalidateAll } from '../glass.js';

const CSS = `
.lg-effect-container{position:relative;isolation:isolate}
.lg-effect-container>.lg-effect-bg{position:absolute;z-index:0;pointer-events:none}
.lg-effect-container>:not(.lg-effect-bg){position:relative;z-index:1}
`;
let styled = false;
function style() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.append(s);
}

// Smoothly merges the glass geometry of up to four direct children into one
// material, matching the behavior of SwiftUI GlassEffectContainer for small
// circular/capsule controls. Children keep their own DOM content and hit areas;
// the union material is rendered by one hidden proxy element behind them.
export class GlassEffectContainer {
  constructor(node, options = {}) {
    if (typeof node === 'string') node = document.querySelector(node);
    style();
    this.el = node;
    this.options = { spacing: 20, ...options };
    node.classList.add('lg-effect-container');
    this.proxy = document.createElement('div');
    this.proxy.className = 'lg-effect-bg';
    this.proxy.setAttribute('aria-hidden', 'true');
    node.prepend(this.proxy);
    this.update();
    requestAnimationFrame(() => this.update());
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.update());
      this.ro.observe(node);
      [...node.children].forEach((n) => n !== this.proxy && this.ro.observe(n));
    }
  }

  items() {
    return [...this.el.children].filter((n) => n !== this.proxy && n instanceof HTMLElement);
  }

  update() {
    const kids = this.items();
    if (!kids.length) return;
    const box = this.el.getBoundingClientRect();
    const rects = kids.map((n) => n.getBoundingClientRect()).filter((r) => r.width && r.height);
    if (!rects.length) return;
    const x0 = Math.min(...rects.map((r) => r.left)) - box.left;
    const y0 = Math.min(...rects.map((r) => r.top)) - box.top;
    const x1 = Math.max(...rects.map((r) => r.right)) - box.left;
    const y1 = Math.max(...rects.map((r) => r.bottom)) - box.top;
    const w = x1 - x0;
    const h = y1 - y0;
    Object.assign(this.proxy.style, { left: `${x0}px`, top: `${y0}px`, width: `${w}px`, height: `${h}px` });
    const union = rects.slice(0, 4).map((r) => {
      const cw = r.width;
      const ch = r.height;
      return {
        x: r.left - box.left - x0 + cw / 2,
        y: r.top - box.top - y0 + ch / 2,
        w: cw,
        h: ch,
        extent: Math.min(cw, ch) / 2,
        n: -999,
      };
    });
    const { spacing, ...glassOptions } = this.options;
    if (!this.glass) {
      this.glass = new Glass(this.proxy, { radius: 'capsule', ...glassOptions, union, unionSpacing: spacing });
    } else {
      this.glass.options.union = union;
      this.glass.options.unionSpacing = spacing;
      invalidateAll();
    }
  }

  destroy() {
    this.ro?.disconnect();
    this.glass?.destroy();
    this.proxy.remove();
    this.el.classList.remove('lg-effect-container');
  }
}
