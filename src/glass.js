import { GLRenderer } from './render/gl.js';
import { Backdrop } from './render/backdrop.js';
import { DomLayer } from './render/domlayer.js';
import { schedule } from './core/scheduler.js';
import { resolveMaterial, BLEND_MODES, ENGINE, toRGBA } from './core/presets.js';
import { sdfCorner, resolveRadius, squirclePath } from './core/shape.js';
import { COLOR_LUT_N } from './core/colorlut.js';

// Backdrop blur sigma (pt) for measured materials: grows with the shape's shorter side.
function measuredBlur(p, size) {
  const [lo, start, slope, hi] = p.measured.blurLaw;
  return Math.min(hi, Math.max(lo, lo + (size - start) * slope));
}

let renderer = null;
let rendererFailed = false;
function getRenderer() {
  if (!renderer && !rendererFailed) {
    try {
      renderer = new GLRenderer(true);
    } catch (e) {
      rendererFailed = true;
      console.warn(e);
    }
  }
  return renderer;
}

let elementRenderer = null;
function getElementRenderer() {
  if (!elementRenderer) {
    try { elementRenderer = new GLRenderer(false); }
    catch { return null; }
  }
  return elementRenderer;
}
function rendererFor(options) {
  return options.composite === 'element' ? getElementRenderer() : getRenderer();
}

const instances = new Set();
const backdrops = new Map();
let defaultBackdropTarget = null;
let globalDirty = true;
let running = false;
let motionUntil = 0;
let scrollTimer = null;
let scrollFrozen = false;
let renderedScrollX = 0;
let renderedScrollY = 0;

function canFreezeWindowScroll() {
  for (const g of instances) {
    if (!g.el.isConnected) continue;
    for (let n = g.el; n && n !== document.documentElement; n = n.parentElement) {
      const st = getComputedStyle(n);
      if (st.position === 'fixed' || st.position === 'sticky') return false;
    }
  }
  return true;
}

function scrollInvalidate(event) {
  motionUntil = performance.now() + 160;
  const r = getRenderer();
  const rootScroll = !event?.target || event.target === document || event.target === document.body || event.target === document.documentElement;
  if (r?.direct && rootScroll && (scrollFrozen || canFreezeWindowScroll())) {
    scrollFrozen = true;
    const dx = renderedScrollX - scrollX;
    const dy = renderedScrollY - scrollY;
    r.canvas.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    // Keep newly entering glass and the fixed-backdrop response fresh without
    // paying a fullscreen render on every scroll frame.
    if (Math.hypot(dx, dy) > 400) invalidateAll();
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      scrollFrozen = false;
      r.canvas.style.transform = '';
      const visible = [...instances].some((g) => {
        const q = g.el.getBoundingClientRect();
        return q.bottom >= -200 && q.top <= innerHeight + 200 && q.right >= -200 && q.left <= innerWidth + 200;
      });
      r.canvas.style.visibility = visible ? '' : 'hidden';
      invalidateAll();
    }, 180);
    return;
  }
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(invalidateAll, 170);
  invalidateAll();
}

function backdropFor(target) {
  if (!target) return null;
  let b = backdrops.get(target);
  if (!b) {
    b = new Backdrop(target, invalidateAll);
    backdrops.set(target, b);
  }
  return b;
}

// `content`: element whose subtree (text, boxes, images) lies over the backdrop
// and should be refracted too. The subtree is rasterised without dependencies.
export function setBackdrop(target, { content } = {}) {
  defaultBackdropTarget = typeof target === 'string' ? document.querySelector(target) : target;
  if (!defaultBackdropTarget) {
    for (const b of backdrops.values()) b.content?.destroy();
    backdrops.clear();
    invalidateAll();
    return;
  }
  const b = backdropFor(defaultBackdropTarget);
  const el = typeof content === 'string' ? document.querySelector(content) : content;
  if (b && (b.content?.el || null) !== (el || null)) {
    b.content?.destroy();
    b.content = el ? new DomLayer(el, invalidateAll) : null;
  }
  invalidateAll();
}

