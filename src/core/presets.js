// Materials taken from Apple's iOS 27 Figma UI kit (Materials page): the "Glass" effect
// parameters plus the layer stack Apple puts around it ("Fill + Shadow" below, inner
// shadows on top). Lengths are CSS px, Figma 0..100 values are kept as-is.
const RIM = (outline, side) => ({ outline, side, spread: 0.5, offset: 1.25 });
const HI = (v) => [
  { mode: 'linear-dodge', color: [v, v, v], offset: [0, -40], blur: 10, spread: -40 },
  { mode: 'linear-dodge', color: [v, v, v], offset: [0, 40], blur: 10, spread: -40 },
];
const BURN = { mode: 'linear-burn', color: [0.902, 0.902, 0.902], offset: [0, 40], blur: 30, spread: -40 };

// Measured on the iOS 27 simulator with tools/probe (ramp/flat backdrops):
// lens: the glass samples the backdrop r(e) = A * (1 - e/b)^3 pt further inward at
// distance e from the edge, A = min(aMax, aK * size), b = min(bMax, b0 + bK * size),
// size = shorter side. tone: 5-point curve on Rec.709 luma (inputs 0,64,128,192,255)
// for small (<=60pt) and large (>=150pt) shapes, chroma scaled by sat. No dispersion.
const LENS_CLEAR = { aK: 0.475, aMax: 42.5, b0: 7, bK: 0.27, bMax: 23.5 };
const LENS_REGULAR = { aK: 0.1, aMax: 17, b0: 27, bK: 0, bMax: 27 };
const TONE = {
  regular: {
    light: { small: [133, 164, 194, 224, 252], large: [136, 170, 202, 231, 254], sat: 0.95 },
    dark: { small: [32, 89, 134, 165, 184], large: [32, 81, 116, 129, 122], sat: 1.2 },
  },
  clear: {
    light: { small: [32, 93, 154, 215, 255], large: [32, 93, 154, 215, 255], sat: 1.06 },
    dark: { small: [32, 93, 154, 215, 255], large: [32, 93, 154, 215, 255], sat: 1.06 },
  },
};
// Regular's tone adapts to the backdrop, which confounds its ramp decode; its lens
// visibly matches Clear on real content, so both use LENS_CLEAR.
// blur: backdrop sigma (pt) = clamp(min + (size - start) * slope, min, max)
const BLUR_REGULAR = [9.5, 60, 0.021, 12];
const BLUR_CLEAR = [1.2, 0, 0, 1.2];
// Measured .regular.tint(.blue) response on flat probes. It is almost exactly a
// function of backdrop luma: chroma is collapsed and each output channel follows
// these 0/64/128/192/255 curves.
const TINT_BLUE = {
  light: [0,106,206, 0,114,219, 0,121,231, 0,128,243, 0,136,254],
  dark: [0,145,255, 10,148,253, 20,151,251, 26,154,250, 30,155,250],
};
export const MEASURED = {
  regular: { lens: LENS_REGULAR, tone: TONE.regular, blur: BLUR_REGULAR },
  small: { lens: LENS_REGULAR, tone: TONE.regular, blur: BLUR_REGULAR },
  clear: { lens: { ...LENS_CLEAR, edgeBlur: [4, 2] }, tone: TONE.clear, blur: BLUR_CLEAR },
  tabSelection: {
    lens: LENS_CLEAR,
    tone: {
      light: { small: [95, 132, 167, 202, 235], large: [95, 132, 167, 202, 235], sat: 1.15 },
      dark: { small: [3, 54, 94, 122, 137], large: [3, 54, 94, 122, 137], sat: 1.2 },
    },
    blur: BLUR_REGULAR,
  },
};

