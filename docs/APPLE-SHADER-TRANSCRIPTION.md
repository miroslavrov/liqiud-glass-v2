# glass_background transcription — facts from the IR (work in progress)

Source: blob_064_off447228.air (QuartzCore iOS 27 metallib), disassembled to qcll IR.
Apple's own field names from the bitcode metadata — 320-byte uniform struct.

## Exact algorithms decoded

### Rim profile polynomial (used for edge bands/highlights, binary-exact)
```
t  = saturate(x*0.25 + 0.5);  h = t*4 - 2;        // x pre-scaled by inv radius/width
h2 = h*h
p  = fma(0.00295448, h2, -0.0344543)
p  = fma(p, h2, 0.168213)
p  = fma(p, h2, -0.560546)
p  = fma(p, h, 0.5)
band(x, w) = sat(p(x+w) - p(x))                   // window = difference of two evaluations
```

### Blur weight ramp (binary-exact, no outer clamp)
```
f_i = sat((dEff - dist_i) / (dist_{i+1} - dist_i))   i=0..2
w   = alpha0 - alpha1*f0 - alpha2*f1 - alpha3*f2
radius = w * blur_radius
lod = max(0, log2(radius < 2 ? 1 + radius/2 : radius))
```
backdrop sampled at displaced uv with this lod — mip pyramid supplies the blur.

### Circular lens profile
```
x = sat(invHeight * (-d));  prof = sat(sqrt(x*(2-x)))
sampleUV = uv + residual * lensDir;  residual = amount * (1 - prof)
dEff = d + u1*(1 - prof)   // effective distance for blur ramp
```

### Face material composite (binary-exact structure)
```
u   = backdropSample.rgb / max(backdropSample.a, 1e-6)   // UNPREMULTIPLY first
rgb = vec3(dot(u,faceCM0.rgb), dot(u,faceCM1.rgb), dot(u,faceCM2.rgb)) * f
    + vec3(faceCM0.a, faceCM1.a, faceCM2.a)
a   = mix(faceAlphaBase, 1.0, f)
out = vec4(rgb, a) * coverage
```

### aberrate_texture (fully decoded)
7 taps along lens dir: positive side {1/3,2/3,1} weights R+=w G+=(1-w);
negative side {0,1/3,2/3,1} G+=(1-w) B+=w. Normalize rgb*<0.5,1/3,0.5>, alpha/7.
Each tap is a 2x2 box at +/- lod*0.25 texel when lod>0.

### aberration dir construction
dir rotated/perp-combined with displacement_mat rows:
u0 = dispMatRow0·dir, u1 = dir.x*row0.y - dir.y*row0.x (perpendicular) — exact
formulas at IR lines 379-403; ext.inv_aberration_height * (-d - aberration_offset)
drives a circular profile scaling the aberration amount near the rim.

## Uniform layout (320 bytes) — full list in oracle/ORACLE-STATE.md
## Open: exact host-side derivation of displacement_mat, sdf texture encoding scale,
## mip pyramid generation (downsample kernel), dark-scheme color matrices.
// glass_background — faithful transcription of Apple's fragment shader from
// QuartzCore iOS 27 (blob_064_off447228.air, glass_background_all_lpf).
// Uniform contract: 320-byte GlassBackgroundUniforms + 28-byte Ext, decoded
// from AIR metadata. Field names/offsets are Apple's own.

// ---------- constants decoded from the IR ----------

// Apple's rim profile: a smoothstep-like CDF evaluated as windowed difference.
// Used for edge highlight bands and inner rim. Input normalization:
//   t = saturate(x*0.25 + 0.5)  ->  h = t*4-2  in [-2,2]
//   p(h) polynomial in h2 with final linear term.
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
// windowed band: intensity of the band between x and x+w
float rimBand(float x, float w) {
  return clamp(rimProfile(x + w) - rimProfile(x), 0.0, 1.0);
}