export function refreshBackdrop(target = defaultBackdropTarget) {
  backdrops.get(target)?.sync();
  invalidateAll();
}

export function invalidateAll() {
  globalDirty = true;
  ensureLoop();
}

function ensureLoop() {
  if (running) return;
  running = true;
  schedule(tick);
}

function tick(dt, now) {
  let keepAlive = false;
  const r = getRenderer();
  if (r) r.frame++;
  const dirty = globalDirty;
  globalDirty = false;
  const states = new Map();
  let forceDirect = false;
  for (const g of instances) {
    if (g._animators.size) {
      for (const fn of [...g._animators]) if (fn(dt, now) === false) g._animators.delete(fn);
      g._dirty = true;
      keepAlive = true;
    }
    const dyn = g._backdrop()?.dynamic;
    if (dyn) keepAlive = true;
    const on = dirty || g._dirty || dyn;
    states.set(g, on);
    if (on && rendererFor(g.options)?.direct) forceDirect = true;
  }
  // A shared screen-space overlay cannot be partially cleared: once any job is
  // dirty, all visible jobs must be composited again in document order.
  for (const g of instances) {
    if (rendererFor(g.options)?.direct && forceDirect) g._render(!!states.get(g));
    else if (states.get(g)) g._render(true);
  }
  r?.flush();
  elementRenderer?.flush();
  if (!scrollFrozen) {
    renderedScrollX = scrollX;
    renderedScrollY = scrollY;
  } else {
    // If animation or a dynamic backdrop forced a real draw during the freeze,
    // that draw already uses current screen positions; re-anchor it there.
    renderedScrollX = scrollX;
    renderedScrollY = scrollY;
    if (r?.direct) r.canvas.style.transform = '';
  }
  if (!keepAlive && !globalDirty) {
    running = false;
    return false;
  }
  return true;
}

let listening = false;
function listen() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  renderedScrollX = scrollX;
  renderedScrollY = scrollY;
  addEventListener('scroll', scrollInvalidate, { passive: true, capture: true });
  addEventListener('resize', invalidateAll, { passive: true });
  matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', invalidateAll);
}

const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => invalidateAll()) : null;

export class Glass {
  constructor(el, options = {}) {
    if (typeof el === 'string') el = document.querySelector(el);
    this.el = el;
    this.options = { variant: 'regular', radius: 'capsule', smoothing: 0.6, scheme: 'light', ...options };
    this.deform = { sx: 1, sy: 1, x: 0, y: 0, scale: 1 };
    this.touch = { x: 0, y: 0, a: 0 };
    this._animators = new Set();
    this._dirty = true;

    const cs = getComputedStyle(el);
    if (cs.position === 'static') el.style.position = 'relative';
    el.style.isolation = 'isolate';
    el.classList.add('lg-glass');

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'lg-canvas';
    Object.assign(this.canvas.style, { position: 'absolute', pointerEvents: 'none', zIndex: '-1', left: '0', top: '0' });
    this.canvas.setAttribute('aria-hidden', 'true');
    el.prepend(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    // Drop shadow as a compositor-only CSS layer so the WebGL canvas only covers the glass.
    this.shadow = document.createElement('div');
    this.shadow.className = 'lg-shadow';
    Object.assign(this.shadow.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '-1' });
    this.shadow.setAttribute('aria-hidden', 'true');
    el.prepend(this.shadow);

    instances.add(this);
    resizeObserver?.observe(el);
    listen();
    invalidateAll();
  }

