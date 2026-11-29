# iOS 27 Liquid Glass reverse-engineering facts

Local proprietary artifacts (do not commit/copy wholesale):
- Extracted LLVM IR: `/Users/devin/repos/liqiud-glass-v2/reference/reversing/glassBackground_v1.ll` and `glassForeground_v1.ll` (temporary analysis files, not final repo material).
- Extracted simulator frameworks: `/Users/devin/reversing-ios27/{RenderBox,CoreMaterial,CoreUI,SwiftUI,UIKitCore}`.
- Annotated RenderBox disassembly: `/Users/devin/reversing-ios27/disasm/glass_background_filter_annot.s` and `glass_foreground_filter_annot.s`.
- AIR extraction blobs: `/Users/devin/repos/liqiud-glass-v2/reference/reversing/blobs` (temporary, should be moved out of repo or deleted before finalizing).
- Extraction pipeline: iOS 27 Simulator runtime `RenderBox.framework/default.metallib` -> scan LLVM bitcode wrapper magic `0x0b17c0de` -> Homebrew LLVM `/opt/homebrew/opt/llvm/bin/llvm-dis`.
- `ipsw dyld info` can parse `dyld_sim_shared_cache_arm64`; plain `ipsw dyld extract` works, but `--objc/--stubs` crashed on this simulator cache.

## RenderBox architecture facts

`RenderBox.framework/default.metallib` contains visible functions `glassBackground_v1` and `glassForeground_v1`, source module `shader_system_glass.metal`, compiled for `air64_v29-apple-ios27.0-simulator`, Metal language 4.1. These are stitchable/visible shader functions, not ordinary fragment entrypoints.

Both glass shaders receive:
1. `float2 p` position/image coordinate.
2. input color.
3. uniform parameter blob.
4. three texture arguments; practically one texture is the shape/height layer and one is the backdrop/multi-level layer.

The shape/height layer sample is encoded as:
- red channel: height/signed-distance-like scalar decoded as `d = sample.r * params[0] + params[1]` in foreground/background shader logic.
- green/blue channels: 2D normal/gradient decoded as `n = sample.gb * params[2] + params[3]`.
- alpha channel: shape coverage/opacity.
This proves Apple precomputes shape height/distance into textures rather than analytically evaluating superellipses in the glass shader.

## Exact `glassForeground_v1` algorithm decoded from LLVM IR

Uniform struct is 18 float32 words (72 bytes) followed by layer matrix coefficients. Field mapping from `CAFilterContext::glass_foreground_filter` and shader use:

- `u0,u1`: shape height decode scale/bias, populated from source layer configuration rather than directly from user keys.
- `u2,u3`: normal decode scale/bias.
- `u4 = inputRefractionAmount` (default `-150.0`)
- `u5 = 1 / inputRefractionHeight` when positive (default height `100.0`, so `0.01`)
- `u6 = inputRefractionOffset` (default `-10.0`)
- `u7 = inputAberrationAmount` (default `-15.0`)
- `u8 = 1 / inputAberrationHeight` when positive (default height `20.0`, so `0.05`)
- `u9 = inputAberrationOffset` (default `0.0`)
- `u10,u11`: aberration angle vector components computed from `inputAberrationAngle` (default `0`) through trig; exact lane ordering still being verified.
- `u12 = inputEdgeStart` (default `-4.5`)
- `u13 = inputEdgeEnd` (default `-3.0`)
- `u14 = inputEdgeOpacityStart` (clamped 0..1, default `0`)
- `u15 = inputEdgeOpacityEnd` (clamped 0..1, default `1`)
- `u16,u17`: refraction angle vector components computed from `inputRefractionAngle` through trig; exact lane ordering still being verified.
- `u18...u27`: backdrop/source layer affine texture matrix coefficients.
- `u28...u37`: shape layer affine texture matrix coefficients.

