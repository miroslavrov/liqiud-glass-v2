// Rasterises ordinary page content (text, boxes, images) so glass can refract it like the backdrop image.
// Browsers do not let WebGL read page pixels, so the subtree is re-drawn through an SVG <foreignObject>
// (untainted in Chrome, Safari, iOS Safari and Firefox). It is redrawn only when the subtree changes.
const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE']);
// Glass draws itself; animated controls must not trigger a redraw every frame.
const LIVE = '.lg-glass,.lg-toggle,.lg-slider,.lg-seg,.lg-tabbar,[data-glass-ignore]';
const urls = new WeakMap();
// Properties that change what a box looks like; everything else is left at its default.
const PROPS = `display position top right bottom left width height box-sizing margin-top margin-right margin-bottom margin-left
padding-top padding-right padding-bottom padding-left border-top-width border-right-width border-bottom-width border-left-width
border-top-style border-right-style border-bottom-style border-left-style border-top-color border-right-color border-bottom-color
border-left-color border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius
background-color background-image background-size background-position background-repeat background-clip color opacity
font-family font-size font-weight font-style font-stretch font-variant line-height letter-spacing word-spacing text-align
text-transform text-decoration-line text-decoration-color text-shadow text-indent text-overflow white-space word-break
overflow-wrap vertical-align overflow-x overflow-y z-index transform transform-origin box-shadow filter clip-path visibility
flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self align-content justify-content justify-items
row-gap column-gap grid-template-columns grid-template-rows grid-column-start grid-column-end grid-row-start grid-row-end
list-style-type object-fit object-position mix-blend-mode fill stroke stroke-width stroke-linecap stroke-linejoin
-webkit-text-fill-color -webkit-text-stroke-width -webkit-text-stroke-color -webkit-line-clamp`.split(/\s+/);

function dataUrl(img) {
  if (urls.has(img) && urls.get(img)[0] === img.currentSrc) return urls.get(img)[1];
  let u = img.currentSrc || img.src;
  try {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    u = c.toDataURL();
  } catch {}
  urls.set(img, [img.currentSrc, u]);
  return u;
}

function copy(src) {
  if (src.nodeType === 3) return document.createTextNode(src.nodeValue);
  if (src.nodeType !== 1 || SKIP.has(src.tagName)) return null;
  if (src.classList.contains('lg-canvas') || src.classList.contains('lg-shadow')) return null;
  const cs = getComputedStyle(src);
  if (cs.display === 'none') return null;
  let out;
  if (src instanceof HTMLCanvasElement) {
    out = document.createElement('img');
    try { out.src = src.toDataURL(); } catch {}
  } else if (src instanceof HTMLImageElement) {
    out = document.createElement('img');
    out.src = src.complete ? dataUrl(src) : '';
  } else out = src.cloneNode(false);
  out.removeAttribute('id');
  let s = '';
  for (const p of PROPS) {
    const v = cs.getPropertyValue(p);
    // UA defaults (e.g. <p> margins) differ from computed zeros, so only 'none' is safe to drop
    if (v && !(v === 'none' && p !== 'display')) s += `${p}:${v};`;
  }
  out.setAttribute('style', s);
  if (src.classList.contains('lg-glass')) out.style.opacity = '0';
  if (!(src instanceof HTMLCanvasElement || src instanceof HTMLImageElement)) {
    for (const c of src.childNodes) {
      const k = copy(c);
      if (k) out.appendChild(k);
    }
  }
  return out;
}

export class DomLayer {
  // scale: extra raster resolution for layers shown magnified (e.g. the tab bar lens row)
  constructor(el, onChange, scale = 0) {
    this.scale = scale;
    this.el = el;
    this.onChange = onChange;
    this.source = document.createElement('canvas');
    this.dynamic = false;
    this.version = 0;
    this.ready = false;
    this._w = 0;
    this._h = 0;
    const live = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest?.(LIVE);
    this.mo = new MutationObserver((ms) => { if (ms.some((m) => !live(m.target))) this.update(); });
    this.mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
    this.ro = new ResizeObserver(() => this.update());
    this.ro.observe(el);
    document.fonts?.ready.then(() => this.update());
    this.update();
  }

  // Where the raster sits on screen (css px).
  rect() {
    const r = this.el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: this._w || r.width, h: this._h || r.height };
  }

  update() {
    if (this._busy) { this._again = true; return; }
    this._busy = true;
    requestAnimationFrame(() => this._draw().catch(() => {}).finally(() => {
      this._busy = false;
      if (this._again) { this._again = false; this.update(); }
    }));
  }

  async _draw() {
    const el = this.el;
    const w = Math.ceil(Math.max(el.scrollWidth, el.offsetWidth));
    const h = Math.ceil(Math.max(el.scrollHeight, el.offsetHeight));
    if (!w || !h) return;
    const t0 = performance.now();
    const clone = copy(el);
    if (!clone) return;
    Object.assign(clone.style, { position: 'relative', left: '0', top: '0', right: 'auto', bottom: 'auto', margin: '0', transform: 'none', width: `${w}px`, height: `${h}px`, background: 'transparent', opacity: '1' });
    const xml = new XMLSerializer().serializeToString(clone);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="100%" height="100%">${xml}</foreignObject></svg>`;
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const t1 = performance.now();
    await img.decode();
    const k = Math.min(this.scale ? (devicePixelRatio || 1) * this.scale : Math.min(devicePixelRatio || 1, 3), 4096 / Math.max(w, h));
    const c = this.source;
    c.width = Math.ceil(w * k);
    c.height = Math.ceil(h * k);
    const x = c.getContext('2d');
    x.clearRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    this._w = w;
    this._h = h;
    this.ready = true;
    this.version++;
    DomLayer.stats = { serialize: t1 - t0, raster: performance.now() - t1, bytes: svg.length, version: this.version };
    this.onChange?.();
  }

  destroy() {
    this.mo.disconnect();
    this.ro.disconnect();
  }
}