export const MATERIALS = {
  regular: {
    light: { angle: 0, intensity: 25 }, refraction: 70, depth: 30, dispersion: 20, frost: 16, splay: 20,
    light_: {
      // fitted to the iOS 27 simulator (tools/calibrate.py)
      params: {frost: 21.0, refraction: 18.0, depth: 38.0, fillStrength: 0.7, saturation: 1.6, brightness: 1.14, glare: 1.6, rimWidth: 1.1, light: {intensity: 1.0}},
      fills: [['lighten', '#ffffff', 0.7], ['darken', '#bfbfbf', 0.1]],
      inner: HI(0.157), rim: RIM(0.859, 0.859), shadow: [0.10, 48, 0, 8],
    },
    dark_: {
      // fitted to the iOS 27 simulator (tools/calibrate.py)
      params: {frost: 28.0, refraction: 24.0, depth: 36.0, fillStrength: 0.1, saturation: 1.25, brightness: 1.06, glare: 1.2, rimWidth: 1.4, light: {intensity: 13.0}},
      fills: [['luminosity', '#1a1a1a', 0.7], ['luminosity', '#1a1a1a', 0.9], ['lighten', '#1a1a1a', 1]],
      inner: HI(0.102), rim: RIM(0.651, 0.651), shadow: [0.13, 48, 0, 8],
    },
  },
  // Buttons, tab bars, toolbars ("Liquid Glass - Regular - Small").
  small: {
    light: { angle: 0, intensity: 25 }, refraction: 70, depth: 30, dispersion: 20, frost: 6, splay: 20,
    light_: {
      fills: [['normal', '#000000', 0.25], ['normal', '#ffffff', 0.25], ['linear-dodge', '#444444', 0.6], ['luminosity', '#f8f8f8', 0.2]],
      inner: [BURN, ...HI(0.157)], rim: RIM(0.91, 0.816), shadow: [0.02, 15, 0, 8],
    },
    dark_: {
      fills: [['luminosity', '#999999', 0.17]],
      inner: [BURN, ...HI(0.102)], rim: RIM(0.651, 0.651), shadow: [0.04, 15, 0, 8],
    },
  },
  clear: {
    light: { angle: 0, intensity: 40 }, refraction: 70, depth: 30, dispersion: 20, frost: 6, splay: 20,
    light_: {
      // fitted to the iOS 27 simulator (tools/calibrate.py)
      params: {frost: 7.0, refraction: 100, depth: 26.0, fillStrength: 1.25, saturation: 1.1, brightness: 1, glare: 0, rimWidth: 2.0, light: {intensity: 16.0}},
      fills: [['linear-dodge', '#101010', 1], ['luminosity', '#ffffff', 0.04]],
      inner: HI(0.157), rim: RIM(0.8, 0.816), shadow: [0.02, 15, 0, 8],
    },
    dark_: {
      // fitted to the iOS 27 simulator (tools/calibrate.py)
      params: {frost: 7.0, refraction: 100, depth: 26.0, fillStrength: 1.25, saturation: 1.1, brightness: 1, glare: 0, rimWidth: 2.3, light: {intensity: 20.0}},
      fills: [['linear-dodge', '#101010', 1], ['luminosity', '#ffffff', 0.04]],
      inner: HI(0.102), rim: RIM(0.651, 0.651), shadow: [0.04, 15, 0, 8],
    },
  },
  // Pressed slider / toggle knob.
  knob: {
    light: { angle: 0, intensity: 0 }, refraction: 80, depth: 7, dispersion: 0, frost: 0, splay: 0,
    light_: { fills: [['normal', '#ffffff', 0.09]], inner: [], rim: RIM(1, 1), shadow: [0.12, 13, 0, 6], stroke: ['#cccccc', 0.5] },
    dark_: { fills: [['normal', '#ffffff', 0.09]], inner: [], rim: RIM(1, 1), shadow: [0.12, 13, 0, 6], stroke: ['#cccccc', 0.5] },
  },
};
// The selected TabView pill uses the small-control geometry and lighting, but
// has its own measured material response.
MATERIALS.tabSelection = {
  light: MATERIALS.small.light,
  light_: MATERIALS.small.light_,
  dark: MATERIALS.small.dark,
  dark_: MATERIALS.small.dark_,
};

// Prominent / tinted glass: white backing at 94% with the tint linear-burned on top.
export function tintedFills(tint) {
  return [['normal', '#ffffff', 0.94], ['linear-burn', tint, 1]];
}