Exact high-level foreground pipeline:
1. Transform `p` through the shape layer affine matrix and sample the shape/height texture.
2. Early-out if shape alpha `< 0.001`.
3. Decode scalar height/distance `d` and normal vector `n`.
4. Compute edge AA coverage `edge = saturate(0.5 - d / max(fwidth(d), ~1e-4))`.
5. First directional response uses vector derived from `(u16,u17)`:
   - directional vector `(dot(n, (u16,-u17)), dot(n, (u17,u16)))`.
   - ramp `x = saturate((-d - u6) * u5)`.
   - circular/profile curve `sqrt(x * (2 - x))`, then amplitude `u4 * (1 - curve)`.
   - resulting center displacement is direction * amplitude.
6. Second directional response uses `(u10,u11)` with the compiler's lane-swapped dot arrangement and equivalent ramp `(−d−u9)*u8`, amplitude `u7*(1-curve)`.
7. The shader samples the source/backdrop texture along a line centered at `p + firstDisplacement`:
   - 3 positive-direction samples with parameter `t = 1, 2/3, 1/3`.
   - 4 negative-direction samples with parameter `t = 0, 1/3, 2/3, 1`.
   - sampled colors are normalized by sampled alpha (`sample.xy / max(alpha, .001)`), then accumulated with complementary weights into RGB-like channels; alpha values are accumulated over 7 taps.
8. Alpha sum is multiplied by approximately `1/7` (`f0x3E124925`), RGB channels are scaled by `(1/2, 1/3, 1/2)`.
9. Pre-opacity color/alpha is multiplied by `shapeAlpha * edge * meanAlpha`.
10. Depth opacity factor is `mix(u14,u15,saturate((d-u12)/(u13-u12)))`; final output is multiplied by `1 - opacityFactor`.

This is exact enough to implement in GLSL once the texture/uniform packing is recreated. Foreground is a directional integration/streak/refraction edge layer, not just a simple rim gradient.

## `glassBackground_v1` structural facts

Uniform struct is 256 bytes:
- offsets `0,8`: vec2 float height decode scale/bias.
- offsets `16..76`: scalar float parameters.
- offsets `80..144`: nine half4 parameter vectors (probably color matrices / weights).
- offsets `152,156`: two float parameters.
- offsets `160..254`: 48 half parameters.
- offsets `256...` (outside fixed struct): affine matrices for a 6-level multi-layer texture (6 vec2 sets beginning at float index 64) and a 5-coefficient layer matrix (beginning at float index 76).

Shader uses function constant `RB::shaderVariant` bitmask. Observed bits: bit0 conditional branch family, bit1/bit2 additional branches; `glass_background_filter` computes variant from enabled effects/refraction/blur color variation/max matrix terms.

CAFilter keys decoded directly from `CAFilterContext::glass_background_filter` pointer chains:
- inner/outer refraction: `inputInnerRefractionAmount`, `inputInnerRefractionHeight` (default `60`), `inputOuterRefractionAmount` (default `100`), `inputOuterRefractionHeight` (default `50`); heights are inverted in packed uniforms when positive.
- refraction distance/opacity: `inputRefractionDistance0` default `-11`, `inputRefractionDistance1` default `-3`, `inputRefractionOpacity` default `0.75`.
- blur: `inputBlurRadius` default `30` and internally multiplied by `4` -> raw uniform `120`; `inputBlurOpacity0..3`; `inputBlurDistance0..3`.
- face: `inputFaceOpacity`, `inputFaceColorMatrixWhite/Black/Saturation/FillColor`.
- bleed: `inputBleedAmount` default `400`, `inputBleedHeight`, `inputBleedOpacity`, `inputBleedBlurRadius` default `100`, `inputBleedDistance0/1`, `inputBleedDarkenBlend`, `inputBleedColorMatrixWhite/Black/Saturation/FillColor`.
- shadow: `inputShadowAmount` default `200`, `inputShadowHeight`, `inputShadowOpacity` default `1`, `inputShadowBlurRadius` default `25`, `inputShadowRadius` default `25`, `inputShadowDistanceOffset`, `inputShadowColorMatrixWhite/Black/Saturation/FillColor`, `inputShadowVibrancyContribution` default `1`.
- HDR/SDR: `inputMaxHeadroom`, `inputSDRShadowOpacity`, `inputSDRHoldingToneEnabled`, `inputSDRGradientDistance0/1`, `inputSDRHoldingToneWhite`.
- chromatic aberration: `inputAberrationAmount`, `inputAberrationHeight` default `20`, `inputAberrationOffset`, `inputAberrationAngle`.
- clamping/source: `inputClamp`, `inputClampPreserveHue`, `inputSourceSublayerName`.