// ---------- blur weight ramp (binary-exact) ----------
// w = a0 - a1*t0 - a2*t1 - a3*t2,  ti = sat((dEff - di)/(di+1 - di)), no outer clamp
float blurWeight(float dEff, vec4 A, vec4 D) {
  vec3 lo = D.xyz, hi = D.yzw;
  vec3 f;
  for (int i = 0; i < 3; i++) {
    float r = hi[i] - lo[i];
    f[i] = abs(r) < 1e-6 ? (dEff < lo[i] ? 0.0 : 1.0) : clamp((dEff - lo[i]) / r, 0.0, 1.0);
  }
  return A.x - A.y * f.x - A.z * f.y - A.w * f.z;
}

// circular lens profile (exact): x = sat(invHeight * (-d)); prof = sqrt(x*(2-x))
float circleProfile(float invHeight, float d) {
  float x = clamp(invHeight * (-d), 0.0, 1.0);
  return clamp(sqrt(x * (2.0 - x)), 0.0, 1.0);
}

// ---------- mip lod ----------
// lod = max(0, log2(radius < 2 ? 1 + radius/2 : radius))
float mipLod(float radius) {
  return max(0.0, log2(radius < 2.0 ? 1.0 + radius * 0.5 : radius));
}

// ---------- aberrate_texture: 7-tap chromatic dispersive blur ----------
// loop1 positive dir: 3 taps at pos + w*dir for w in {1/3, 2/3, 1}: R += w, G += (1-w)
// loop2 negative dir: 4 taps at pos - w*dir for w in {0, 1/3, 2/3, 1}: G += (1-w), B += w
// normalize rgb *= <0.5, 1/3, 0.5>, alpha *= 1/7
// each tap optionally a 2x2 box at +/- (lod * 0.25 texel)
vec4 aberrate(sampler2D tex, vec2 pos, vec2 dir, float lod, vec2 texel) {
  vec3 acc = vec3(0.0);
  float accA = 0.0;
  vec2 o = texel * lod * 0.25;
  const float W1[3] = float[3](1.0/3.0, 2.0/3.0, 1.0);
  for (int i = 0; i < 3; i++) {
    float w = W1[i];
    vec2 p = pos + dir * w;
    vec4 c = textureLod(tex, p, 0.0);  // box approximated at lod bias externally
    acc.r += c.r * w;
    acc.g += c.g * (1.0 - w);
    accA += c.a;
  }
  const float W2[4] = float[4](0.0, 1.0/3.0, 2.0/3.0, 1.0);
  for (int i = 0; i < 4; i++) {
    float w = W2[i];
    vec2 p = pos - dir * w;
    vec4 c = textureLod(tex, p, 0.0);
    acc.g += c.g * (1.0 - w);
    acc.b += c.b * w;
    accA += c.a;
  }
  return vec4(acc * vec3(0.5, 1.0/3.0, 0.5), accA * (1.0/7.0));
}

// ---------- main flow (per IR structure) ----------
// inputs: uv backdrop coords, sdf sample fields:
//   dist = sdf.x (pt, positive outside), fw = fwidth(dist), nrm = sdf.yz, cov, mask
// uniforms (decoded names):
//   displacement_mat (mat2 as vec4), inner/outer refraction amount+invHeight,
//   blur alphas/dists, aberration amount+dir, ext.inv_aberration_height etc.
//
// 1. displacement vector: disp = nrm * displacement_mat (2x2 matrix, row dots)
// 2. inner refraction: t = sat((-(d+innerOff))*inner_inv_height) — circle profile
//    sample uv += residual * lensDir, residual = amount*(1-prof)
// 3. blur: w = blurWeight(dEff) with dEff = d + u1*(1-circleProf); radius = w*blur_radius
//    sample backdrop at lod = mipLod(radius) at displaced uv
// 4. aberrate with lod when aberration_amount > 0
// 5. color matrix face: rgb' = face_cm rows; composite fill at face_opacity
// 6. rim bands: key/fill highlight windows via rimBand on angular projection
// 7. edge bleed: bleed color matrix + band outside; ring shadow; drop shadow

## SDF texture contract and sampling prologue (glass_background_base_tex)

The SDF texture layout is fully confirmed by the prologue:

- **R** = signed distance in pt (positive outside), **G/B** = normal.xy, **A** = shape mask.
- Coverage AA: `fw = max(fwidth(d), 1e-4)`, `cov = sat(0.5 − d/fw)`, effective coverage `c = cov · mask`.
- When `c < 1`: the SDF is re-sampled at `pos + uniforms[13].xy` — the **edge-bleed sample offset** (fields 13, vec2).
- When shadow enabled (field 49 > 0 and coverage>0 or field 50 < 1): re-sampled at `pos + uniforms[46].xy` — the **shadow sample offset**.
- `glass_background_base(pos, bleedSample, shadowSample, d, fw, normal, cov·mask, mask, …)` — all downstream logic uses these.

## Ring / drop shadow (fields 47–56)

- field 52 > 0 gates the shadow pass; field 49·(cov or bleedSample) gates visibility.
- `invFw = 1/fw`; softness profile: `t = sat((−(d + field55) + field52)·invFw + 0.5)` style smoothstep coverage over the derivative width; a second factor `sat((−(d+field55))·invFw + 0.5)`.
- field 53 = shadow sharpness, `1/max(1−sharpness, eps)` scales; field 51.xy = shadow direction vector, `dot(dir, normal)` gives the angular projection.
- Per-side intensities: `sat((±proj − sharpness)/(1−sharpness))`, scaled by coverage product `mix(sharpnessGate,…)` — the shadow appears on one side of the shape following the light direction.
- field 54 = shadow radius/darkness scale; final shadow factor combines both sides additively.

## Edge bleed highlight (fields 47–50) — uses rimProfile

```
x0 = bleedSample.d / max(field48, eps)          // field48 = bleed width
x  = (x0 + field47/max(field48,eps)) · K        // K = 0x3F350481 constant
band = sat(rimProfileh(x) − rimProfileh(x + 1·K-scale))
intensity = field49 · bleedSample.mask · band · mix(1, cov, field50)
```

where `rimProfileh` is the exact half-precision polynomial (`t=sat(x·0.25+0.5); h=4t−2; p=fma(0.00295448,h²,−0.0344543); p=fma(p,h²,0.168213); p=fma(p,h²,−0.560546); p=fma(p,h,0.5)`). field 47 = bleed offset, 48 = bleed width, 49 = bleed opacity, 50 = bleed coverage blend.

## Inner refraction lens (fields 40, 11, 12)

```
x  = sat(field12 · −(field40 + d))      // field12 = inv height scale, field40 = offset
cp = sat(sqrt(x·(2−x)))                 // circular profile, exact
disp = normal · (field11 · (1 − cp))    // field11 = lens strength in pt
```

Then the backdrop is sampled at `pos + disp` — this is the main inner lens displacement, applied BEFORE blur sampling (displacement-first order confirmed).

## Face composite (fields 14, 22–26) — exact

```
// gated by field25 (face mix opacity) > eps
lod  = mipLod(field14)                          // field14 = face blur radius; same lod formula as main blur
s    = sample(backdrop, pos + innerLensDisp, lod)   // blurred mip sample AT the displaced position
f    = unpremultiply(s)                         // rgb/max(a,eps), flush denormals to zero
face = field25 · (M · f) + aOff                 // M rows = fields 22,23,24 rgb; aOff = their .w
alpha = mix(field26, 1.0, field25)              // field26 = face alpha base
```

Key facts: the face color matrix input is the BLURRED and DISPLACED backdrop (not the sharp one),
sampled with its own mip radius field14, unpremultiplied before the matrix. The matrix rows are
half4 (rgb weights in xyz, alpha offset in w). Final face color is composited at alpha
mix(field26,1,field25) — i.e. field25 is the face "strength" and field26 the residual alpha floor.

## Layered fill structure — the material is THREE stacked tinted layers

The shader repeats the same sample-matrix-composite pattern three times with
independent parameters. Each layer:

```
lensDisp = normal · (strength · (1 − circleProfile(sat(invH · −(off + d)))))
sample = backdrop(pos + lensDisp, lod=mipLod(blurRadius))
layerRgb = M · unpremultiply(sample) + aOff      // per-layer 3x4 half matrix
```

Layers and their uniform fields:

| layer | lens strength/invH | blur radius | matrix rows | mix/alpha fields |
|-------|--------------------|-------------|-------------|------------------|
| fill A  | fields 9, 10  | field 8  | fields 16,17,18 | mixed by %561 (fill opacity) |
| fill B  | fields 11, 12 | field 42 (blur_fill gate) | fields 19,20,21 | fields 57-60 blur_fill weights |
| face    | (inner lens)    | field 14 | fields 22,23,24 | fields 25 (strength), 26 (alpha floor) |

The "blur_fill" variant (fields 57–60) samples at MIRRORED positions (±offset) and
combines lighten/darken/normal per-component: `result = lightenOp·min(a,b) + darkenOp·max(a,b) + (1−lo−do)·base`,
then `mix(that, sample, normalOp)` — this is the vibrancy control.

Confirmed: dEff = d + field1·(1 − circleProfile(sat(field2·−d))) — field1 = u1 amplitude,
field2 = inv height; the blur weight ramp uses fields 27–34 as documented (a0..a3 = 27..30,
dists = 31..34).

## COMPLETE uniform map — GlassBackgroundUniforms, 320 bytes (names exact from metadata)

Struct member index → name (metadata order; byte offsets in parens):

| idx | name | idx | name |
|-----|------|-----|------|
| 0 | displacement_mat (float4, 0) | 32 | blur_dist1 (180) |
| 1 | inner_refraction_amount (16) | 33 | blur_dist2 (184) |
| 2 | inner_refraction_inv_height (20) | 34 | blur_dist3 (188) |
| 3 | outer_refraction_amount (24) | 35 | edge_bleed_dist0 (192) |
| 4 | outer_refraction_inv_height (28) | 36 | edge_bleed_dist1 (196) |
| 5 | refraction_threshold0 (32) | 37 | edge_bleed_opacity (200) |
| 6 | refraction_threshold1 (36) | 38 | face_opacity (204) |
| 7 | blur_radius (40) | 39 | bleed_darken (float2, 208) |
| 8 | edge_bleed_blur_radius (44) | 40 | shadow_dist_offset (216) |
| 9 | edge_bleed_amount (48) | 41 | shadow_opacity (220) |
| 10 | edge_bleed_inv_height (52) | 42 | refraction_opacity (224) |
| 11 | shadow_amount (56) | 43 | holding_tone_opacity (228) |
| 12 | shadow_inv_height (60) | 44 | sdr_shadow_dist0 (232) |
| 13 | shadow_offset (float2, 64) | 45 | sdr_shadow_inv (236) |
| 14 | shadow_blur_radius (72) | 46 | ring_shadow_offset (float2, 240) |
| 15 | shadow_inv_radius (76) | 47 | ring_shadow_stroke_width (248) |
| 16-18 | face_cm0/1/2 (half4, 80/88/96) | 48 | ring_shadow_radius (252) |
| 19-21 | bleed_cm0/1/2 (half4, 104/112/120) | 49 | ring_shadow_opacity (256) |
| 22-24 | shadow_cm0/1/2 (half4, 128/136/144) | 50 | ring_shadow_mask (260) |
| 25 | shadow_contribution (152) | 51 | key_fill_highlight_dir (float2, 264) |
| 26 | shadow_face_opacity (156) | 52 | key_fill_highlight_height (272) |
| 27 | blur_alpha0 (160) | 53 | key_fill_highlight_spread (276) |
| 28 | blur_alpha1 (164) | 54 | key_fill_highlight_amount (280) |
| 29 | blur_alpha2 (168) | 55 | key_fill_highlight_effect_offset (284) |
| 30 | blur_alpha3 (172) | 56 | key_fill_highlight_color_bias (288) |
| 31 | blur_dist0 (176) | 57 | blur_fill_blur_radius (292) |
| | | 58-60 | blur_fill_lighten/darken/normal_opacity (296/300/304) |
| | | 61 | aberration_amount (308) |
| | | 62 | aberration_dir (float2, 312) |