  get params() {
    const o = this.options;
    const dark = o.scheme === 'dark' || (o.scheme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    return resolveMaterial(o.variant, dark ? 'dark' : 'light', o);
  }

  set(options) {
    Object.assign(this.options, options);
    this.invalidate();
    return this;
  }

  // Interactive glow at a client-space point; a = 0..1.
  setTouch(x, y, a) {
    Object.assign(this.touch, { x, y, a });
    this.invalidate();
  }

  setDeform(d) {
    Object.assign(this.deform, d);
    this.invalidate();
  }

  animate(fn) {
    this._animators.add(fn);
    ensureLoop();
    return () => this._animators.delete(fn);
  }

  invalidate() {
    this._dirty = true;
    ensureLoop();
  }

  destroy() {
    instances.delete(this);
    resizeObserver?.unobserve(this.el);
    this.canvas.remove();
    this.shadow.remove();
    this.el.classList.remove('lg-glass');
    invalidateAll();
  }

  _backdrop() {
    const t = this.options.backdrop || defaultBackdropTarget;
    return backdropFor(typeof t === 'string' ? document.querySelector(t) : t);
  }

  // CSS-only path when there is no WebGL2 or no known backdrop.
  _fallback(p, lw, lh) {
    const el = this.el;
    const r = resolveRadius(this.options.radius, lw, lh);
    const dark = p.scheme === 'dark';
    el.style.backdropFilter = el.style.webkitBackdropFilter = `blur(${Math.max(p.frost * ENGINE.frostToSigma, 2)}px) saturate(${Math.max(p.saturation, 1.4)})`;
    el.style.background = dark ? 'rgba(26,26,26,0.55)' : 'rgba(255,255,255,0.45)';
    el.style.boxShadow = `inset 0 1px 0.5px rgba(255,255,255,${0.2 + p.light.intensity / 150}), inset 0 -1px 0.5px rgba(255,255,255,${0.1 + p.light.intensity / 300}), 0 0 0 0.5px rgba(0,0,0,0.1), 0 ${p.shadow[3]}px ${p.shadow[1] / 2}px rgba(0,0,0,${p.shadow[0]})`;
    el.style.clipPath = '';
    el.style.borderRadius = `${r}px`;
    const union = Array.isArray(this.options.union) ? this.options.union : [];
    if (union.length) {
      // WebGL renders the smooth metaball union. In the CSS fallback keep the
      // individual child silhouettes so the proxy does not fill the rectangular
      // bounding-box gaps between separated controls.
      const shapes = union.map((c) => `<rect x="${c.x - c.w / 2}" y="${c.y - c.h / 2}" width="${c.w}" height="${c.h}" rx="${c.extent}" fill="white"/>`).join('');
      const mask = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${lw}" height="${lh}" viewBox="0 0 ${lw} ${lh}">${shapes}</svg>`)}")`;
      el.style.webkitMaskImage = el.style.maskImage = mask;
      el.style.webkitMaskRepeat = el.style.maskRepeat = 'no-repeat';
      el.style.webkitMaskSize = el.style.maskSize = '100% 100%';
    } else {
      el.style.webkitMaskImage = el.style.maskImage = '';
    }
    this.canvas.style.display = 'none';
    this.shadow.style.display = 'none';
  }

  _render(dirty = true) {
    this._dirty = false;
    const el = this.el;
    if (!el.isConnected) return;
    const p = this.params;
    const lw = el.offsetWidth;
    const lh = el.offsetHeight;
    if (!lw || !lh) return;
    const rect = el.getBoundingClientRect();
    if (rect.bottom < -200 || rect.top > innerHeight + 200 || rect.right < -200 || rect.left > innerWidth + 200) return;

    const bd = this._backdrop();
    const gl = rendererFor(this.options);
    if (!gl || !bd || !bd.ready) {
      if (!gl || !bd) this._fallback(p, lw, lh);
      return;
    }
    this.canvas.style.display = gl.direct ? 'none' : '';
    el.style.webkitMaskImage = el.style.maskImage = '';
    if (gl.direct) gl.attachOverlay(bd.target);

    const k = rect.width / lw;
    let dpr = Math.min(devicePixelRatio || 1, this.options.maxDpr || 3);
    const APPLE_ON = (this.options.apple ?? (typeof location !== 'undefined' && /[?&]apple=1/.test(location.search))) ? 1 : 0;
    const inMotion = !!(this._animators.size || performance.now() < motionUntil);
    if (inMotion) dpr = Math.min(dpr, scrollFrozen ? (this.options.scrollDpr ?? 1) : (this.options.motionDpr ?? 1));
    const d = this.deform;
    const shadow = p.shadow || [0, 0, 0, 0];
    // Canvas only needs to cover the deformed shape plus the 1-2px outer rim.
    const needX = Math.max(0, (lw * (d.sx * d.scale - 1)) / 2) + Math.abs(d.x);
    const needY = Math.max(0, (lh * (d.sy * d.scale - 1)) / 2) + Math.abs(d.y);
    const pad = Math.ceil((Math.max(needX, needY, this.options.overflow || 0, APPLE_ON ? 100 * k + Math.min(lw, lh) * 0.35 : 0) + 4) / 8) * 8;
    const radiusPx = resolveRadius(this.options.radius, lw, lh);
    const sh = `${shadow[2]}px ${shadow[3]}px ${shadow[1]}px rgba(0,0,0,${shadow[0] * (this.options.opacity ?? 1)})|${radiusPx}px|translate(${d.x}px,${d.y}px) scale(${d.sx * d.scale},${d.sy * d.scale})`;
    if (this._sh !== sh) {
      this._sh = sh;
      const [bs, br, tf] = sh.split('|');
      Object.assign(this.shadow.style, { display: '', boxShadow: bs, borderRadius: br, transform: tf });
    }

    const cssW = lw + pad * 2;
    const cssH = lh + pad * 2;
    const pxW = Math.ceil(cssW * k * dpr);
    const pxH = Math.ceil(cssH * k * dpr);
    const cv = this.canvas;
    if (cv.width !== pxW || cv.height !== pxH) {
      cv.width = pxW;
      cv.height = pxH;
    }
    const box = `${-pad - el.clientLeft}|${-pad - el.clientTop}|${cssW}|${cssH}`;
    if (this._box !== box) {
      this._box = box;
      Object.assign(cv.style, { left: `${-pad - el.clientLeft}px`, top: `${-pad - el.clientTop}px`, width: `${cssW}px`, height: `${cssH}px` });
    }

    // Everything below is in screen css px.
    const origin = [rect.left - pad * k, rect.top - pad * k];
    const csize = [cssW * k, cssH * k];
    const sw = lw * k * d.sx * d.scale;
    const shh = lh * k * d.sy * d.scale;
    const center = [rect.left + rect.width / 2 + d.x * k - origin[0], rect.top + rect.height / 2 + d.y * k - origin[1]];
    const radius = resolveRadius(this.options.radius, lw, lh) * k * Math.min(d.sx, d.sy) * d.scale;
    const corner = sdfCorner(radius, this.options.smoothing, sw, shh);
    const minHalf = Math.min(sw, shh) / 2;
    const depth = p.depth * k;
    const bezel = Math.min(depth, minHalf);
    const refract = (p.refraction / 100) * ENGINE.refractionGain;
    let blur = (p.measured && this.options.frost == null ? p.measured.blur ?? measuredBlur(p, Math.min(lw, lh)) : p.frost * p.frost * ENGINE.frostToSigma) * k;
    blur = (p.variant === 'clear' ? 5 : (p.scheme === "dark" ? 15 : 25)) * k;
    const a = ((p.light.angle - 90) * Math.PI) / 180;

    // Apple glass_background uniforms — captured in the iOS 27 simulator (GPU readback).
    const mloc = minHalf * 2;
    const outer = 0.25 * mloc, bleed = 0.35 * mloc;
    const dk = p.scheme === 'dark';
    const FM_L = [0.8633, -0.3262, -0.03284, 0.52, -0.09692, 0.6338, -0.03296, 0.52, -0.09698, -0.3262, 0.9272, 0.52];
    const FM_D = [1.236, -0.2146, -0.02156, 0.125, -0.06378, 1.086, -0.02168, 0.125, -0.06384, -0.2145, 1.278, 0.125];
    const BM_L = [0.9663, -0.7866, -0.07935, 0.8999, -0.2339, 0.4133, -0.07947, 0.8999, -0.2339, -0.7866, 1.12, 0.8999];
    const BM_D = [0.8672, -0.447, -0.04504, 0.125, -0.1328, 0.5532, -0.04514, 0.125, -0.1329, -0.447, 0.9551, 0.125];
    const fm = dk ? FM_D : FM_L, bm = dk ? BM_D : BM_L;
    const ap = [
      -60 * k, k / 20, outer, k / (0.8 * outer),
      -1, 0, 3, 0.6,
      0.8, 0.4, -0.1, -0.5, -0.5 * mloc, -1, 0, 0,
      0.3 * bleed, bleed, 1 / bleed, dk ? 0.8 : 0.5, 1, 0, dk ? -1 : 1, dk ? 1 : 0,
      ...fm, ...bm,
      -0.3, 1, 1, dk ? 0.65 : 0.06,
      0.5, -0.5333, 4 * k, 5 * k,
      0.06, 0, 0, -8 * k,
      1, 0, 0.5333 * k, dk ? 0.2588 : -0.2756,
      (dk ? 0.6 : 0.4) * 0.3, k / 24, -8 * k, p.variant === "clear" ? 0.3 : 1,
      4.8, dk ? 0 : 0.9, dk ? 0.9 : 0, 0.5,
      8 / 3, 0.5, dk ? 1.1287 : 1.03078, APPLE_ON,
    ];

    const U = {
      uCanvasOrigin: origin,
      uCanvasSize: csize,
      uCenter: center,
      uHalf: [sw / 2, shh / 2],
      uExtent: corner.extent,
      uN: corner.n,
      uDpr: dpr,
      uScale: k,
      uBezel: bezel,
      uThickness: depth,
      uProfile: 2.5 - p.splay / 100,
      uIor: p.ior,
      uRefract: refract,
      uDispersion: (p.dispersion / 100) * ENGINE.dispersionGain,
      uSaturation: p.saturation,
      uBrightness: p.brightness,
      uContrast: p.contrast,
      uLight: [Math.cos(a), Math.sin(a)],
      uLightIntensity: (p.light.intensity / 100) * ENGINE.lightGain,
      uRim: p.rimWidth * k,
      uGlare: p.glare,
      uShadow: [0, 0, 0, 0],
      uRimBurn: [p.rim.outline, p.rim.side, p.rim.spread, p.rim.offset],
      uStroke: p.stroke ? toRGBA(p.stroke[0]) : [0, 0, 0, 0],
      uStrokeW: p.stroke ? p.stroke[1] : 0,
      uOpacity: this.options.opacity ?? 1,
      uTouch: [this.touch.x - origin[0], this.touch.y - origin[1], Math.max(Math.min(sw, shh) * 0.9, 36 * k), this.touch.a * (this.options.glow ?? 1)],
      uTint: [0, 0, 0, 0],
      uTintLut: new Array(15).fill(0),
      uRimParams: [0, 0, 1, 0],
      uRimAngle: 0,
      uColorLut: [0, 0, 0, 0],
      uFaceCM: [0, 0, 0, 0],
      uFaceFill: [0, 0, 0, 0],
      uMergeA: new Array(16).fill(0),
      uMergeB: new Array(16).fill(0),
      uMerge: [0, 0],
      uMagnify: this.options.magnify ?? 1,
      uRimBlur: [0, 2],
      uMipBlur: [0, 0, 0, 0],
      uBlurA: [0, 0, 0, 0],
      uBlurD: [0, 0, 0, 0],
    };
    const ms = p.measured;
    if (ms) {
      const size = Math.min(lw, lh);
      const L = ms.lens;
      const t = Math.min(1, Math.max(0, (size - 60) / 90));
      // Native defaults are depth 30 / splay 20 with a cubic falloff. Keep those
      // exact, but expose depth as a scale of the measured lens and splay as a
      // falloff exponent so playground overrides remain live.
      const lensScale = p.depth / (p.depthBase || 30);
      const lensPower = Math.max(1.4, Math.min(5, 3 + ((p.splayBase ?? 20) - p.splay) / 50));
      // RenderBox's raw filter is inner -60/20 (effective 45pt through
      // displacement_mat), but regular material visually behaves as a smaller
      // lens because the refracted sample is blurred. Until the exact mip-blur
      // pipeline is ported, use the size-dependent effective lens measured on
      // the iOS 27 Simulator; clear remains near the full physical lens.
      const amount = Math.min(L.aMax, L.aK * size) * k * ms.gain * lensScale;
      const height = Math.min(L.bMax, L.b0 + L.bK * size) * k * lensScale;
      U.uLens = [amount, height, lensPower, 1];
      U.uRimBlur = [(L.edgeBlur?.[0] ?? 0) * k, L.edgeBlur?.[1] ?? 2];
      // QuartzCore glassBackground blur inputs, live-extracted from iOS 27:
      // radius input 5 packed x4 x.375 = 7.5pt, alphas/dists verbatim.
      // Clear glass has the shader variant's blur bit off — sharp interior.
      // iOS clear glass is not sharp: sine probes show ~50% amplitude at
      // 5-10pt wavelengths — a smaller blur radius than regular's frost.
      U.uMipBlur = [(p.variant === 'clear' ? 7 : 45) * k, 0, 1, 0];
      U.uAp = ap; U.uApLod = 0.0;
      U.uBlurA = [0.6333333, 0.3166667, 0.5, 1];
      U.uBlurD = [-400, -1, 0, 0];
      U.uLut = ms.tone.small.map((v, i) => (v + (ms.tone.large[i] - v) * t) / 255);
      U.uFaceCM = ms.colorLut && !p.tint && p.scheme === 'light' && (p.variant === 'regular' || p.variant === 'small') ? [0.4, 1.03, 1.2, 1] : [0, 0, 0, 0];
      U.uFaceFill = [1, 1, 1, 0.2];
      U.uLutSat = ms.tone.sat;
      if (this.options.saturation == null) U.uSaturation = 1;
      if (this.options.brightness == null) U.uBrightness = 1;
      if (this.options.contrast == null) U.uContrast = 1;
      if (p.tint && p.tintLut) {
        const rgb = toRGBA(p.tint).slice(0, 3);
        const blue = toRGBA('blue').slice(0, 3);
        const exact = rgb.every((v, i) => Math.abs(v - blue[i]) < 0.02);
        U.uTint = [...rgb, exact ? 1 : 2];
        U.uTintLut = p.tintLut.map((v) => v / 255);
      }
      // Light-mode vibrancy keeps bright fine detail while dark detail sinks
      // into the material. Large Regular surfaces are much calmer than small
      // controls, so the bright-detail recovery fades out with size.
      const vib = 0.45 * Math.max(0, Math.min(1, 1 - (size - 60) / 90));
      const detail = ms.detail || ((p.variant === 'regular' || p.variant === 'small') ? (p.scheme === 'dark' ? (p.variant === 'small' ? [vib * 0.25, vib * 1.2] : [0, vib * 0.9]) : [vib, 0]) : [0, 0]);
      U.uDetail = [detail[0], detail[1], detail[0] || detail[1] ? 1 : 0, p.variant === 'small' && !ms.detail ? 1 : 0];
      const rimTable = p.variant === 'clear' ? 0 : p.scheme === 'dark' ? 2 : 1;
      const rimScale = this.options.light?.intensity != null ? p.light.intensity / Math.max(p.lightBase, 1e-3) : 1;
      U.uRimParams = [rimTable, rimScale, 1, 1];
      U.uRimBurn = [1, 1, p.rim.spread, p.rim.offset];
      U.uRimAngle = this.options.light?.angle != null ? ((p.light.angle - p.lightBaseAngle) * Math.PI) / 180 : 0;
      // The exact RGB LUT is expensive in software-rasterised browsers. While
      // the control is moving, use the close analytic tone approximation and
      // restore the measured response on the first stationary frame.
      const exactColor = !inMotion || this.options.motionColorLut === true;
      U.uColorLut = exactColor && ms.colorLut && (p.variant === 'regular' || p.variant === 'small') ? [1, size, p.scheme === 'dark' ? 1 : 0, COLOR_LUT_N] : [0, 0, 0, 0];
      U.uDispersion = 0;
    } else {
      U.uLens = [0, 1, 3, 0];
      U.uDetail = [0, 0, 0, 0];
    }
    const union = Array.isArray(this.options.union) ? this.options.union.slice(0, 4) : [];
    if (union.length) {
      const sx = k * d.sx * d.scale;
      const sy = k * d.sy * d.scale;
      const sm = Math.min(sx, sy);
      union.forEach((c, i) => {
        U.uMergeA[i * 4] = (c.x - lw / 2) * sx;
        U.uMergeA[i * 4 + 1] = (c.y - lh / 2) * sy;
        U.uMergeA[i * 4 + 2] = (c.w / 2) * sx;
        U.uMergeA[i * 4 + 3] = (c.h / 2) * sy;
        U.uMergeB[i * 4] = c.extent * sm;
        U.uMergeB[i * 4 + 1] = c.n ?? 2;
        U.uMergeB[i * 4 + 2] = 1;
      });
      U.uMerge = [(this.options.unionSpacing ?? 20) * sm, union.length];
    }
    // Real iOS materials have essentially no chromatic aberration. Keep it off
    // by default for measured-capable variants (including tinted glass), but
    // preserve it as an explicit user-controlled optical parameter.
    if (p.measuredCapable) U.uDispersion = this.options.dispersion != null ? (p.dispersion / 100) * ENGINE.dispersionGain : 0;
    const modes = [-1, -1, -1, -1];
    const fillOverride = this.options.fills || this.options.fillStrength != null;
    for (let i = 0; i < 4; i++) {
      const f = p.fills[i];
      U[`uF${i}`] = f && (!ms || fillOverride) ? [...toRGBA(f[1]).slice(0, 3), f[2] * (p.fillStrength ?? ENGINE.fillStrength)] : [0, 0, 0, 0];
      if (f) modes[i] = BLEND_MODES.indexOf(f[0]);
    }
    U.uFM = modes;
    for (let i = 0; i < 3; i++) {
      const s = ms && !p.tint ? null : p.inner[i];
      U[`uS${i}`] = s ? [s.offset[0], s.offset[1], s.blur, s.spread] : [0, 0, 0, 0];
      U[`uSC${i}`] = s ? [...toRGBA(s.color).slice(0, 3), BLEND_MODES.indexOf(s.mode)] : [0, 0, 0, -1];
    }

    gl.render({ backdrop: bd, blur, out: { x: origin[0], y: origin[1], w: csize[0], h: csize[1], dpr, pw: pxW, ph: pxH }, ctx: this.ctx, uniforms: U, owner: this, dirty });
  }

  // SVG path for the current shape, handy for clip-path on content layers.
  path() {
    const lw = this.el.offsetWidth;
    const lh = this.el.offsetHeight;
    return squirclePath(lw, lh, resolveRadius(this.options.radius, lw, lh), this.options.smoothing);
  }
}

export function glass(el, options) {
  return new Glass(el, options);
}

export function autoInit(root = document) {
  const out = [];
  root.querySelectorAll('[data-glass]').forEach((el) => {
    if (el._glass) return;
    const ds = el.dataset;
    const opts = { variant: ds.glass || 'regular' };
    if (ds.glassRadius) opts.radius = isNaN(+ds.glassRadius) ? ds.glassRadius : +ds.glassRadius;
    if (ds.glassTint) opts.tint = ds.glassTint;
    if (ds.glassScheme) opts.scheme = ds.glassScheme;
    el._glass = new Glass(el, opts);
    out.push(el._glass);
  });
  return out;
}