Near the end of `glass_background_filter`, packed blur distances/radii/opacities are scaled by `0.375` before being sent as shader argument bytes. The shader object is created with `_RBSystemShaderGlassBackground`, variant is set, then `setArgumentBytes` type 10 count 1 is called. Source layer padding/extent depends on maximum absolute displacement effect.

CoreMaterial older material recipes are plain plist/binary property lists in `CoreMaterial.framework`; e.g. `platformContentGlass.materialrecipe` has `blurRadius=45` and a 4x5 color matrix, but these are platform/chrome materials and should not be conflated with the RenderBox Liquid Glass shader uniforms.

## Immediate next reverse steps

1. Runtime-dump a real `UIGlassEffect` layer/filter tree (probe app `SCREEN=introspect`) and record actual non-default CAFilter input values for regular/clear/tint light/dark.
2. Finish decoding `glassBackground_v1` math from its 1711-line LLVM IR.
3. Disassemble `CAFilterContext::glass_background_filter` fully with decoded keys/constants and derive byte-exact uniform packing.
4. Disassemble shape generation/rasterization (`RBShape`, `set_rounded_rect`, `primitive_shape`, `path_distance_shape`) for continuous corners/height texture semantics.

## QuartzCore SDF breakthrough (2026-11-29)

Runtime layer dump of real `UIVisualEffectView+UIGlassEffect` (`SCREEN=introspect`) shows:
- `_UIMultiLayer` wrapper
- `UIVisualEffectView` layer with continuous corner radius
- `MaterialProvider`
- `CABackdropLayer` with exactly one `CAFilter glassBackground` in `filters`
- child `CASDFLayer` named `@0` containing `CASDFElementLayer`
- sibling `CASDFLayer` named `SDF` with `vibrantColorMatrix` filter and a `CAPortalLayer`

This means the shape/height field is generated through CoreAnimation SDF layers/effects, not merely by UIKit drawing a mask. Relevant QuartzCore classes: `CASDFGenerator`, `CASDFGeneratorRequest`, `CASDFLayer`, `CASDFElementLayer`, `CASDFGlassDisplacementEffect`, `CASDFGlassHighlightEffect`, `CASDFKeyFillHighlightEffect`, `CASDFShadowEffect`, `CASDFFillEffect`, `CASDFGradientEffect`, `CASDFGradientContourEffect`.

`QuartzCore.framework/default.metallib` contains the actual compiled shaders. Correct MTLB LLVM wrapper extraction: magic bytes `de c0 17 0b`, 20-byte wrapper, LLVM bitcode byte length at wrapper offset +12, total `20+len`. 228 modules extracted to `/Users/devin/reversing-ios27/qcblobs`; selected disassembled IR in `/Users/devin/reversing-ios27/qcll`.

Critical shader modules:
- `blob_064_off447228.ll`: float `glass_background_all_lpf`, full background shader (1524 lines), direct base function starts line 77.
- `blob_207_off1609068.ll`: half `glass_foreground_lph`, direct foreground shader (31K).
- `blob_220_off1784716.ll` / `blob_227_off2177340.ll`: giant float/half SDF UberShader modules including `supercircle_sdf`, `rect_sdf_image`, `circle_field_image`, `rr_gaussian_image`, `sdf_glass_displacement`, `sdf_glass_highlight`, vibrant light/dark/color-matrix functions.
- `blob_051/blob_052`: `sdf_gen_field`; `blob_052` is `sdf_gen_gradients`.

QuartzCore `glass_background_all_lpf` ABI:
```
define <4 x float> @glass_background_all_lpf(
  <4 x float> inputColor,
  <2xfloat> p0,
  <2xfloat> p1,
  texture sdf/foreground?,
  texture backdrop?,
  constant GlassBackgroundUniforms& (320 bytes),
  constant GlassBackgroundUniformsExt& (28 bytes),
  constant float& (4 bytes))
```
`GlassBackgroundUniforms` layout metadata is directly present in the IR: vec2 at bytes 0..? then scalar floats at exact byte offsets through 312, nine half4/float4 vectors at bytes 80..144 in the RenderBox compact packing, and many float controls. `GlassBackgroundUniformsExt` is ten fields over 28 bytes: five floats plus five bool/byte flags.

