# Liquid Glass, reverse engineered: the research record

How this library was built — what we extracted from Apple's iOS 27 binaries byte by byte,
what we measured on device, what we borrowed from other recreations, and what remains open.
Numbers below are **measured** (read from Apple binaries or a running iOS 27 Simulator),
**inferred** (validated numerically/visually but not directly extracted) or **authored** (ours).
They are never mixed silently.

---

## 1. Why not eyeballing

The first iteration of this library was tuned by eye against screenshots. It never passed
a mean RMSE of ~10 against the simulator and, more importantly, it did not *move* like the
real material — because the look is produced by a specific displacement field, not by a
blur-plus-highlight stack. The turning point was decoding the actual implementation.

## 2. The extraction pipeline

### 2.1 Binaries

Apple ships the glass renderer inside three binaries in the iOS 27 Simulator runtime:

| Binary | What it contains |
|---|---|
| `QuartzCore.framework/default.metallib` | Compiled Metal shaders: `glass_background_*`, `glass_foreground_*`, `supercircle_sdf*`, the SDF generator passes |
| `RenderBox.framework` | `RB::GlassBackgroundFilter` / `RB::GlassForegroundFilter` — the CPU-side filter objects that pack uniforms and expose `input*` keys |
| `UIKitCore` | `_UILiquidLensView`, `_GlassGroupView`, `UIGlassEffect` — the layer-tree wiring |

