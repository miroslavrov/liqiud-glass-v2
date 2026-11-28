// Resolves "what is behind the glass" into a drawable + its on-screen rect.
const imageCache = new Map();

function loadImage(url) {
  let entry = imageCache.get(url);
  if (!entry) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    entry = { img, ready: false, listeners: new Set() };
    img.onload = () => {
      entry.ready = true;
      entry.listeners.forEach((fn) => fn());
    };
    img.src = url;
    imageCache.set(url, entry);
  }
  return entry;
}

function parseColor(str) {
  const m = /rgba?\(([^)]+)\)/.exec(str || '');
  if (!m) return [0, 0, 0, 0];
  const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat);
  const a = p.length > 3 ? p[3] : 1;
  return [(p[0] / 255) * a, (p[1] / 255) * a, (p[2] / 255) * a, a];
}

function fitRect(box, iw, ih, fit, posX = 0.5, posY = 0.5) {
  let w = box.width;
  let h = box.height;
  if (fit === 'cover' || fit === 'contain') {
    const s = fit === 'cover' ? Math.max(box.width / iw, box.height / ih) : Math.min(box.width / iw, box.height / ih);
    w = iw * s;
    h = ih * s;
  } else if (fit === 'none' || fit === 'auto') {
    w = iw;
    h = ih;
  }
  return { x: box.left + (box.width - w) * posX, y: box.top + (box.height - h) * posY, w, h };
}

function parsePos(v) {
  if (v == null) return 0.5;
  v = v.trim();
  if (v === 'left' || v === 'top') return 0;
  if (v === 'right' || v === 'bottom') return 1;
  if (v === 'center') return 0.5;
  if (v.endsWith('%')) return parseFloat(v) / 100;
  return 0.5;
}

export class Backdrop {
  constructor(target, onReady) {
    this.target = target;
    this.onReady = onReady;
    this.fill = [0, 0, 0, 0];
    this.source = null;
    this.dynamic = false;
    this.version = 0;
    this.sync();
  }

  get ready() {
    const s = this.source;
    if (!s) return false;
    if (s instanceof HTMLImageElement) return s.complete && s.naturalWidth > 0;
    if (s instanceof HTMLVideoElement) return s.readyState >= 2;
    return true;
  }

  sync() {
    const t = this.target;
    if (t instanceof HTMLImageElement) {
      this.source = t;
      if (!t.complete) t.addEventListener('load', () => this._changed(), { once: true });
    } else if (t instanceof HTMLVideoElement) {
      this.source = t;
      this.dynamic = true;
    } else if (t instanceof HTMLCanvasElement || (typeof OffscreenCanvas !== 'undefined' && t instanceof OffscreenCanvas)) {
      this.source = t;
      this.dynamic = !!t.dataset?.glassDynamic;
    } else if (t instanceof Element) {
      const cs = getComputedStyle(t);
      this.fill = parseColor(cs.backgroundColor);
      const m = /url\(["']?([^"')]+)["']?\)/.exec(cs.backgroundImage);
      if (m) {
        const entry = loadImage(m[1]);
        this.source = entry.img;
        if (!entry.ready) entry.listeners.add(() => this._changed());
        this.cssBg = cs;
      } else {
        this.source = null;
      }
    }
    this.version++;
  }

  _changed() {
    this.version++;
    this.onReady?.();
  }

  // Rect (screen css px) where the source image is painted.
  imageRect() {
    const t = this.target;
    const box = t.getBoundingClientRect();
    const s = this.source;
    if (!s) return { x: box.left, y: box.top, w: box.width, h: box.height };
    const iw = s.naturalWidth || s.videoWidth || s.width;
    const ih = s.naturalHeight || s.videoHeight || s.height;
    if (t === s && (t instanceof HTMLImageElement || t instanceof HTMLVideoElement || t instanceof HTMLCanvasElement)) {
      const cs = getComputedStyle(t);
      const fit = t instanceof HTMLCanvasElement ? 'fill' : cs.objectFit || 'fill';
      const [px, py] = (cs.objectPosition || '50% 50%').split(' ');
      return fitRect(box, iw, ih, fit, parsePos(px), parsePos(py));
    }
    const cs = this.cssBg || getComputedStyle(t);
    let area = box;
    if (cs.backgroundAttachment === 'fixed') area = { left: 0, top: 0, width: innerWidth, height: innerHeight };
    const size = (cs.backgroundSize || 'auto').trim();
    const [px, py] = (cs.backgroundPosition || '0% 0%').split(' ');
    if (size === 'cover' || size === 'contain') return fitRect(area, iw, ih, size, parsePos(px), parsePos(py));
    const parts = size.split(' ');
    let w = iw;
    let h = ih;
    const dim = (v, total) => (v.endsWith('%') ? (parseFloat(v) / 100) * total : parseFloat(v));
    if (parts[0] !== 'auto') w = dim(parts[0], area.width);
    if (parts[1] && parts[1] !== 'auto') h = dim(parts[1], area.height);
    else if (parts[0] !== 'auto') h = (ih / iw) * w;
    return { x: area.left + (area.width - w) * parsePos(px), y: area.top + (area.height - h) * parsePos(py), w, h };
  }
}