The compiled shader exposes exact helper names through mangled/internal functions: `glass_background_base`, `glass_background_base_tex`, and `aberrate_texture`. This QuartzCore IR is a much better implementation source than the earlier RenderBox stitchable function wrappers.

## Exact QuartzCore uniform names/layouts

`GlassForegroundUniforms` (80 bytes):
- 0 float4 `displacement_mat`
- 16 float `refraction_amount`
- 20 float `inv_refraction_height`
- 24 float `refraction_offset`
- 28 float `aberration_amount`
- 32 float `inv_aberration_height`
- 36 float `aberration_offset`
- 40 float2 `aberration_dir`
- 48 float `edge_start`
- 52 float `edge_end`
- 56 float `edge_opacity_start`
- 60 float `edge_opacity_end`
- 64 float2 `refraction_dir`

`GlassBackgroundUniforms` (320 bytes):
- 0 float4 `displacement_mat`
- 16 `inner_refraction_amount`; 20 `inner_refraction_inv_height`; 24 `outer_refraction_amount`; 28 `outer_refraction_inv_height`; 32 `refraction_threshold0`; 36 `refraction_threshold1`
- 40 `blur_radius`; 44 `edge_bleed_blur_radius`; 48 `edge_bleed_amount`; 52 `edge_bleed_inv_height`; 56 `shadow_amount`; 60 `shadow_inv_height`; 64 float2 `shadow_offset`; 72 `shadow_blur_radius`; 76 `shadow_inv_radius`
- 80 half4 `face_cm0`; 88 `face_cm1`; 96 `face_cm2`; 104 `bleed_cm0`; 112 `bleed_cm1`; 120 `bleed_cm2`; 128 `shadow_cm0`; 136 `shadow_cm1`; 144 `shadow_cm2`
- 152 `shadow_contribution`; 156 `shadow_face_opacity`
- 160..172 `blur_alpha0..3`; 176..188 `blur_dist0..3`
- 192 `edge_bleed_dist0`; 196 `edge_bleed_dist1`; 200 `edge_bleed_opacity`; 204 `face_opacity`; 208 float2 `bleed_darken`
- 216 `shadow_dist_offset`; 220 `shadow_opacity`; 224 `refraction_opacity`; 228 `holding_tone_opacity`; 232 `sdr_shadow_dist0`; 236 `sdr_shadow_inv`
- 240 float2 `ring_shadow_offset`; 248 `ring_shadow_stroke_width`; 252 `ring_shadow_radius`; 256 `ring_shadow_opacity`; 260 `ring_shadow_mask`
- 264 float2 `key_fill_highlight_dir`; 272 `key_fill_highlight_height`; 276 `key_fill_highlight_spread`; 280 `key_fill_highlight_amount`; 284 `key_fill_highlight_effect_offset`; 288 `key_fill_highlight_color_bias`
- 292 `blur_fill_blur_radius`; 296 `blur_fill_lighten_opacity`; 300 `blur_fill_darken_opacity`; 304 `blur_fill_normal_opacity`; 308 `aberration_amount`; 312 float2 `aberration_dir`

`GlassBackgroundUniformsExt` (28 bytes):
- 0 `inv_aberration_height`; 4 `aberration_offset`; 8 `sdr_white_value`; 12 `clamp_limit`; 16 `face_color_matrix_max_luma_complement`; bools 20 `preserve_hue`, 21 `blur_fill_enabled`, 22 `stroke_mode`, 23 `highlight_extension`, 24 `wants_highlight_bias_correction`.

The foreground/background public Metal fragment inputs are `position` (unused), `texcoord0`, `texcoord1`, `source_texture`, `sdf_texture`, uniforms and `edr_scale`. In `glass_background_base_tex`, the SDF texture sample means: red = signed distance-like scalar in pixels, green/blue = normal/gradient, alpha = generated shape alpha. Edge coverage is `saturate(0.5 - d/max(fwidth(d),~1e-4)) * shapeAlpha`.