export const BLEND_MODES = ['normal', 'lighten', 'darken', 'luminosity', 'linear-dodge', 'linear-burn', 'multiply', 'screen'];

// Engine tuning that turns Figma's 0..100 controls into shader quantities.
export const ENGINE = { ior: 1.5, refractionGain: 1.4, dispersionGain: 0.75, frostToSigma: 1 / 28, rim: 1.1, glare: 1.6, lightGain: 0.8, fillStrength: 0.55 };

// Flatten a material (+ user overrides) into the parameter set the renderer consumes.
export function resolveMaterial(variant = 'regular', scheme = 'light', over = {}) {
  const m = MATERIALS[variant] || MATERIALS.regular;
  const look = { ...(scheme === 'dark' ? m.dark_ : m.light_) };
  const tuned = look.params || {};
  const light = { ...m.light, ...(tuned.light || {}), ...(over.light || {}) };
  const q = { ...m, ...tuned, ...over, light };
  if (over.tint) { look.fills = tintedFills(over.tint); look.fillStrength = 1; }
  const fills = over.fills || look.fills;
  return {
    variant, scheme,
    refraction: q.refraction, depth: q.depth, dispersion: q.dispersion, frost: q.frost, splay: q.splay, light,
    fills, inner: over.inner || look.inner, rim: { ...look.rim, ...(over.rim || {}) },
    shadow: over.shadow || look.shadow, fillStrength: over.fillStrength ?? (over.tint ? 1 : q.fillStrength ?? look.fillStrength), stroke: over.stroke || look.stroke || null,
    saturation: q.saturation ?? (variant === "clear" ? 1.2 : variant === "knob" ? 1 : 1.5), brightness: q.brightness ?? 1, contrast: q.contrast ?? 1,
    ior: q.ior ?? ENGINE.ior, glare: q.glare ?? ENGINE.glare, rimWidth: q.rimWidth ?? ENGINE.rim, lightBase: m.light.intensity, lightBaseAngle: m.light.angle,
    depthBase: { ...m, ...tuned }.depth, splayBase: { ...m, ...tuned }.splay,
    tint: over.tint,
    tintLut: over.tint ? TINT_BLUE[scheme] : null,
    measuredCapable: !!MEASURED[variant],
    measured: over.measured === false ? null : MEASURED[variant] ? { lens: MEASURED[variant].lens, tone: { ...MEASURED[variant].tone[scheme], ...(over.tone || {}) }, blur: over.blur, blurLaw: over.blurLaw || MEASURED[variant].blur, detail: over.detail, colorLut: over.colorLut ?? !over.tone, gain: ((over.refraction ?? 70) / 70) * ((1 - 1 / (q.ior ?? ENGINE.ior)) / (1 - 1 / ENGINE.ior)) } : null,
  };
}

const named = {
  white: [1, 1, 1], black: [0, 0, 0], blue: [0, 0.533, 1], red: [1, 0.22, 0.235], green: [0.204, 0.78, 0.349],
  orange: [1, 0.553, 0.157], yellow: [1, 0.8, 0], pink: [1, 0.176, 0.333], purple: [0.796, 0.188, 0.878], teal: [0, 0.765, 0.816],
};

// Accepts [r,g,b,a] (0..1), '#rrggbb[aa]', 'rgba(...)', or a named iOS colour.
export function toRGBA(v, alpha = 1) {
  if (!v) return [0, 0, 0, 0];
  if (Array.isArray(v)) return v.length === 4 ? v : [...v, alpha];
  if (named[v]) return [...named[v], alpha];
  if (v[0] === '#') {
    let h = v.slice(1);
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = parseInt(h, 16);
    if (h.length === 8) return [((n >>> 24) & 255) / 255, ((n >>> 16) & 255) / 255, ((n >>> 8) & 255) / 255, (n & 255) / 255];
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha];
  }
  const m = /rgba?\(([^)]+)\)/.exec(v);
  if (m) {
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat);
    return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : alpha];
  }
  return [0, 0, 0, 0];
}