This corrects earlier mislabeling: the section sampling with mipLod(field14) and applying
matrix rows 22-24 is the SHADOW composite (shadow_cm, shadow_blur_radius, gated by
shadow_contribution·shadow_opacity), not the face. The face matrix is rows 16-18 gated by
face_opacity (38). There are THREE color-matrix layers: face, bleed, shadow — each samples
the mip-blurred backdrop at its own displaced position and applies its own 3x4 half matrix.

## Key/fill highlight (fields 51–56) — the first section of the shader body, exact structure

Gated by `key_fill_highlight_height` (52) > 0 and coverage. Computation:

```
dShift = d + effect_offset(55)
invFw  = 1/max(fw, eps)
// distance band: smoothstep-like coverage of the band [spread-width] over the derivative width
side   = key_fill_highlight_height(52) + fw/2
covBand = sat(fma(dShift, invFw, 0.5))  (two variants depending on mask edge mode)
proj   = dot(key_fill_highlight_dir(51), normal)      // angular projection
spread = key_fill_highlight_spread(53)
perSide = sat((±proj − spread) · 1/max(1−spread, eps)) · covBand · coverage
factor  = amount(54)·(1 − perSide) + 1                // per side
highlight = sum of the two sides' contributions
```

Key insight: the rim brightness is a DIVISIVE/MULTIPLICATIVE factor per side —
key light on the side facing the highlight direction, fill on the opposite side,
each sharpened by `spread` and confined to a band near the rim whose width is
`height` measured in the same distance units, anti-aliased by the exact fwidth.

## Holding tone (fields 43–45 + ext) — press feedback inside the shader

```
t = 1 − sat((d − sdr_shadow_dist0(44)) · sdr_shadow_inv(45))
rgb' = ext.toneScale · rgb_unpremul · sat(alpha) / alpha    // scaled toward the hold tone
out = mix(color, rgb', t · holding_tone_opacity(43))
```

So the pressed/held darkening is done by the glass shader itself, driven by ext
state — matching the measured held-button behaviour ported earlier.

## Output gamut mapping (ext fields 2,3,5)

Final step: unpremultiply, clamp per-channel to the ext color-volume maximum
(ext3), re-premultiply — Apple's EDR/HDR headroom handling. In SDR this is the
identity clamp at 1.0.

## Mip pyramid generation (CA::OGL::BlurStateCompute, host side)

Exact symbols found in QuartzCore:
- `downsample_box_8` — initial downscale with scale factors 8.0/8.0 (both dims),
  coefficient table at rodata 0x1c3bb1cc0: 8 floats [1,1,1,3,3,1,3,3] (tap positions
  for the separable box reconstruction — positions 1 and 3 within each 4px half).
  Uses `compute_pass(TextureFunction=29, w, h, 8.0, 8.0, coeffs, count=8)`.
- `downsample_blur_2E`, `downsample_blur_4E` — the per-level blur downsamples
  (each mip level its own filter — the "13 точек" filters the captured pipeline shows).
- Coefficient tables are in __TEXT rodata (QuartzCore binary at /Users/devin/reversing-ios27/QuartzCore;
  fileoff = vaddr − 0x1c38a3000 for the TEXT segment).

Note: compute_pass takes scale factors as floats — the pyramid is a chain of
ARBITRARY-scale blurs, not power-of-two boxes. This is why the frost looks different
from a binomial mip chain. Extracting exact per-level coefficients: decode
BlurStateCompute::compute loop that calls these in sequence.

## Blur downsample kernels are runtime-generated, not constant tables

`downsample_blur_2E(float radius_x/y in s0/s1, float* coeffsX, float* coeffsY)`:
- coefficients are passed by the caller — generated at runtime per-radius
- counts: 6 coefficients X-pass, 4 coefficients Y-pass (or symmetric variant)
- scale factors passed as floats (arbitrary ratio, not just 2x)
- the coefficient generation uses the gaussian_expansion_factor logic
  (x≥0.505 → 1.599+0.101x, small radii expand up to 2.8x — constants decoded earlier)

So the mip pyramid: initial box_8 grid downscale, then per-level separable gaussian
blur downsamples with runtime-computed kernels. Exact kernel weights need the
coefficient-generation routine — next extraction target (caller of downsample_blur).
