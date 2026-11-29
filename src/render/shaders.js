export const VERT = `#version 300 es
in vec2 aPos;
out vec2 vPos;
void main() {
  vPos = aPos;
  gl_Position = vec4(aPos.x * 2.0 - 1.0, 1.0 - aPos.y * 2.0, 0.0, 1.0);
}`;

// Copies the visible part of the backdrop (in screen space) into a region texture.
export const COPY = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 o;
uniform sampler2D uImg;
uniform vec4 uRegion;   // region rect, screen css px
uniform vec4 uImgRect;  // where the image is drawn, screen css px
uniform vec4 uFill;     // colour behind the image (premultiplied)
uniform sampler2D uCont;
uniform vec4 uContRect; // rasterised page-content rect, screen css px
uniform float uHasCont;
void main() {
  vec2 s = uRegion.xy + vPos * uRegion.zw;
  vec2 uv = (s - uImgRect.xy) / uImgRect.zw;
  vec4 c = texture(uImg, clamp(uv, vec2(0.0), vec2(1.0)));
  c = c + uFill * (1.0 - c.a);
  if (uHasCont > 0.5) {
    vec2 cu = (s - uContRect.xy) / uContRect.zw;
    if (all(greaterThanEqual(cu, vec2(0.0))) && all(lessThanEqual(cu, vec2(1.0)))) {
      vec4 k = texture(uCont, cu);
      c = k + c * (1.0 - k.a);
    }
  }
  o = c;
}`;

// Separable gaussian blur.
export const BLUR = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;     // direction * 1/size
uniform float uSigma;    // in texels
uniform vec2 uScale;     // used fraction of the target
void main() {
  vec2 uv = vec2(vPos.x * uScale.x, 1.0 - vPos.y * uScale.y);
  if (uSigma < 0.35) { o = texture(uTex, uv); return; }
  float radius = ceil(uSigma * 3.0);
  float stepPx = max(1.0, radius / 32.0);
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  for (int i = -64; i <= 64; i++) {
    float x = float(i) * stepPx;
    if (abs(x) > radius) continue;
    float w = exp(-0.5 * x * x / (uSigma * uSigma));
    acc += texture(uTex, uv + uTexel * x) * w;
    wsum += w;
  }
  o = acc / wsum;
}`;

export const GLASS = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 vPos;
out vec4 o;
uniform sampler2D uTex;
uniform sampler2D uSharp;
uniform vec4 uRegion;
uniform vec4 uRegionSharp;
uniform vec4 uAp[19];
uniform float uApLod;
uniform vec4 uMipBlur; // x radius css px, z enabled
uniform vec4 uBlurA;   // QuartzCore blur_alpha0..3
uniform vec4 uBlurD;   // QuartzCore blur_dist0..3
uniform vec2 uCanvasOrigin;
uniform vec2 uCanvasSize;
uniform vec2 uCenter;
uniform vec2 uHalf;
uniform float uExtent;
uniform float uN;
uniform float uDpr;
uniform float uScale;      // css px -> screen px
uniform float uBezel;
uniform float uThickness;
uniform float uProfile;
uniform float uIor;
uniform float uRefract;
uniform float uDispersion;
uniform float uSaturation;
uniform float uBrightness;
uniform float uContrast;
uniform vec4 uF0; uniform vec4 uF1; uniform vec4 uF2; uniform vec4 uF3; // fill layers: rgb, opacity
uniform vec4 uFM;                                                       // blend mode per fill (-1 = off)
uniform vec4 uS0; uniform vec4 uS1; uniform vec4 uS2;                   // inner shadows: offset.xy, blur, spread
uniform vec4 uSC0; uniform vec4 uSC1; uniform vec4 uSC2;                // inner shadow rgb, mode
uniform vec4 uStroke;      // inside stroke rgb, opacity
uniform float uStrokeW;
uniform vec4 uRimBurn;     // outline value, side value, outline spread, side offset
uniform vec2 uLight;
uniform float uLightIntensity;
uniform float uRim;
uniform float uGlare;
uniform vec4 uShadow;
uniform float uOpacity;
uniform vec4 uLens;        // measured lens: A, b (screen px), exponent, enabled
uniform vec2 uRimBlur;     // measured rim footprint averaging: width px, exponent
uniform float uMagnify;     // control-lens magnification ratio (1 = none)
uniform sampler2D uRimLut;
uniform sampler2D uOuterLut;
uniform vec4 uRimParams;   // measured edge light: table, scale, width scale, enabled
uniform float uRimAngle;
uniform vec4 uDetail;      // vibrancy: positive/negative high-frequency gain, enabled, nonlinear-small
uniform vec4 uFaceCM;      // QuartzCore ycc composite: black, white, saturation, enabled
uniform vec4 uFaceFill;    // QuartzCore fill rgb, alpha
uniform float uLut[5];     // measured tone curve on luma
uniform vec3 uTintLut[5];
uniform vec4 uTint;       // rgb, 0 off / 1 exact measured blue / 2 scaled custom tint
uniform float uLutSat;
uniform sampler3D uColorLutTex;
uniform vec4 uColorLut;    // measured rgb response: enabled, short side pt, dark
uniform vec4 uTouch;       // interactive glow: local xy, radius, strength
uniform vec4 uMergeA[4];   // merged shapes: center xy, half-size zw
uniform vec4 uMergeB[4];   // merged shapes: extent, exponent, enabled, unused
uniform vec2 uMerge;       // smooth-union radius, shape count