## Runtime-extracted UIKit/QuartzCore values (2026-11-29)

Runtime `CAFilter.valueForKey` probing of a live `UIGlassEffect` in the iOS 27 Simulator produced these exact `glassBackground` inputs. They were constant across `regular`, `clear` and tint construction and across tested frames `44x44`, `56x56`, `80x80`, `354x64`, `220x140`, `354x180` with continuous radii 22-40:

```text
inputInnerRefractionAmount=-60
inputInnerRefractionHeight=20
inputOuterRefractionAmount=35
inputOuterRefractionHeight=28
inputRefractionDistance0=-1
inputRefractionDistance1=0
inputRefractionOpacity=0.6
inputBlurRadius=5
inputBlurOpacity0=0.6333333
inputBlurOpacity1=0.3166667
inputBlurOpacity2=0.5
inputBlurOpacity3=1
inputBlurDistance0=-70
inputBlurDistance1=-1
inputBlurDistance2=0
inputBlurDistance3=0
inputFaceOpacity=1
inputBleedAmount=49
inputBleedHeight=49
inputBleedOpacity=0.3958333
inputBleedBlurRadius=49
inputBleedDistance0=1
inputBleedDistance1=0
inputBleedDarkenBlend=1
inputShadowAmount=0
inputShadowHeight=0
inputShadowOpacity=0.325
inputShadowBlurRadius=0
inputShadowRadius=19.83333333333333
inputShadowDistanceOffset=0
inputShadowVibrancyContribution=0
```

RenderBox multiplies `inputBlurRadius` by 4 while packing, so this probe becomes shader uniform `blur_radius=20`, not 5. Positive heights are inverted when packed.

The first `float4` uniform is not a conventional affine matrix. RenderBox debug XML names the four source-layer configuration scalars copied into it:

```text
x = sdf-distance-scale
y = sdf-distance-bias
z = sdf-gradient-scale
w = sdf-gradient-bias
```

Thus applying raw pixel amplitudes directly in the browser is incorrect. This explains the failed `-150` experiment and also why even the runtime `-60` input produces excessive mirrored content if treated as screen pixels without the QuartzCore SDF scale/bias transform.

A live simple `UIGlassEffect` layer tree also contains a `CASDFOutputEffect` and a `CASDFKeyFillHighlightEffect`. Exact runtime highlight values in one regular probe were:

```text
curvature=0.75
global=false
diffuseAmountScale=0.1500000059604645
diffuseHeightScale=8
diffuseSpreadScale=0.6499999761581421
fillAmount=0.5
fillAngle=pi
fillHeight=1
fillHeightOffset=0
fillHeightScale=1
fillSpread=1.476257658978537
fillSpreadOffset=0
fillSpreadScale=1
keyAmount=0.5
keyAngle=0
keyHeight=1
keyHeightOffset=0
keyHeightScale=1
keySpread=1.476257658978537
keySpreadOffset=0
keySpreadScale=1
keyColor=white
fillColor=white
```

`CASDFOutputEffect` has only `minimum`/`maximum` ObjC properties. In the 220x140 r28 probe memory they were `minimum=-10000`, `maximum≈30.0696`; the maximum is generated dynamically and must be decoded before assuming a meaning.

A live `_UILiquidLensView` uses a `CAFilter displacementMap` over a `CASDFLayer` whose `CASDFGlassDisplacementEffect` is `angle=0; curvature=1; height=11.2; maskOffset=0` in the default small variant. This is interactive/lifted lens warping, not the same uniform block as the static `glassBackground` material.

The small lens spec object is a Swift object whose numeric fields are not exposed as ObjC properties. Raw object memory after the object header contained these doubles, in order, with object references interspersed:

```text
0.22, 0, 9, 50, 6, 3, 0.06, 7, -17.5, 0, 0, 0
```

Their field mapping is still unresolved because Swift field metadata is not exposed through the ObjC ivar list.

## Runtime material matrix and highlight inputs

After adding the QuartzCore key names to the probe, a live `glassBackground` filter exposed these exact values. They were identical in simple `regular`, `clear` and blue-tinted `UIVisualEffectView` probes, so the public style difference is either resolved elsewhere in the material pipeline or the probe is still missing a later mutation:

```text
inputFaceColorMatrixBlack=0.4
inputFaceColorMatrixWhite=1.03
inputFaceColorMatrixSaturation=1.2
inputFaceColorMatrixFillColor=white alpha 0.2
inputFaceColorMatrixMaxLuma=1
inputFaceColorMatrixMaxLumaSDR=0.94
inputBleedColorMatrixBlack=0.9
inputBleedColorMatrixWhite=1
inputBleedColorMatrixSaturation=1.2
inputShadowColorMatrixBlack=0
inputShadowColorMatrixWhite=1
inputShadowColorMatrixSaturation=1
inputShadowColorMatrixFillColor=black alpha 0.3
inputKeyFillHighlightHeight=0.5333333333333333
inputKeyFillHighlightAngle=pi/2
inputKeyFillHighlightSpread=1.675516081914556
inputKeyFillHighlightAmount=0.4
inputKeyFillHighlightEffectOffset=-0.5333333333333333
inputKeyFillHighlightColorBias=-0.3
```

The background shader uses the inner lens as:

```text
depth = -d   // positive inside, because SDF red is negative inside
x = saturate(depth * inner_refraction_inv_height)
profile = sqrt(x * (2 - x))
refracted_uv = source_uv + transformed_normal * inner_refraction_amount * (1 - profile)
lens_distance = d + inner_refraction_amount * (1 - profile)
```

`lens_distance` then drives the mip blur radius through the four `blur_alpha`/`blur_dist` coefficients. The blurred sample is colour-matrixed afterwards; clear/regular cannot be modelled correctly by simply choosing different global Gaussian blur strengths.


## Exact face color matrix construction (2026-11-29)

`RB::ColorMatrix::set_ycc_composite(white, black, saturation, fillColor)` is not a generic
per-channel LUT. It builds `RGB -> YCbCr`, maps luma as `black + (white-black) * Y`,
multiplies both centered chroma channels by `saturation`, converts back to RGB, and then
composites `fillColor` over the result at `fillColor.alpha`. The exact Rec.709-ish matrices
were extracted from RenderBox constants. In centered form:

```text
Y  = dot(rgb, (0.212646, 0.715332, 0.0722046))
Cb = dot(rgb, (-0.114624, -0.385498, 0.5))
Cr = dot(rgb, (0.5, -0.454102, -0.0458069))
Y' = black + (white - black) * Y
Cb' = saturation * Cb
Cr' = saturation * Cr
r = Y' + 1.575195 * Cr'
g = Y' - 0.187378 * Cb' - 0.468018 * Cr'
b = Y' + 1.855469 * Cb'
rgb = rgb * (1-fillA) + fill.rgb * fillA
```

The normal-distance encoding path is now also exact: for the ordinary element SDF range
`zeroValueDistance=0`, `oneValueDistance=1`; `CASDFOutputEffect` expands generation to
`zero=-30`, `one=128`, `padding>=128`, and `maximumDistance=inf` for the output texture.
The generator writes `distance / (one-zero) - zero/(one-zero)`, while normals are written
scaled/biased as `1/0` for floating-point output or `.5/.5` for normalized output.


## RenderBox packing scale for blur distances

After `CAFilterContext::layer_value` copies `displacement_mat` into the shader uniform block, `glass_background_filter` multiplies the packed Gaussian radii by exactly `0.375` (`3/8`). This affects the main blur-radius pair, shadow blur radius and blur-fill radius. It does **not** rescale refraction amounts/heights there; their effective scale comes from the `sdf-distance-scale`/`sdf-gradient-scale` rows in `displacement_mat`.


## Effective inner-refraction scale

The browser comparison against native iOS 27 references shows that applying raw
`inputInnerRefractionAmount=-60` with an effective distance scale of `.75` (that is,
a 45pt maximum inward edge displacement) reproduces the large mirrored text deformation
of native clear glass. This is consistent with `displacement_mat` scaling normals rather
than the scalar SDF distance domain: `inputInnerRefractionHeight=20` remains in layer
points. Direct extraction of the runtime `sdf-distance-scale` is still outstanding.
