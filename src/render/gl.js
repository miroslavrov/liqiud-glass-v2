import { VERT, COPY, BLUR, GLASS, AP_K } from './shaders.js';
import { COLOR_LUT_N, REGULAR_COLOR_LUT } from '../core/colorlut.js';
import { OUTER_RIM } from '../core/outerrim.js';
import { RIM_ROWS } from '../core/rimlut.js';

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('[liquid-glass] shader: ' + gl.getShaderInfoLog(s));
  return s;
}

function program(gl, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('[liquid-glass] link: ' + gl.getProgramInfoLog(p));
  const uniforms = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
  }
  return { p, u: uniforms };
}

class Target {
  constructor(gl) {
    this.gl = gl;
    this.tex = gl.createTexture();
    this.fbo = gl.createFramebuffer();
    this.w = this.h = 0;
  }
  ensure(w, h) {
    const gl = this.gl;
    if (w <= this.w && h <= this.h) return;
    this.w = Math.max(w, this.w);
    this.h = Math.max(h, this.h);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.w, this.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
  }
  destroy() {
    this.gl.deleteTexture(this.tex);
    this.gl.deleteFramebuffer(this.fbo);
  }
}

const RIM_ANGLES = 128;
const RIM_RADIAL = 16;
const RIM_WIDTH_PT = 3;

function rimSource(table, e, degrees) {
  const rows = RIM_ROWS[table];
  const ep = e * 3; // css pt -> device px in the @3x probe
  let base;
  if (ep <= 1) base = rows[0];
  else if (ep >= 6) {
    const fade = Math.max(0, (9 - ep) / 3);
    base = rows[5].map((v) => v * fade);
  } else {
    const x = ep - 1;
    const i = Math.min(4, Math.floor(x));
    const f = x - i;
    base = rows[i].map((v, j) => v + (rows[i + 1][j] - v) * f);
  }
  const cols = rows[0].length;
  const a = ((degrees % 360) + 360) % 360 / (360 / cols);
  const i = Math.floor(a) % cols;
  const f = a - Math.floor(a);
  return base[i] * (1 - f) + base[(i + 1) % cols] * f;
}


const OUTER_ANGLES = 128;
const OUTER_RADIAL = 16;
const OUTER_WIDTH_PX = 4;

function outerSource(table, dp, degrees) {
  const rows = OUTER_RIM[table];
  const radii = [0, 0.5, 1, 1.5, 2, 3, 4];
  let base;
  if (dp <= radii[0]) base = rows[0];
  else if (dp >= radii[radii.length - 1]) base = rows[rows.length - 1];
  else {
    let i = 0;
    while (i < radii.length - 2 && radii[i + 1] < dp) i++;
    const f = (dp - radii[i]) / (radii[i + 1] - radii[i]);
    base = rows[i].map((v, j) => v + (rows[i + 1][j] - v) * f);
  }
  const cols = rows[0].length;
  const a = ((degrees % 360) + 360) % 360 / (360 / cols);
  const i = Math.floor(a) % cols;
  const f = a - Math.floor(a);
  return base[i] * (1 - f) + base[(i + 1) % cols] * f;
}

function makeOuterLut() {
  const data = new Uint8Array(OUTER_ANGLES * OUTER_RADIAL * 3 * 4);
  let o = 0;
  for (let table = 0; table < 3; table++) {
    for (let r = 0; r < OUTER_RADIAL; r++) {
      const dp = (r / (OUTER_RADIAL - 1)) * OUTER_WIDTH_PX;
      for (let a = 0; a < OUTER_ANGLES; a++) {
        const v = outerSource(table, dp, (a / OUTER_ANGLES) * 360);
        const q = Math.max(0, Math.min(255, Math.round(((v + 160) / 320) * 255)));
        data[o++] = q; data[o++] = q; data[o++] = q; data[o++] = 255;
      }
    }
  }
  return data;
}