float lenN(vec2 v, float n) {
  v = max(v, 0.0);
  if (abs(n - 2.0) < 0.001) return length(v);
  if (v.x <= 0.0 && v.y <= 0.0) return 0.0;
  float m = max(v.x, v.y);
  v /= m;
  return m * pow(pow(v.x, n) + pow(v.y, n), 1.0 / n);
}
// Exact reconstruction of QuartzCore's supercircle_sdf helper. The scalar
// corner radius is expanded by Apple's measured continuous-corner constant
// 1.5286649465560913 rather than treated as a circular arc radius.
vec3 appleSupercircleSdf(vec2 p, vec2 halfSize, float radius, vec2 style) {
  float ar = abs(radius);
  float base = ar * 1.5286649465560913;
  if (base <= 1e-6) {
    vec2 qb = abs(p) - halfSize;
    float db = length(max(qb, 0.0)) + min(max(qb.x, qb.y), 0.0);
    vec2 gb = abs(p).x - halfSize.x > abs(p).y - halfSize.y ? vec2(sign(p.x), 0.0) : vec2(0.0, sign(p.y));
    return vec3(db, gb);
  }
  vec2 pa = abs(p);
  float corner = mix(base, ar, max(style.x, style.y));
  vec2 inset = pa - halfSize + vec2(corner);
  vec2 qb = pa - halfSize + vec2(base);
  vec2 q = max(vec2(0.0), qb / vec2(base));
  float lenq = length(abs(q));
  float mx = max(q.x, q.y);
  float mn = min(q.x, q.y);
  float ratio = mx == 0.0 ? 0.0 : clamp(mn / mx, 0.0, 1.0);
  float poly = ((((3.15601 - ratio * 0.926054) * ratio - 3.64122) * ratio + 1.26803) * ratio + 0.268531);
  float z = lenq + 1.0 - 1.0 / max(1.0 - ratio * ratio * clamp(lenq, 0.0, 1.0) * poly, 1e-5);
  vec2 qa = max(vec2(0.0), q * 1.5286649465560913 - vec2(0.528665));
  float alt = length(qa) * 0.6541655659675598 + 0.3458344340324402;
  float orient = q.y > q.x ? 1.0 : -1.0;
  float side = clamp(0.5 - orient + orient * ratio, 0.0, 1.0);
  float zx = mix(z, alt, style.x);
  float zy = mix(z, alt, style.y);
  float curved = mix(zx, zy, side) - 1.0;
  vec2 outv = max(inset, vec2(0.0));
  vec2 grad = outv.x + outv.y > 0.0 ? normalize(outv) : (inset.x > inset.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  float d = min(max(inset.x, inset.y), 0.0) + base * curved;
  return vec3(d, grad * sign(p));
}
float circleSdf(vec2 p, vec2 halfSize, float extent) {
  vec2 q = abs(p) - (halfSize - vec2(extent));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - extent;
}
float shapeSdf(vec2 p, vec2 halfSize, float extent, float n) {
  if (n <= -2.0 || abs(n - 2.0) < 0.01) return circleSdf(p, halfSize, extent);
  return appleSupercircleSdf(p, halfSize, extent, vec2(n)).x;
}
vec2 shapeGrad(vec2 p, vec2 halfSize, float extent, float n) {
  if (n <= -2.0 || abs(n - 2.0) < 0.01) {
    float e = 0.2;
    vec2 g = vec2(circleSdf(p + vec2(e, 0.0), halfSize, extent) - circleSdf(p - vec2(e, 0.0), halfSize, extent), circleSdf(p + vec2(0.0, e), halfSize, extent) - circleSdf(p - vec2(0.0, e), halfSize, extent));
    return length(g) > 1e-5 ? normalize(g) : vec2(0.0, 1.0);
  }
  return appleSupercircleSdf(p, halfSize, extent, vec2(n)).yz;
}
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / max(k, 1e-3), 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
float mergeSdf(vec2 p) {
  float d = 1e5;
  bool first = true;
  for (int i = 0; i < 4; i++) {
    if (uMergeB[i].z < 0.5) continue;
    float sd = shapeSdf(p - uMergeA[i].xy, uMergeA[i].zw, uMergeB[i].x, uMergeB[i].y);
    if (first) { d = sd; first = false; }
    else d = smin(d, sd, uMerge.x);
  }
  return d;
}
float sdf(vec2 p) {
  if (uMerge.y > 0.5) return mergeSdf(p);
  return shapeSdf(p, uHalf, uExtent, uN);
}
vec2 sdfGrad(vec2 p) {
  if (uMerge.y > 0.5) {
    float e = max(0.35 / uDpr, 0.15);
    vec2 g = vec2(
      mergeSdf(p + vec2(e, 0.0)) - mergeSdf(p - vec2(e, 0.0)),
      mergeSdf(p + vec2(0.0, e)) - mergeSdf(p - vec2(0.0, e))
    );
    return length(g) > 1e-5 ? normalize(g) : vec2(0.0, 1.0);
  }
  return shapeGrad(p, uHalf, uExtent, uN);
}
vec2 gRimDir = vec2(0.0);
float gRimW = 0.0;
vec4 sampleAt(vec2 s) {
  vec2 uv = (s - uRegion.xy) / uRegion.zw;
  vec4 c = texture(uTex, vec2(uv.x, 1.0 - uv.y));
  if (gRimW >= 0.25) {
    vec2 d = gRimDir * gRimW;
    c = (texture(uTex, vec2((s - d - uRegion.xy) / uRegion.zw * vec2(1.0, -1.0) + vec2(0.0, 1.0))) +
         texture(uTex, vec2((s - d * 0.5 - uRegion.xy) / uRegion.zw * vec2(1.0, -1.0) + vec2(0.0, 1.0))) + c +
         texture(uTex, vec2((s + d * 0.5 - uRegion.xy) / uRegion.zw * vec2(1.0, -1.0) + vec2(0.0, 1.0))) +
         texture(uTex, vec2((s + d - uRegion.xy) / uRegion.zw * vec2(1.0, -1.0) + vec2(0.0, 1.0)))) * 0.2;
  }
  return c;
}
// QuartzCore mip blur: per-pixel radius grows inward from the rim, sampled
// with explicit LOD from the mipmapped sharp layer at the displaced position
// (displacement first, blur second). Weight structure transcribed from
// glass_background_base_tex: segments (d0,d1),(d1,d2),(d2,d3), per-segment
// f = saturate((dist-lo)/(hi-lo)), w = a0 - a1*f0 - a2*f1 - a3*f2, clamped.
float mipBlurW(float dist) {
  vec3 lo = uBlurD.xyz, hi = uBlurD.yzw;
  vec3 range = hi - lo;
  vec3 f;
  for (int i = 0; i < 3; i++) {
    float r = range[i];
    if (abs(r) < 1e-6) f[i] = dist < lo[i] ? 0.0 : 1.0;
    else f[i] = clamp((dist - lo[i]) / r, 0.0, 1.0);
  }
  return clamp(uBlurA.x - uBlurA.y * f.x - uBlurA.z * f.y - uBlurA.w * f.z, 0.0, 1.0);
}
vec4 sampleMip(vec2 s, float dist, vec2 n) {
  float w = mipBlurW(dist);
  float r = w * uMipBlur.x;
  vec2 suv = (s - uRegionSharp.xy) / uRegionSharp.zw;
  vec2 uv = vec2(suv.x, 1.0 - suv.y);
  float texW = float(textureSize(uSharp, 0).x);
  float rt = max(r * texW / max(uRegionSharp.z, 1e-3), 1e-3);
  float lod = max(0.0, log2(rt < 2.0 ? 1.0 + rt * 0.5 : rt));
  // One mip tap is a box filter whose sinc side lobes leak the backdrop's
  // high frequencies; cross taps at half-kernel radius approximate the
  // gaussian-ish kernel Apple's directional multi-tap produces.
  // Multi-scale kernel: mixing adjacent lods with spatially offset taps
  // smooths the binomial mip kernel toward the wide frost iOS shows.
  vec2 texel = vec2(1.0 / texW, 1.0 / float(textureSize(uSharp, 0).y));
  vec2 o = vec2(rt * 0.45) * texel;
  vec4 acc = textureLod(uSharp, uv, lod) * 0.5;
  acc += textureLod(uSharp, uv + vec2(o.x, 0.0), lod - 1.0) * 0.125;
  acc += textureLod(uSharp, uv - vec2(o.x, 0.0), lod - 1.0) * 0.125;
  acc += textureLod(uSharp, uv + vec2(0.0, o.y), lod + 1.0) * 0.125;
  acc += textureLod(uSharp, uv - vec2(0.0, o.y), lod + 1.0) * 0.125;
  // iOS frost leaks ~9% of the sharp signal coherently at every wavelength
  // (measured xcorr 0.94) — the kernel is a mixture, not a pure blur.
  return mix(textureLod(uSharp, uv, max(0.0, lod - 2.5)), acc, 0.9);
}
// Figma-style spectral sampling: eight triangularly weighted taps, with the
// color channels taken from the leading, center and trailing samples.
// aberrate_texture — binary-exact transcription from QuartzCore glassBackground IR:
// positive dir taps {1/3,2/3,1}: R weighted w, G weighted (1-w);
// negative dir taps {0,1/3,2/3,1}: G weighted (1-w), B weighted w.
// normalize rgb * <0.5, 1/3, 0.5>, alpha * 1/7.
vec4 sampleSpectral(vec2 s, vec2 disp, float amount) {
  vec2 dir = disp * amount;
  vec3 acc = vec3(0.0);
  float accA = 0.0;
  const float W1[3] = float[3](1.0/3.0, 2.0/3.0, 1.0);
  for (int i = 0; i < 3; i++) {
    float w = W1[i];
    vec4 c = sampleAt(s + dir * w);
    acc.r += c.r * w;
    acc.g += c.g * (1.0 - w);
    accA += c.a;
  }
  const float W2[4] = float[4](0.0, 1.0/3.0, 2.0/3.0, 1.0);
  for (int i = 0; i < 4; i++) {
    float w = W2[i];
    vec4 c = sampleAt(s - dir * w);
    acc.g += c.g * (1.0 - w);
    acc.b += c.b * w;
    accA += c.a;
  }
  return vec4(acc * vec3(0.5, 1.0/3.0, 0.5), accA * (1.0/7.0));
}
// Apple rim profile — binary-exact polynomial from glassBackground IR
float rimProfile(float x) {
  float t = clamp(x * 0.25 + 0.5, 0.0, 1.0);
  float h = t * 4.0 - 2.0;
  float h2 = h * h;
  float p = 0.00295448 * h2 - 0.0344543;
  p = p * h2 + 0.168213;
  p = p * h2 - 0.560546;
  p = p * h + 0.5;
  return p;
}
float rimBand(float x, float w) {
  return clamp(rimProfile(x + w) - rimProfile(x), 0.0, 1.0);
}
float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
vec3 setLum(vec3 c, float l) {
  c += l - lum(c);
  float L = lum(c), n = min(min(c.r, c.g), c.b), x = max(max(c.r, c.g), c.b);
  if (n < 0.0) c = L + (c - L) * L / max(L - n, 1e-5);
  if (x > 1.0) c = L + (c - L) * (1.0 - L) / max(x - L, 1e-5);
  return c;
}
// Figma blend modes: 0 normal 1 lighten 2 darken 3 luminosity 4 linear dodge 5 linear burn 6 multiply 7 screen
vec3 blend(vec3 b, vec3 s, float m) {
  if (m < 0.5) return s;
  if (m < 1.5) return max(b, s);
  if (m < 2.5) return min(b, s);
  if (m < 3.5) return setLum(b, lum(s));
  if (m < 4.5) return min(b + s, 1.0);
  if (m < 5.5) return max(b + s - 1.0, 0.0);
  if (m < 6.5) return b * s;
  return 1.0 - (1.0 - b) * (1.0 - s);
}
vec3 layer(vec3 c, vec4 f, float m) {
  if (m < -0.5 || f.a <= 0.0) return c;
  return mix(c, blend(c, f.rgb, m), clamp(f.a, 0.0, 1.0));
}
// Figma inner shadow, evaluated analytically on the shape SDF.
vec3 innerShadow(vec3 c, vec2 p, vec4 s, vec4 sc) {
  if (sc.a < -0.5) return c;
  float sd = sdf(p - s.xy * uScale) + s.w * uScale;
  float sigma = max(s.z * 0.5 * uScale, 0.5 / uDpr);
  float cov = 1.0 - smoothstep(-2.0 * sigma, 2.0 * sigma, sd);
  return layer(c, vec4(sc.rgb, 1.0 - cov), sc.a);
}
float cover(float d) { return clamp(0.5 - d * uDpr, 0.0, 1.0); }

vec3 measuredColor(vec3 c) {
  float n = max(uColorLut.w, 2.0);
  vec3 uv = (clamp(c, 0.0, 1.0) * (n - 1.0) + 0.5) / n;
  return texture(uColorLutTex, uv).rgb;
}


float measuredOuter(vec2 n, float dp) {
  if (uRimParams.w < 0.5) return 0.0;
  float theta = atan(n.y, n.x) - uRimAngle;
  if (theta < 0.0) theta += 6.28318530718;
  float x = theta / 6.28318530718 + 0.5 / 128.0;
  float row = clamp(dp / 4.0, 0.0, 1.0) * 15.0;
  float scheme = clamp(uRimParams.x, 0.0, 2.0);
  float y = (scheme * 16.0 + row + 0.5) / 48.0;
  float q = texture(uOuterLut, vec2(x, y)).r;
  return ((q * 320.0 - 160.0) / 255.0) * uRimParams.y;
}

float measuredRim(vec2 n, float e) {
  if (uRimParams.w < 0.5) return 0.0;
  float theta = atan(n.y, n.x) - uRimAngle;
  if (theta < 0.0) theta += 6.28318530718;
  float x = theta / 6.28318530718 + 0.5 / 128.0;
  float er = clamp(e / max(uRimParams.z, 0.001), 0.0, 3.0);
  float row = (er / 3.0) * 15.0;
  float y = (uRimParams.x * 16.0 + row + 0.5) / 48.0;
  float q = texture(uRimLut, vec2(x, y)).r;
  return ((q * 320.0 - 160.0) / 255.0) * uRimParams.y;
}


// ---- Apple glass_background pipeline (verbatim port of iOS 27 algorithm) ----
float apRamp(float x, float a, float b) { return abs(b - a) > 1e-6 ? clamp((x - a) / (b - a), 0.0, 1.0) : step(a, x); }
float apCirc(float s) { return 1.0 - sqrt(max((2.0 - s) * s, 0.0)); }
float apErfc(float x) {
  float y = x * 0.70710678, y2 = y * y;
  float e = sqrt(1.0 - exp(-y2 * (1.2732395 + 0.147 * y2) / (1.0 + 0.147 * y2)));
  return 0.5 - 0.5 * sign(y) * e;
}
vec4 apTex(vec2 sc, float r) {
  float lod = max(0.0, log2(max(r, 1e-3) < 2.0 ? max(r, 1e-3) * 0.5 + 1.0 : max(r, 1e-3))) + uApLod;
  vec2 uv = (sc - uRegionSharp.xy) / uRegionSharp.zw;
  return textureLod(uSharp, vec2(uv.x, 1.0 - uv.y), max(lod, 0.0));
}
vec3 apUn(vec4 c) { return c.a > 0.0 ? c.rgb / c.a : vec3(0.0); }
vec3 apM(vec3 c, int i) { return vec3(dot(uAp[i].rgb, c), dot(uAp[i + 1].rgb, c), dot(uAp[i + 2].rgb, c)) + vec3(uAp[i].w, uAp[i + 1].w, uAp[i + 2].w); }
float apLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec2 apN(vec2 p) {
  float eps = 0.5;
  vec2 gg = vec2(sdf(p + vec2(eps, 0.0)) - sdf(p - vec2(eps, 0.0)), sdf(p + vec2(0.0, eps)) - sdf(p - vec2(0.0, eps)));
  vec2 ng = length(gg) > 1e-5 ? normalize(gg) : vec2(0.0);
  vec2 ov = vec2(p.x, p.y * uHalf.x / max(uHalf.y, 1e-3));
  vec2 no = length(ov) > 1e-5 ? normalize(ov) : vec2(0.0);
  vec2 mixed = mix(ng, no, uAp[18].y);
  return length(mixed) > 1e-5 ? normalize(mixed) : vec2(0.0);
}
vec3 apFace(vec3 c) {
  float l = apLum(c);
  float kk = clamp(1.0 - l * uAp[12].w, 0.0, 1.0);
  vec3 cl = mix(vec3(kk * l), kk * c, (1.0 - kk) * 0.3 + 1.0);
  return apM(cl, 6);
}
float apRim(float d, float cov, vec2 n) {
  if (uAp[15].z <= 0.0 || cov >= 1.0) return 0.0;
  float fw = 1.0 / uDpr;
  float sv = d + uAp[13].y;
  if (sv >= 0.5 * fw) return 0.0;
  float w = (1.0 - cov) * clamp(-sv / fw + 0.5, 0.0, 1.0);
  float kk = dot(uAp[15].xy, n);
  vec2 x2 = clamp((vec2(kk, -kk) - uAp[15].w) / max(1.0 - uAp[15].w, 1e-6), 0.0, 1.0) * w;
  x2 /= max(uAp[13].x * (1.0 - x2) + 1.0, 1e-6);
  return x2.x + x2.y;
}
vec3 apGlass(vec2 p, vec2 screen, float d) {
  vec2 n = apN(p);
  float r1 = uAp[0].x * apCirc(clamp(-d * uAp[0].y, 0.0, 1.0));
  vec2 s1 = screen + r1 * n;
  float x = r1 + d;
  float R = (uAp[2].x - uAp[2].y * apRamp(x, uAp[3].x, uAp[3].y) - uAp[2].z * apRamp(x, uAp[3].y, uAp[3].z) - uAp[2].w * apRamp(x, uAp[3].z, uAp[3].w)) * uAp[1].z;
  vec3 c = apUn(apTex(s1, R));
  if (uAp[17].w + uAp[17].y + uAp[17].z > 0.0) {
    vec3 F = apUn(apTex(s1, uAp[17].x));
    c = mix(uAp[17].y * max(c, F) + uAp[17].z * min(c, F) + (1.0 - uAp[17].y - uAp[17].z) * c, F, uAp[17].w);
  }
  float w2 = uAp[1].w * apRamp(d, uAp[1].x, uAp[1].y);
  if (w2 > 0.0) {
    float r2 = uAp[0].z * apCirc(clamp(-d * uAp[0].w, 0.0, 1.0));
    c = mix(c, apUn(apTex(screen + r2 * n, R)), w2);
  }
  c = mix(c, apFace(c), uAp[16].w);
  float r3 = uAp[4].y * apCirc(clamp(-d * uAp[4].z, 0.0, 1.0));
  vec3 c3 = apM(apUn(apTex(screen + r3 * n, uAp[4].x)), 9);
  float q = uAp[5].z * apLum(c) + uAp[5].w;
  float amt = pow(q * q * apRamp(d, uAp[5].x, uAp[5].y), 2.0) * uAp[4].w;
  c = mix(c, c3, clamp(amt, 0.0, 1.0));
  return min(c, vec3(uAp[18].z));
}


void main() {
  vec2 local = vPos * uCanvasSize;
  vec2 p = local - uCenter;
  vec2 screen = uCanvasOrigin + local;
  float d = sdf(p);
  float px = 1.0 / uDpr;
  float a = cover(d) * uOpacity;

  float e0 = max(-d, 0.0);
  float bez0 = max(uBezel, 0.001);
  float nBand0 = max(max(bez0, uScale), max(max(uLens.y, uRimParams.w > 0.5 ? 3.0 * uRimParams.z : 0.0), uRim + uTouch.z * 0.15)) + 2.0 * px;
  vec2 n0 = vec2(0.0, 1.0);
  if (d > -nBand0 && d < 5.0 / uDpr) {
    vec2 g = sdfGrad(p);
    n0 = length(g) > 1e-5 ? normalize(g) : vec2(0.0, 1.0);
  }

  if (uAp[18].w > 0.5) {
    float d2 = sdf(p);
    float a2 = cover(d2) * uOpacity;
    vec4 g4 = vec4(0.0);
    if (a2 > 0.0) {
      vec3 ca = apGlass(p, screen, d2);
      float ds = sdf(p + uAp[14].zw);
      float ring = uAp[14].x * max(apErfc(ds / uAp[13].w) - apErfc((ds + uAp[13].z) / uAp[13].w), 0.0);
      g4 = vec4(clamp(ca, 0.0, 1.0) * a2, a2) * (1.0 - ring) + vec4(0.0, 0.0, 0.0, ring * a2);
    }
    if (uAp[16].x > 0.0 && a2 < 1.0) {
      float xs = clamp(sdf(p + vec2(uAp[14].y, uAp[16].z)) * uAp[16].y, -2.0, 2.0), uu = xs * xs;
      float e2 = (((0.002954 * uu - 0.03445) * uu + 0.1682) * uu - 0.5605) * xs + 0.5;
      g4.a += uAp[16].x * clamp(e2, 0.0, 1.0) * (1.0 - a2) * uOpacity;
    }
    float rimv = apRim(d2, cover(d2), apN(p));
    if (rimv > 1e-6) {
      float A = g4.a;
      vec3 sub = vec3(0.0);
      if (A < 1.0) {
        vec3 base = apUn(apTex(screen, 0.0));
        vec3 f = apFace(base);
        if (uAp[12].z > 0.5) f = uAp[12].x < 0.0 ? min(f, base) : max(f, base);
        g4.rgb += mix(base, f, uAp[16].w * rimv) * (1.0 - A);
        g4.a = A + (1.0 - A) * rimv * uAp[12].y;
        sub = base;
      }
      g4.rgb = (1.0 + uAp[12].x * rimv * (3.0 - 2.0 * g4.rgb)) * g4.rgb - (1.0 - g4.a) * sub;
    }
    o = g4;
    return;
  }
  // Outside terms contribute only inside the anti-aliased contour or beyond it.
  vec4 outside = vec4(0.0);
  if (a < 0.999) {
    if (uShadow.x > 0.0) {
      float ds = sdf(p - uShadow.zw);
      float sg = max(uShadow.y * 0.5, 0.5);
      outside.a = uShadow.x * (1.0 - smoothstep(-2.0 * sg, 2.0 * sg, ds));
    }
    if (uRimBurn.x < 1.0 || uRimBurn.y < 1.0) {
      float k = (1.0 - uRimBurn.x) * cover(d - uRimBurn.z * uScale);
      vec2 so = vec2(uRimBurn.w * uScale, 0.0);
      float sp = 0.75 * uScale;
      k += (1.0 - uRimBurn.y) * (cover(sdf(p - so) + sp) + cover(sdf(p + so) + sp));
      float bl = max(lum(sampleAt(screen).rgb), 0.05);
      float ka = clamp(k / bl, 0.0, 1.0);
      outside.a = 1.0 - (1.0 - outside.a) * (1.0 - ka);
    }
  }
  if (uRimParams.w > 0.5 && d > 0.0) {
    float dp = max(d, 0.0) * uDpr + 0.5;
    if (dp < 4.0) {
      vec2 suv = (screen - uRegionSharp.xy) / uRegionSharp.zw;
      vec4 bgp = texture(uSharp, vec2(suv.x, 1.0 - suv.y));
      vec3 bg = bgp.a > 0.0 ? bgp.rgb / bgp.a : vec3(0.0);
      vec3 delta = vec3(measuredOuter(n0, dp));
      float edgeAlpha = clamp(max(max(abs(delta.r), abs(delta.g)), abs(delta.b)) * 2.0, 0.0, 1.0);
      vec3 edgeColor = clamp(bg * edgeAlpha + delta, 0.0, 1.0);
      outside = vec4(edgeColor, edgeAlpha);
    }
  }
  outside *= uOpacity;
  if (a <= 0.0) { o = outside; return; }

  float e = e0;
  float bez = bez0;
  vec2 n = n0;

  float t = clamp(e / bez, 0.0, 1.0);
  float u = 1.0 - t;
  float up = pow(u, uProfile);
  float slope = pow(u, uProfile - 1.0) * pow(max(1.0 - up, 1e-3), (1.0 - uProfile) / uProfile) * (uThickness / bez);
  vec3 N = normalize(vec3(n * slope, 1.0));
  vec3 R = refract(vec3(0.0, 0.0, -1.0), N, 1.0 / uIor);
  vec2 disp = R.xy / max(-R.z, 0.08) * uThickness * uRefract;
  float outerMix = 0.0;
  vec2 outerDisp = vec2(0.0);
  if (uLens.w > 0.5) {
    gRimDir = n;
    gRimW = uRimBlur.x * pow(max(1.0 - e / max(uLens.y, 1e-3), 0.0), uRimBlur.y);
    float xr = clamp(e / max(uLens.y, 1e-3), 0.0, 1.0);
    float prof = sqrt(max(xr * (2.0 - xr), 0.0));
    disp = -n * uLens.x * pow(max(1.0 - prof, 0.0), max(uLens.z, 0.1) / 3.0);
    // QuartzCore's second edge sample uses runtime outer refraction 35/28,
    // opposite in sign to inner -60/20, mixed by refractionOpacity .6 over
    // the [-1,0]pt contour band. The 3/4 factor is the displacement-matrix
    // scale already baked into uLens.x, so keep custom lens depth proportional.
    float outerHeight = uLens.y * 1.4;
    float outerAmount = uLens.x * (35.0 / 60.0);
    float xo = clamp(e / max(outerHeight, 1e-3), 0.0, 1.0);
    float outerProf = sqrt(max(xo * (2.0 - xo), 0.0));
    outerDisp = n * outerAmount * max(1.0 - outerProf, 0.0);
    outerMix = clamp((d + uScale) / max(uScale, 1e-3), 0.0, 1.0) * 0.6;
  }
  if (uMagnify > 1.001) {
    vec2 magnifyShift = p * ((uMagnify - 1.0) / uMagnify);
    disp -= magnifyShift;
    outerDisp -= magnifyShift;
  }

  vec4 col;
  if (uDispersion > 0.001) col = sampleSpectral(screen + disp, disp, uDispersion);
  else if (uMipBlur.z > 0.5) {
    float bw = mipBlurW(d);
    vec4 bc = sampleAt(screen + disp);
    if (bw >= 0.999) col = bc;
    else {
      vec2 suv2 = (screen + disp - uRegionSharp.xy) / uRegionSharp.zw;
      vec4 sh2 = textureLod(uSharp, vec2(suv2.x, 1.0 - suv2.y), 0.7);
      col = mix(sh2, bc, min(bw / 0.6333, 1.0) * 0.935);
    }
  }
  else col = sampleAt(screen + disp);
  if (outerMix > 0.0) {
    vec4 outerCol;
    if (uDispersion > 0.001) outerCol = sampleSpectral(screen + outerDisp, outerDisp, uDispersion);
    else outerCol = sampleAt(screen + outerDisp);
    col = mix(col, outerCol, outerMix);
  }
  vec3 c = col.a > 0.0 ? col.rgb / col.a : vec3(0.0);
  if (uDetail.z > 0.5) {
    vec2 uv = (screen + disp - uRegionSharp.xy) / uRegionSharp.zw;
    vec4 sharp = texture(uSharp, vec2(uv.x, 1.0 - uv.y));
    vec3 hi = sharp.a > 0.0 ? sharp.rgb / sharp.a : vec3(0.0);
    float dy = dot(hi, vec3(0.2126, 0.7152, 0.0722)) - dot(c, vec3(0.2126, 0.7152, 0.0722));
    float gain = dy >= 0.0 ? uDetail.x : uDetail.y;
    if (uDetail.w > 0.5) {
      float gate = smoothstep(0.025, 0.085, abs(dy));
      gain *= dy >= 0.0 ? 0.75 + 0.60 * gate : gate;
    }
    c += (hi - c) * gain;
  }

  vec3 rimInput = c;
  if (uFaceCM.w > 0.5) {
    vec3 ycc;
    ycc.x = dot(c, vec3(0.212646, 0.715332, 0.0722046));
    ycc.y = dot(c, vec3(-0.114624, -0.385498, 0.5));
    ycc.z = dot(c, vec3(0.5, -0.454102, -0.0458069));
    float yy = uFaceCM.x + (uFaceCM.y - uFaceCM.x) * ycc.x;
    float cb = uFaceCM.z * ycc.y;
    float cr = uFaceCM.z * ycc.z;
    c = vec3(yy + 1.575195 * cr, yy - 0.187378 * cb - 0.468018 * cr, yy + 1.855469 * cb);
    c = c * (1.0 - uFaceFill.a) + uFaceFill.rgb * uFaceFill.a;
  }
  if (uLens.w > 0.5 && uFaceCM.w < 0.5) {
    float Y = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float x = clamp(Y, 0.0, 1.0) * 4.0;
    int i = int(min(floor(x), 3.0));
    float f = x - float(i);
    if (uTint.w > 0.5) {
      vec3 exact = mix(uTintLut[i], uTintLut[i + 1], f);
      if (uTint.w < 1.5) c = exact;
      else {
        float ly = max(dot(exact, vec3(0.2126, 0.7152, 0.0722)), 0.02);
        float lt = max(dot(uTint.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.02);
        c = clamp(uTint.rgb * (ly / lt), 0.0, 1.0);
      }
    } else if (uColorLut.x > 0.5) {
      c = clamp(measuredColor(c), 0.0, 1.0);
    } else {
      float Yo = mix(uLut[i], uLut[i + 1], f);
      c = clamp(Yo + (c - Y) * uLutSat, 0.0, 1.0);
    }
  }
  c = mix(vec3(lum(c)), c, uSaturation);
  c = (c - 0.5) * uContrast + 0.5;
  c *= uBrightness;
  c = clamp(c, 0.0, 1.0);

  c = layer(c, uF0, uFM.x);
  c = layer(c, uF1, uFM.y);
  c = layer(c, uF2, uFM.z);
  c = layer(c, uF3, uFM.w);
  c = innerShadow(c, p, uS0, uSC0);
  c = innerShadow(c, p, uS1, uSC1);
  c = innerShadow(c, p, uS2, uSC2);
  if (uStrokeW > 0.0) c = mix(c, uStroke.rgb, uStroke.a * (1.0 - cover(d + uStrokeW * uScale)));

  // Figma "Light": angle + intensity drive the specular rim and glare
  float rimMask = 1.0 - smoothstep(0.0, uRim + px, e);
  if (uRimParams.w > 0.5) {
    if (e < 3.0 * uRimParams.z) {
      float rv = measuredRim(n, e);
      if (rv > 0.0) {
        float ry = clamp(dot(rimInput, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
        float rs = uRimParams.x < 0.5 ? 1.0 - pow(ry, 4.0) : uRimParams.x < 1.5 ? 1.28 - 0.56 * ry - 0.72 * pow(ry, 4.0) : 1.38 - 0.76 * ry + 0.17 * ry * ry;
        rv *= clamp(rs, 0.0, 1.5);
      }
      c += vec3(rv);
    }
  } else {
    // Apple key/fill highlight: per-side angular sharpening (fields 51-56)
    float proj = dot(n, uLight);
    float spread = 0.3;
    float keyS = clamp((proj - spread) / max(1.0 - spread, 1e-4), 0.0, 1.0);
    float fillS = clamp((-proj - spread) / max(1.0 - spread, 1e-4), 0.0, 1.0);
    float rim = rimMask * (0.22 + 0.78 * (keyS + 0.6 * fillS));
    vec3 L3 = normalize(vec3(uLight, 0.45));
    vec3 refl = reflect(vec3(0.0, 0.0, -1.0), N);
    float spec = pow(max(dot(refl, L3), 0.0), 18.0) + 0.6 * pow(max(dot(refl, vec3(-L3.xy, L3.z)), 0.0), 18.0);
    float glare = spec * smoothstep(1.0, 0.0, t) * uGlare;
    c += vec3(1.0) * (rim + glare) * uLightIntensity;
  }
  // Touch glow: soft light under the finger that also brightens the nearby rim.
  if (uTouch.w > 0.001) {
    float r = max(uTouch.z, 1.0);
    float q = length(local - uTouch.xy) / r;
    float glow = exp(-q * q * 2.0);
    c = mix(c, vec3(1.0), uTouch.w * (0.16 * glow + 0.5 * rimMask * exp(-q * q)));
  }

  c = clamp(c, 0.0, 1.0);
  o = vec4(c * a, a) + outside * (1.0 - a);
}`;

// Apple's exact 13-tap pyramid kernel (from QuartzCore BlurStateCompute):
// taps at 1.960085 and 3.920676 texels, weights sum to 1.
export const AP_K = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uScale;
uniform vec2 uTexel;
vec4 S(vec2 uv, vec2 d) { return textureLod(uTex, uv + d, 0.0); }
void main() {
  vec2 uv = vec2(vPos.x * uScale.x, 1.0 - vPos.y * uScale.y);
  vec2 a = uTexel * 1.960085, b = uTexel * 3.920676;
  o = 0.105497 * S(uv, vec2(0.0))
    + 0.090186 * (S(uv, vec2(a.x, 0.0)) + S(uv, vec2(-a.x, 0.0)) + S(uv, vec2(0.0, a.y)) + S(uv, vec2(0.0, -a.y)))
    + 0.077098 * (S(uv, a) + S(uv, -a) + S(uv, vec2(a.x, -a.y)) + S(uv, vec2(-a.x, a.y)))
    + 0.056341 * (S(uv, vec2(b.x, 0.0)) + S(uv, vec2(-b.x, 0.0)) + S(uv, vec2(0.0, b.y)) + S(uv, vec2(0.0, -b.y)));
}`;