The simulator's shared cache (`dyld_sim_shared_cache_arm64`) was extracted with
[`ipsw`](https://github.com/blacktop/ipsw). Standalone cache-extracted binaries cannot be
`class-dump`ed (selectors live in the shared cache), so Objective-C layout came from runtime
introspection inside the simulator instead.

### 2.2 Metal shader recovery

`default.metallib` stores LLVM AIR bitcode in 20-byte wrappers that start with the magic
bytes `de c0 17 0b`; the bitcode length is a u32 at wrapper offset +12. Scanning the file
for that magic yields every shader module, which `llvm-dis` (Homebrew LLVM) disassembles to
readable IR. The disassembled modules live in `reference/reversing/` and the full annotated
record is in [`reference/reversing/REVERSE_FACTS.md`](../reference/reversing/REVERSE_FACTS.md).

### 2.3 Runtime introspection

A probe app (`reference/ios-app/App.swift`) creates a real `UIVisualEffectView` with
`UIGlassEffect` in the iOS 27 Simulator, walks the layer tree, and dumps every
`CAFilter` input value through `valueForKey`. This is how the exact shipping parameter
values were captured — not the filter defaults, the values UIKit actually sets.

## 3. What Apple actually does

### 3.1 Architecture

One `UIVisualEffectView + UIGlassEffect` becomes, at runtime:

```
CABackdropLayer  (CAFilter: glassBackground)   ← refraction + blur + material
  └ CASDFLayer / CASDFElementLayer             ← shape field + edge highlight
sibling CASDFLayer (vibrantColorMatrix)        ← vibrancy
CAPortalLayer                                  ← content clipping
```

The signed distance field is generated on the GPU by `CASDFGenerator` passes:
`encodedDistance = (signedDistance + 0.5 − nearestAlpha) · scale + bias`, normals encoded
`scale .5 / bias .5` for normalized output.

### 3.2 Continuous corners — the supercircle SDF

Apple does not use a rounded rectangle, nor the classic squircle exponent fit. QuartzCore's
`supercircle_sdf` takes the public corner radius and expands it internally by the constant
**1.5286649465560913**, then evaluates a polynomial-corrected radial distance:

```
ratio  = min(q)/max(q)
poly   = ((((3.15601 − ratio·0.926054)·ratio − 3.64122)·ratio + 1.26803)·ratio + 0.268531)
z      = len(q) + 1 − 1/max(1 − ratio² · clamp(len(q),0,1) · poly, 1e−5)
alt    = length(max(q·1.5286649465560913 − .528665, 0)) · .6541655659675598 + .3458344340324402
```

`z` and `alt` are two corner-curvature algorithms blended by a per-axis `style` vector.
This exact math — polynomials, constants and all — is what `src/render/shaders.js` implements
in `appleSupercircleSdf`. The visual difference is most visible at capsule ends and large
radii, where a rounded rect pinches and a squircle bulges.

### 3.3 The refraction lens

`glass_background_all` computes, per fragment at signed distance `d` inside the rim band:

```
x    = saturate(−d · inv_height)         // 0 at rim → 1 at band inner edge
prof = sqrt(x · (2 − x))                 // circular-arc profile
disp = amount − prof·amount + d          // displacement along the outward normal
```

The sqrt profile is a circle cross-section: the bevel is a quarter-round, not an arbitrary
ease. The live UIKit inputs (measured, identical across tested sizes/variants):

| input | value | input | value |
|---|---|---|---|
| `innerRefractionAmount` | −60 | `outerRefractionAmount` | 35 |
| `innerRefractionHeight` | 20 | `outerRefractionHeight` | 28 |
| `refractionDistance0/1` | −1 / 0 | `refractionOpacity` | 0.6 |
| `blurRadius` | 5 (raw 20) | `blurOpacity0..3` | .6333, .3167, .5, 1 |
| `blurDistance0..3` | −70, −1, 0, 0 | `bleedAmount/Height/BlurRadius` | 49 |
| `bleedOpacity` | .3958333 | `shadowRadius` | 19.8333 |

Two corrections the raw numbers need before they match pixels (inferred, validated):

- `displacement_mat` scaling: the effective inner amplitude is `−60 · 0.75 = −45` pt.
- RenderBox multiplies Gaussian radii by exactly **.375** after copying the layer config —
  `inputBlurRadius 5 → raw 20 → packed 7.5` shader units.

The outer lens is a second sample of opposite sign (35/28), mixed by `refractionOpacity .6`
only across the `[−1, 0]` pt contour band — this is what produces the bright edge-echo rim.

### 3.4 The material — YCbCr tone mapping

Regular glass is not a white overlay. `RB::ColorMatrix::set_ycc_composite` converts the
backdrop RGB → YCbCr, remaps luma `black 0.4 → white 1.03`, scales chroma by saturation 1.2,
converts back, and composites a white fill at alpha 0.2:

```
ycc.x = .212646R + .715332G + .0722046B
Y'    = .4 + (1.03 − .4)·Y
Cb'   = 1.2·Cb    Cr' = 1.2·Cr
out   = rgb(Y'Cb'Cr') · .8 + white · .2
```

This is why real regular glass lifts blacks to a milky floor while keeping saturated colors
alive — a white overlay cannot do both. Implemented verbatim in the shader (`uFaceCM`).

### 3.5 The mip-blur pyramid

Blur in the interior is distance-dependent: `blurAlpha/dist` coefficient pairs weight
multiple LOD samples of a mip pyramid. Apple's exact LOD choice inside
`glass_background_base`:

```
lod = max(0, log2(radius < 2 ? 1 + radius·0.5 : radius))
```

A direct transcription regressed the visual match (RMSE 13.3 → 19.5) because the pyramid
construction and texture-scale interpretation are still missing — documented in
`NOTES.md` as a rejected experiment. Until that pipeline is fully decoded, the shader uses
size-dependent **effective** lens laws measured on the simulator (regular: amplitude
`min(17, 0.1·size)`, height 27 pt; clear: `min(42.5, .475·size)` / `min(23.5, 7+.27·size)`),
plus a 4 px normal-direction rim-footprint average that reproduces the softened rim look
the mip chain produces.

### 3.6 Foreground / edge lighting

`glass_foreground_*` (fully decoded in `reference/reversing/DEODED_ALGORITHMS.md`) computes
the inner highlight band: refraction/aberration amounts with height falloffs, edge opacity
`edge_start/end` coverage, edge coverage `saturate(0.5 − d/max(fwidth(d),1e−4)) · shapeAlpha`.

## 4. From Metal to WebGL2

Browser constraints shape the port:

1. **WebGL cannot read page pixels.** Arbitrary DOM behind the glass is rasterized
   dependency-free through an SVG `<foreignObject>` snapshot (`src/render/domlayer.js` —
   glass marks itself transparent in the clone) and composited into the backdrop texture
   before blurring, so text and images are refracted like the bitmap background.
2. **One shared screen-space overlay** composites all glass in document order, so nested
   and overlapping glass refract each other correctly. Large independent surfaces can opt
   into `'element'` compositing for animation performance. Scissor-erased incremental
   updates avoid full-viewport redraws; Firefox's `preserveDrawingBuffer` penalty forces a
   full-redraw path there.
3. **Scroll freeze**: during scrolling the finished overlay is moved by the compositor as a
   texture transform instead of re-rendering per frame; the exact re-anchor happens on
   settle. iOS Simulator scroll: ~30/59 ms → **17.5/20 ms** avg/p95.
4. Springs are Apple's documented response/damping form; press/inertia curves were measured
   frame-by-frame from iOS screen recordings (knob stop: −5.2% width/+5.3% height at ~0.2 s,
   rebound +0.7%).

## 5. Measured results

RMSE against simulator screenshots (per-pixel, 0–255 scale, full-scene mean):

| scene | light | dark |
|---|---|---|
| pattern | 12.5 | 11.7 |
| blobs | 5.0 | 3.9 |

Frame times (avg/p95 ms, 60 fps = 16.7):

| browser | scroll | interaction |
|---|---|---|
| Chrome desktop | 16.6 / 19.9 | 16.7 / 20.9 (slider drag) |
| Safari macOS | 16.6 / 19.0 | — |
| Firefox | 16.7 / 18.7 | — |
| iOS Safari (Simulator) | 17.0 / 19.0 | — |

## 6. What we share with — and took from — other recreations

Two independent open implementations are worth reading:

- **[shayann07/liquidglass](https://github.com/shayann07/liquidglass)** (Compose/Skia) is the
  most serious prior measurement effort. Their optical model — displacement-first,
  blur-second; blur radius zero at the rim growing inward; wide-epsilon gradient with
  axis-fade confidence; Snell-exact self-bounding bend; padded opaque backdrop contract —
  matches what the Apple binaries confirm. Their key authored choices (superellipse bevel
  height field, exact-Snell normalization) parallel Apple's sqrt circular profile. Their
  observation that real UI glass shows almost no chromatic rainbow agrees with our
  channel measurements (< 0.3 pt channel split). What they could not do on Android —
  decode the actual shaders — is what this project adds.
- **[zakisheriff/Liquid-Glass](https://github.com/zakisheriff/Liquid-Glass)** (React) is
  SVG-filter based and visually approximate, but its component coverage is the right target:
  menu that grows out of its button, bottom sheet with detents, Control Center sliders,
  search field. Those components are on our roadmap; the optics here are strictly deeper.

## 7. Open problems

1. Exact mip-pyramid construction for the distance-weighted interior blur (the last big
   visual delta on regular material).
2. Direct extraction of `sdf-distance-scale/bias` (the 0.75 displacement scale is validated
   but not yet read from memory).
3. Per-variant runtime inputs for dark scheme and small/clear variants (the probe currently
   reads identical values; UIKit likely mutates them later).
4. `_UILiquidLensViewSmallVariantSpec` numeric field mapping.
5. Continuous-corner `style` vector semantics — the second curvature algorithm is decoded
   but its inputs are not yet mapped.

The raw evidence lives in `reference/reversing/`; rejected experiments and their numbers
are in `NOTES.md`; the running hypotheses→results log follows the guide in `docs/AGENT_GUIDE.md`.

## Component measurements (iOS 27 Simulator, 29 Nov 2026)

Captured with the probe app (`SCREEN=sheet|alert`) over the standard pattern background:

| Component | Measurement |
|---|---|
| Alert bounds | width 270pt centered horizontally; vertical center ≈ 453pt (slightly below screen center) |
| Alert material | heavily frosted: over red rgb(145,59,54) interior shows rgb(255,157,145) — consistent with a white fill of alpha ≈ 0.48 over a strongly blurred backdrop, far frostier than regular glass (fill 0.2) |
| Alert backdrop | **no dimming scrim** in light mode — rows behind are undimmed |
| Sheet layout | floats inset **8pt from every screen edge** (left/right/bottom), all corners continuously rounded — not edge-to-edge, not flat-bottomed |
| Sheet material (`.regularMaterial`) | nearly opaque: rgb(244,245,244) over any background in light mode |
| Sheet detent | `.fraction(0.4)` measured height ≈ 340pt of 874 (0.39) |

iOS 27 alerts are redesigned versus iOS ≤18: **left-aligned** title/message, actions are **separate capsule glass buttons** (46pt tall, 23pt corner radius, 9pt gap) embedded in the card — the classic hairline-divided action rows are gone. Dark-mode alerts are far more transparent than light-mode ones. These feed `GlassAlert`'s `fills: [['normal','#ffffff',0.48]]` override and `GlassSheet`'s
8pt floating inset. The alert's blur radius is part of the mip-blur pipeline still being
transcribed — without it the alert reads too transparent despite the correct fill.

## Figma renderer disassembly (November 2026)

Figma's editor renderer (`fullscreen-wasm/compiled_wasm.wasm`, ~55 MB
decompressed) embeds the complete unobfuscated GLSL/WGSL source of its glass
shaders as string constants, including a dedicated `RenderNodeOp::GLASS` node
type with `GLASS_FRAGMENT`/`GLASS_ARBITRARY_SHAPE_FRAGMENT` pipeline variants.
Facts extracted from the rect-corner fragment shader (`glassRectCornerInfo`):

**Architecture**: the glass node does NOT blur. It receives a pre-composited,
pre-blurred backdrop texture (`input=COMPOSITED_BACKDROP`; Figma's separate
`BACKGROUND_BLUR` node produces it). The shader only refraction-displaces,
aberrates and lights that input. This matches the QuartzCore architecture of
separate blur feeding the glass shader.

**Displacement** (rect-corner variant): `r = ramp(-refractionDistance -
bevelSize, -bevelSize, sdf)`, `mag = clamp(pow(r, 3.5) * refractionDistance *
refractionIntensity, ±0.999 * refractionDistance)`, then inside the bevel band
the magnitude blends toward a CONSTANT `refractionIntensity * 0.2 * max` via
`mix(mag, const, ramp(-bevelSize, -bevelSize*0.3, sdf))`. Direction is the exact
corner-squircle normal mixed toward the radial direction by `splay`. Compare:
Apple's iOS binary uses a sqrt lens profile `amount*(1-saturate(sqrt((2-x)*x)))`
— different curve family, same displacement-first architecture.

**Chromatic aberration**: 8 taps spread along the displacement vector itself,
triangular weights `1-|2t|`, R sampled at +0.5 offset, G at center, B at -0.5,
scaled by the `chromaticAberration` uniform. (iOS materials show essentially no
dispersion in measurements; Figma exposes it as a user control.)

**Rim lighting**: `key = smoothstep(0.35, 1, dot(normal, -lightDir)) *
bevelBand * lightIntensity`, `fill = same with +lightDir, * 0.6`, light angle
adjusted by `+pi/2` and frame rotation; plus a faint inner directional sheen
`dot(dir, lightDir) * ramp(...)^2 * 0.05`. Structurally the same key/fill pair
the QuartzCore binary implements (key/fill highlight inputs measured live).

**Corner smoothing**: exact signed distance to parametric cubic-bezier squircle
corners — cubic root solver plus Newton refinement per corner, per-corner radii
and smoothing parameters. Same mathematical family as Apple's continuous
corners but solved exactly at runtime rather than via Apple's precomputed
supercircle SDF textures.

**Arbitrary-shape variant**: displacement direction/magnitude come from a
heightmap texture; magnitude exponent `pow(|t|, 1.4)` on the normalized height,
same ±0.999 clamp and bevel-constant blend.

Implication for this library: our architecture (separable blur layer feeding a
refraction shader, sqrt lens, key/fill rim) is the same shape as both
implementations; the remaining differences are curve exponents and weights,
which we take from the Apple binary rather than Figma where they conflict,
since the target is pixel-parity with iOS/macOS, not with Figma.

### Host-side filter setup (QuartzCore `CAFilterContext::glass_background_filter`, ARM64 disassembly)

The CAFilter inputs are repacked host-side before reaching the shader:
- `inputBlurRadius` is scaled by ×4×0.375 (×1.5): the iOS 27 input of 5 becomes a 7.5pt maximum radius, so the wide visual frost cannot come from the shader radius alone.
- A `gaussian_expansion_factor` scales the mip pyramid generation — mip levels approximate gaussians that widen faster than a box-filtered chain, which is where most of the frost width comes from.
- Height inputs are inverted host-side (`1/Height`) — the shader multiplies depth by the inverse.
- Variant bits select aberration/bleed/shadow paths from nonzero inputs; one shader serves all materials.
