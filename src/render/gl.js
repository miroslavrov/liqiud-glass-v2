import { VERT, COPY, BLUR, GLASS } from './shaders.js';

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
    const gl = this.canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('[liquid-glass] WebGL2 unavailable');
    this.gl = gl;
    this.copy = program(gl, COPY);
    this.blur = program(gl, BLUR);
    this.glass = program(gl, GLASS);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.a = new Target(gl);
    this.b = new Target(gl);
    this.textures = new Map();
    this.layers = new Map();
    this.frame = 0;
    this.cw = this.ch = 0;
  }

  attachOverlay(anchor) {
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
    const dyn = backdrop.dynamic || backdrop.source instanceof HTMLVideoElement;
    const key = [backdrop.version, blur.toFixed(2), scale.toFixed(3), img.x | 0, img.y | 0, img.w | 0, img.h | 0, region.w | 0, region.h | 0, dyn ? this.frame : 0].join();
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
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture(backdrop));
    this.draw(this.copy, e.t, rw, rh, (u) => {
      gl.uniform1i(u.uImg, 0);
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
    return e;
  }

  // job: { backdrop, blur, out:{w,h}, uniforms:{...}, ctx }
  // Jobs are queued and drawn together into one atlas by flush(): copying each
  // element out right after drawing it forces a GPU sync per element.
  render(job) {
    (this.queue ||= []).push(job);
  }

  flush() {
    const jobs = this.queue;
    if (!jobs?.length) return;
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
      this.cw = pw;
      this.ch = ph;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, pw, ph);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (const j of jobs) {
        const e = this.layer(j.backdrop, j.blur);
        const sharp = j.uniforms.uDetail?.[2] > 0 ? this.layer(j.backdrop, 0) : null;
        const { region, fx, fy } = e;
        // layer() disables blending while rendering cached blur targets.
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, e.t.tex);
        if (sharp) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, sharp.t.tex);
          gl.activeTexture(gl.TEXTURE0);
        }
        const x = Math.round(j.out.x * dpr);
        const y = Math.round(j.out.y * dpr);
        const w = Math.max(1, Math.ceil(j.out.w * dpr));
        const h = Math.max(1, Math.ceil(j.out.h * dpr));
        this.draw(this.glass, null, w, h, (u) => {
          gl.uniform1i(u.uTex, 0);
          gl.uniform1i(u.uSharp, 1);
          if (sharp) gl.uniform4f(u.uRegionSharp, sharp.region.x, sharp.region.y, sharp.region.w / sharp.fx, sharp.region.h / sharp.fy);
          gl.uniform4f(u.uRegion, region.x, region.y, region.w / fx, region.h / fy);
          const U = j.uniforms;
          for (const k in U) {
            const loc = u[k];
            if (!loc) continue;
            const v = U[k];
            if (typeof v === 'number') gl.uniform1f(loc, v);
            else if (v.length === 5) gl.uniform1fv(loc, v);
            else if (v.length === 15) gl.uniform3fv(loc, v);
            else if (v.length === 2) gl.uniform2fv(loc, v);
            else if (v.length === 3) gl.uniform3fv(loc, v);
            else gl.uniform4fv(loc, v);
          }
        }, x, y);
      }
      return;
    }
    const MAX = 4096;
    let x = 0, y = 0, row = 0, W = 0;
    for (const j of jobs) {
      if (x + j.out.w > MAX) { x = 0; y += row; row = 0; }
      j.x = x; j.y = y;
      x += j.out.w; row = Math.max(row, j.out.h); W = Math.max(W, x);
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
      const sharp = j.uniforms.uDetail?.[2] > 0 ? this.layer(j.backdrop, 0) : null;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, e.t.tex);
      if (sharp) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, sharp.t.tex);
        gl.activeTexture(gl.TEXTURE0);
      }
      this.draw(this.glass, null, j.out.w, j.out.h, (u) => {
        gl.uniform1i(u.uTex, 0);
        gl.uniform1i(u.uSharp, 1);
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
          else if (v.length === 15) gl.uniform3fv(loc, v);
          else if (v.length === 2) gl.uniform2fv(loc, v);
          else if (v.length === 3) gl.uniform3fv(loc, v);
          else gl.uniform4fv(loc, v);
        }
      }, j.x, j.y);
    }
    for (const j of jobs) {
      j.ctx.clearRect(0, 0, j.out.w, j.out.h);
      j.ctx.drawImage(this.canvas, j.x, j.y, j.out.w, j.out.h, 0, 0, j.out.w, j.out.h);
    }
  }
}