function makeRimLut() {
  const data = new Uint8Array(RIM_ANGLES * RIM_RADIAL * 3 * 4);
  let o = 0;
  for (let table = 0; table < 3; table++) {
    for (let r = 0; r < RIM_RADIAL; r++) {
      const e = (r / (RIM_RADIAL - 1)) * RIM_WIDTH_PT;
      for (let a = 0; a < RIM_ANGLES; a++) {
        const v = rimSource(table, e, (a / RIM_ANGLES) * 360);
        const q = Math.max(0, Math.min(255, Math.round(((v + 160) / 320) * 255)));
        data[o++] = q; data[o++] = q; data[o++] = q; data[o++] = 255;
      }
    }
  }
  return data;
}

export class GLRenderer {
  static supported() {
    try {
      return !!document.createElement('canvas').getContext('webgl2');
    } catch {
      return false;
    }
  }

  constructor(direct = false) {
    this.direct = direct;
    this.canvas = document.createElement('canvas');
    if (direct) {
      this.canvas.className = 'lg-overlay-canvas';
      Object.assign(this.canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none' });
      this.canvas.setAttribute('aria-hidden', 'true');
    }
    this.incremental = typeof navigator === 'undefined' || !/Firefox/.test(navigator.userAgent);
    const gl = this.canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: this.incremental });
    if (!gl) throw new Error('[liquid-glass] WebGL2 unavailable');
    this.gl = gl;
    this.copy = program(gl, COPY);
    this.blur = program(gl, BLUR);
    this.apk = program(gl, AP_K);
    this.glass = program(gl, GLASS);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.a = new Target(gl);
    this.b = new Target(gl);
    this.textures = new Map();
    this.layers = new Map();
    this.frame = 0;
    this.cw = this.ch = 0;
    this.rimLut = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.rimLut);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, RIM_ANGLES, RIM_RADIAL * 3, 0, gl.RGBA, gl.UNSIGNED_BYTE, makeRimLut());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.outerLut = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.outerLut);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, OUTER_ANGLES, OUTER_RADIAL * 3, 0, gl.RGBA, gl.UNSIGNED_BYTE, makeOuterLut());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.colorLutCache = new Map();
  }

  attachOverlay(anchor) {
    this.canvas.style.visibility = '';
    if (!this.direct || this.canvas.isConnected) return;
    if (anchor?.parentNode) anchor.parentNode.insertBefore(this.canvas, anchor.nextSibling);
    else document.body.prepend(this.canvas);
  }

  texture(backdrop) {
    const gl = this.gl;
    const src = backdrop.source;
    let entry = this.textures.get(src);
    if (!entry) {
      entry = { tex: gl.createTexture(), version: -1, frame: -1 };
      this.textures.set(src, entry);
    }
    const dynamic = backdrop.dynamic || src instanceof HTMLVideoElement;
    if (entry.version !== backdrop.version || dynamic) {
      gl.bindTexture(gl.TEXTURE_2D, entry.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      entry.version = backdrop.version;
    }
    return entry.tex;
  }

  makeColorTex(values) {
    const gl = this.gl;
    const data = new Uint8Array(COLOR_LUT_N ** 3 * 4);
    for (let i = 0, j = 0; i < values.length; i += 3, j += 4) {
      data[j] = values[i]; data[j + 1] = values[i + 1]; data[j + 2] = values[i + 2]; data[j + 3] = 255;
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, tex);
    // WebGL rejects CPU uploads to 3D textures while alpha premultiplication is enabled.
    const premultiply = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, COLOR_LUT_N, COLOR_LUT_N, COLOR_LUT_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    return tex;
  }

  colorLut(scheme, size) {
    const qsize = Math.round(size * 2) / 2;
    const key = `${scheme}|${qsize}`;
    let tex = this.colorLutCache.get(key);
    if (tex) return tex;
    const planes = REGULAR_COLOR_LUT[scheme];
    let i0; let i1; let f;
    if (qsize < 120) {
      i0 = 0; i1 = 1; f = (qsize - 60) / 60;
    } else {
      i0 = 1; i1 = 2; f = (qsize - 120) / 60;
    }
    f = Math.max(0, Math.min(1, f));
    const a = planes[i0]; const b = planes[i1];
    const values = new Array(a.length);
    for (let i = 0; i < a.length; i++) values[i] = Math.round(a[i] + (b[i] - a[i]) * f);
    tex = this.makeColorTex(values);
    if (this.colorLutCache.size > 32) {
      const [oldKey, oldTex] = this.colorLutCache.entries().next().value;
      this.gl.deleteTexture(oldTex);
      this.colorLutCache.delete(oldKey);
    }
    this.colorLutCache.set(key, tex);
    return tex;
  }

  bindColorLut(job) {
    const gl = this.gl;
    const u = job.uniforms.uColorLut;
    const tex = u?.[0] > 0 ? this.colorLut(u[2] > 0.5 ? 'dark' : 'light', u[1]) : this.colorLut('light', 60);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.activeTexture(gl.TEXTURE0);
  }

  colorLutUniforms(u) {
    this.gl.uniform1i(u.uColorLutTex, 3);
  }

  draw(prog, target, w, h, setup, x = 0, y = 0) {
    const gl = this.gl;
    gl.useProgram(prog.p);
    if (target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, target.h - h, w, h);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(x, this.ch - y - h, w, h);
    }
    setup(prog.u, gl);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // Blurred copy of the backdrop around the viewport, cached per (backdrop, sigma).
  // Scrolling only re-runs the cheap glass pass; the blur is redone when the image moves.
  layer(backdrop, blur) {
    const gl = this.gl;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const scale = dpr * Math.max(0.2, Math.min(1, 2.5 / Math.max(blur, 1e-3)));
    const m = 160;
    const region = { x: -m, y: -m, w: innerWidth + m * 2, h: innerHeight + m * 2 };
    const img = backdrop.imageRect();
    const cont = backdrop.content?.ready ? backdrop.content : null;
    const cr = cont ? cont.rect() : null;
    const dyn = backdrop.dynamic || backdrop.source instanceof HTMLVideoElement;
    const key = [backdrop.version, cont?.version || 0, cr ? Math.round(cr.x * 2) / 2 : 0, cr ? Math.round(cr.y * 2) / 2 : 0, blur.toFixed(2), scale.toFixed(3), img.x | 0, img.y | 0, img.w | 0, img.h | 0, region.w | 0, region.h | 0, dyn ? this.frame : 0].join();
    let byB = this.layers.get(backdrop);
    if (!byB) this.layers.set(backdrop, (byB = new Map()));
    const sk = blur.toFixed(2);
    let e = byB.get(sk);
    if (!e) {
      // Sliding frost continuously creates new radii. Keep only the most
      // recently used few blur layers; each one owns two viewport-sized textures.
      if (byB.size >= 4) {
        const [oldKey, old] = byB.entries().next().value;
        old.t.destroy();
        old.tmp.destroy();
        byB.delete(oldKey);
      }
      byB.set(sk, (e = { key: '', t: new Target(gl), tmp: new Target(gl), region, fx: 1, fy: 1 }));
    }
    if (e.key === key) return e;
    e.key = key;
    e.region = region;
    const rw = Math.min(4096, Math.max(1, Math.ceil(region.w * scale)));
    const rh = Math.min(4096, Math.max(1, Math.ceil(region.h * scale)));
    e.t.ensure(rw, rh);
    e.tmp.ensure(rw, rh);
    gl.disable(gl.BLEND);
    const fx = rw / e.t.w;
    const fy = rh / e.t.h;
    e.fx = fx;
    e.fy = fy;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, cont ? this.texture(cont) : this.blank);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture(backdrop));
    this.draw(this.copy, e.t, rw, rh, (u) => {
      gl.uniform1i(u.uImg, 0);
      gl.uniform1i(u.uCont, 1);
      gl.uniform1f(u.uHasCont, cont ? 1 : 0);
      if (cr) gl.uniform4f(u.uContRect, cr.x, cr.y, cr.w, cr.h);
      gl.uniform4f(u.uRegion, region.x, region.y, region.w, region.h);
      gl.uniform4f(u.uImgRect, img.x, img.y, img.w, img.h);
      gl.uniform4fv(u.uFill, backdrop.fill);
    });
    const sigma = blur * (rw / region.w);
    if (sigma >= 0.35) {
      gl.bindTexture(gl.TEXTURE_2D, e.t.tex);
      this.draw(this.blur, e.tmp, rw, rh, (u) => {
        gl.uniform1i(u.uTex, 0);
        gl.uniform2f(u.uTexel, 1 / e.t.w, 0);
        gl.uniform1f(u.uSigma, sigma);
        gl.uniform2f(u.uScale, fx, fy);
      });
      gl.bindTexture(gl.TEXTURE_2D, e.tmp.tex);
      this.draw(this.blur, e.t, rw, rh, (u) => {
        gl.uniform1i(u.uTex, 0);
        gl.uniform2f(u.uTexel, 0, 1 / e.tmp.h);
        gl.uniform1f(u.uSigma, sigma);
        gl.uniform2f(u.uScale, fx, fy);
      });
    }
    gl.bindTexture(gl.TEXTURE_2D, e.t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 1000);
    gl.generateMipmap(gl.TEXTURE_2D);
    return e;
  }

  // Apple's mip pyramid: each level applies the exact 13-tap kernel to the level
  // above it instead of generateMipmap's 2x box — wider gaussian-ish mips.
  buildPyramid(tex, w, h) {
    const gl = this.gl;
    const N = Math.min(6, Math.floor(Math.log2(Math.min(w, h))) - 1);
    if (N < 2) return;
    if (!this.apkFbo) this.apkFbo = gl.createFramebuffer();
    if (!this.apkTag) this.apkTag = new WeakMap();
    if (!this.apkTmp) this.apkTmp = new Target(gl);
    const tag = this.apkTag.get(tex) || {};
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (tag.w !== w || tag.h !== h) {
      for (let k = 1; k < N; k++) {
        gl.texImage2D(gl.TEXTURE_2D, k, gl.RGBA8, Math.max(1, w >> k), Math.max(1, h >> k), 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      this.apkTag.set(tex, { w, h });
    }
    this.apkTmp.ensure(w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.disable(gl.BLEND);
    for (let k = 1; k < N; k++) {
      const pw = Math.max(1, w >> (k - 1)), ph = Math.max(1, h >> (k - 1));
      const lw = Math.max(1, w >> k), lh = Math.max(1, h >> k);
      // copy level k-1 into the scratch texture — rendering directly into the
      // same texture being sampled is a feedback loop and black-holes the draw
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, k - 1);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, k - 1);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      this.draw(this.apk, this.apkTmp, pw, ph, (u) => {
        gl.uniform1i(u.uTex, 0);
        gl.uniform2f(u.uScale, 1, 1);
        gl.uniform2f(u.uTexel, 0, 0);
      });
      // kernel-filter the scratch copy down into level k
      gl.bindTexture(gl.TEXTURE_2D, this.apkTmp.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.apkFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, k);
      this.draw(this.apk, { fbo: this.apkFbo, h: lh }, lw, lh, (u) => {
        gl.uniform1i(u.uTex, 0);
        gl.uniform2f(u.uScale, pw / this.apkTmp.w, ph / this.apkTmp.h);
        gl.uniform2f(u.uTexel, 1 / pw, 1 / ph);
      });
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, N - 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.enable(gl.BLEND);
  }

  // job: { backdrop, blur, out:{w,h}, uniforms:{...}, ctx }
  // Jobs are queued and drawn together into one atlas by flush(): copying each
  // element out right after drawing it forces a GPU sync per element.
  render(job) {
    (this.queue ||= []).push(job);
  }

  flush() {
    const jobs = this.queue;
    if (!jobs?.length) {
      this.prevRects?.clear();
      this.overlayPrimed = false;
      return;
    }
    this.queue = [];
    const gl = this.gl;
    if (this.direct) {
      const dpr = Math.min(...jobs.map((j) => j.out.dpr || devicePixelRatio || 1));
      const pw = Math.max(1, Math.ceil(innerWidth * dpr));
      const ph = Math.max(1, Math.ceil(innerHeight * dpr));
      if (this.canvas.width !== pw) this.canvas.width = pw;
      if (this.canvas.height !== ph) this.canvas.height = ph;
      // 100vh can differ from innerHeight while mobile browser toolbars collapse;
      // the backing store and CSS box must use the same live viewport size.
      this.canvas.style.width = `${innerWidth}px`;
      this.canvas.style.height = `${innerHeight}px`;
      const resized = this.cw !== pw || this.ch !== ph;
      this.cw = pw;
      this.ch = ph;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, pw, ph);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const rectOf = (o) => o && { x: o.x, y: o.y, w: o.w, h: o.h };
      const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      let redraw = jobs;
      let erase = null;
      if (!resized && this.overlayPrimed && this.incremental) {
        redraw = [];
        erase = [];
        for (const j of jobs) {
          if (!j.dirty) continue;
          erase.push(rectOf(j.out), rectOf(j.owner?._lgPrevOut));
        }
        const queued = new Set(jobs.map((j) => j.owner).filter(Boolean));
        for (const [owner, r] of this.prevRects || []) {
          if (!queued.has(owner)) erase.push(r);
        }
        erase = erase.filter(Boolean);
        let grew = true;
        while (grew) {
          grew = false;
          for (const j of jobs) {
            if (redraw.includes(j)) continue;
            const rects = [rectOf(j.out), rectOf(j.owner?._lgPrevOut)].filter(Boolean);
            if (rects.some((r) => erase.some((e) => hit(r, e)))) {
              redraw.push(j);
              erase.push(...rects);
              grew = true;
            }
          }
        }
        redraw.sort((a, b) => jobs.indexOf(a) - jobs.indexOf(b));
        gl.enable(gl.SCISSOR_TEST);
        for (const r of erase) {
          const pad = 2 / dpr;
          const x0 = Math.floor((r.x - pad) * dpr);
          const y0 = Math.floor((r.y - pad) * dpr);
          const x1 = Math.ceil((r.x + r.w + pad) * dpr);
          const y1 = Math.ceil((r.y + r.h + pad) * dpr);
          const x = Math.max(0, x0);
          const y = Math.max(0, y0);
          const w = Math.max(0, Math.min(pw, x1) - x);
          const h = Math.max(0, Math.min(ph, y1) - y);
          if (!w || !h) continue;
          gl.scissor(x, this.ch - y - h, w, h);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
        gl.disable(gl.SCISSOR_TEST);
      } else {
        gl.clear(gl.COLOR_BUFFER_BIT);
      }

      const drawJob = (j) => {
        if (j.out.x + j.out.w <= 0 || j.out.y + j.out.h <= 0 || j.out.x >= innerWidth || j.out.y >= innerHeight) return;
        const e = this.layer(j.backdrop, j.blur);
        const sharp = (j.uniforms.uDetail?.[2] > 0 || j.uniforms.uRimParams?.[3] > 0 || j.uniforms.uMipBlur?.[2] > 0) ? this.layer(j.backdrop, 0) : null;
        const { region, fx, fy } = e;
        // layer() disables blending while rendering cached blur targets.
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, e.t.tex);
        if (sharp) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, sharp.t.tex);
        }
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.rimLut);
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, this.outerLut);
        this.bindColorLut(j);
        const x = Math.round(j.out.x * dpr);
        const y = Math.round(j.out.y * dpr);
        const w = Math.max(1, Math.ceil(j.out.w * dpr));
        const h = Math.max(1, Math.ceil(j.out.h * dpr));
        this.draw(this.glass, null, w, h, (u) => {
          gl.uniform1i(u.uTex, 0);
          gl.uniform1i(u.uSharp, 1);
          gl.uniform1i(u.uRimLut, 2);
          gl.uniform1i(u.uOuterLut, 4);
          this.colorLutUniforms(u);
          if (sharp) gl.uniform4f(u.uRegionSharp, sharp.region.x, sharp.region.y, sharp.region.w / sharp.fx, sharp.region.h / sharp.fy);
          gl.uniform4f(u.uRegion, region.x, region.y, region.w / fx, region.h / fy);
          const U = j.uniforms;
          for (const k in U) {
            const loc = u[k];
            if (!loc) continue;
            const v = U[k];
            if (typeof v === 'number') gl.uniform1f(loc, v);
            else if (v.length === 5) gl.uniform1fv(loc, v);
            else if (v.length === 16) gl.uniform4fv(loc, v);
            else if (v.length === 15) gl.uniform3fv(loc, v);
            else if (v.length === 2) gl.uniform2fv(loc, v);
            else if (v.length === 3) gl.uniform3fv(loc, v);
            else gl.uniform4fv(loc, v);
          }
        }, x, y);
      };
      for (const j of redraw) drawJob(j);
      const prevRects = new Map();
      for (const j of jobs) {
        if (!j.owner) continue;
        const r = rectOf(j.out);
        j.owner._lgPrevOut = r;
        prevRects.set(j.owner, r);
      }
      this.prevRects = prevRects;
      this.overlayPrimed = true;
      return;
    }
    const MAX = 4096;
    let x = 0, y = 0, row = 0, W = 0;
    for (const j of jobs) {
      j.ow = j.out.pw || j.out.w;
      j.oh = j.out.ph || j.out.h;
      if (x + j.ow > MAX) { x = 0; y += row; row = 0; }
      j.x = x; j.y = y;
      x += j.ow; row = Math.max(row, j.oh); W = Math.max(W, x);
    }
    const H = y + row;
    if (W > this.cw || H > this.ch) {
      this.cw = Math.max(this.cw, W);
      this.ch = Math.max(this.ch, H);
      this.canvas.width = this.cw;
      this.canvas.height = this.ch;
    }
    for (const j of jobs) {
      const e = this.layer(j.backdrop, j.blur);
      const { region, fx, fy } = e;
      gl.disable(gl.BLEND);
      const sharp = (j.uniforms.uDetail?.[2] > 0 || j.uniforms.uRimParams?.[3] > 0 || j.uniforms.uMipBlur?.[2] > 0) ? this.layer(j.backdrop, 0) : null;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, e.t.tex);
      if (sharp) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, sharp.t.tex);
      }
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.rimLut);
      this.bindColorLut(j);
      this.draw(this.glass, null, j.ow, j.oh, (u) => {
        gl.uniform1i(u.uTex, 0);
        gl.uniform1i(u.uSharp, 1);
        gl.uniform1i(u.uRimLut, 2);
        this.colorLutUniforms(u);
        if (sharp) gl.uniform4f(u.uRegionSharp, sharp.region.x, sharp.region.y, sharp.region.w / sharp.fx, sharp.region.h / sharp.fy);
        // region rect maps to [0,fx]x[1-fy,1] of the blur target
        gl.uniform4f(u.uRegion, region.x, region.y, region.w / fx, region.h / fy);
        const U = j.uniforms;
        for (const k in U) {
          const loc = u[k];
          if (!loc) continue;
          const v = U[k];
          if (typeof v === 'number') gl.uniform1f(loc, v);
          else if (v.length === 5) gl.uniform1fv(loc, v);
          else if (v.length === 16) gl.uniform4fv(loc, v);
          else if (v.length === 15) gl.uniform3fv(loc, v);
          else if (v.length === 2) gl.uniform2fv(loc, v);
          else if (v.length === 3) gl.uniform3fv(loc, v);
          else gl.uniform4fv(loc, v);
        }
      }, j.x, j.y);
    }
    for (const j of jobs) {
      j.ctx.clearRect(0, 0, j.ow, j.oh);
      j.ctx.drawImage(this.canvas, j.x, j.y, j.ow, j.oh, 0, 0, j.ow, j.oh);
    }
  }
}
