# Decoded Apple algorithms (implementation notes, not copied source)

## QuartzCore continuous-corner / supercircle SDF

Source analyzed: `/Users/devin/reversing-ios27/qcll/blob_220_off1784716.ll` lines ~8615-8708 (`supercircle_sdf`) and wrappers around lines 8521/8711.

Constants decoded exactly:
- `C = 1.5286649465560913` (`0x3FC3AB4B`)
- `C_NEG = -1.5286649465560913`
- `BLEND = -1.891557216644287` (`0xBFF21E8C`) in uneven-corner weight computation
- `ALT_A = 0.6541655659675598` (`0x3F277765`)
- `ALT_B = 0.3458344340324402` (`0x3EB11136`)
- epsilon `1e-6` (`0x358637BD`)

Exact scalar helper pseudocode, where `p` is quadrant-local coordinate, `half` is half-size, `radius` is signed corner radius, `style` is a vec2 control parameter:

```
vec3 supercircle_sdf(vec2 p, vec2 half, float radius, vec2 style) {
  float ar = abs(radius);
  float corner = ar * C;
  vec2 q0 = p - half;
  vec2 qc = q0 + vec2(corner);
  vec2 q = max(vec2(0), (p - half + vec2(corner)) / vec2(corner));
  float len = length(q);
  float mx = max(q.x,q.y), mn = min(q.x,q.y);
  float ratio = (mx == 0) ? 0 : saturate(mn/mx);
  float poly = (((((3.15601 - ratio*0.926054)*ratio - 3.64122)*ratio + 1.26803)*ratio) + 0.268531);
  float z = len + 1.0 - 1.0/(1.0 - ratio*ratio*saturate(len)*poly);
  vec2 q2 = max(vec2(0), q*C - vec2(0.528665));
  float alt = length(q2)*ALT_A + ALT_B;
  float zx = mix(z, alt, style.x);
  float zy = mix(z, alt, style.y);
  float axis = (q.y > q.x) ? 1.0 : -1.0;
  float axisMix = saturate(0.5 - axis + axis*ratio);
  float curved = mix(zx, zy, axisMix) - 1.0;
  vec2 outv = max(vec2(0), qc);
  vec2 grad = (dot(outv,outv)==0) ? vec2(0) : normalize(outv);
  vec2 axisgrad = (qc.x > qc.y) ? vec2(1,0) : vec2(0,1);
  if (grad.x+grad.y <= 0) grad = axisgrad;
  float d = min(max(qc.x,qc.y),0.0) + corner*curved;
  return vec3(d, grad);
}
```

Important implementation caveat: `mix` uses Apple's fast path but mathematically `a+(b-a)t`; division by zero behaviour only appears in degenerate zero-radius cases and the shader handles some through `saturate`/select ordering. In the uneven-corner wrapper, all four quadrants are evaluated with sign-flipped coordinates and the maximum-distance quadrant result is selected, flipping gradient signs accordingly. In the symmetric wrapper, `abs(p)` is evaluated once and gradient signs are restored by multiplying with `sign(p)`. Final image output is `(distance, transformedGradient.x, transformedGradient.y, 1)`.

Wrapper postprocessing:
```
vec2 aspectGrad = vec2(p.x, p.y * dim.x/dim.y)
aspectGrad = normalize(aspectGrad)
grad = normalize(mix(rawGrad, aspectGrad, vec2(dim.w)))
grad.x = grad.x*scale.x + grad.y*scale.y
grad.y = grad.xorig*scale.z + grad.y*scale.w
```
The exact meaning of `dim.w` and scale matrix packing still needs runtime/disassembly confirmation.

## QuartzCore glass foreground metadata

`blob_207_off1609068.ll` is direct `glass_foreground_lph` using `source_texture` and `sdf_texture`. Uniform layout is exactly documented in `REVERSE_FACTS.md`. Unlike the RenderBox wrapper, no affine matrix uniforms are exposed: texture coordinates are produced by the vertex shader and the `displacement_mat` inside uniforms transforms displacement vectors.

SDF texture semantics are identical: red=distance scalar, green/blue=normal, alpha=shape coverage.

## QuartzCore foreground exact base algorithm

Analyzed `blob_207_off1609068.ll` lines 1-147.

Inputs: `texcoord0` is source texture coordinate; `texcoord1` is sdf texture coordinate. First sample SDF at `texcoord1`: `d=sample.r`, `n=sample.gb`, `shapeA=sample.a`. If `shapeA < .001` output transparent. Edge coverage:
```
edge = saturate(0.5 - d / max(fwidth(d), 1e-4-ish)) * shapeA
```
Exact normal transform uses the two row vectors of `displacement_mat` and directional vectors. If rows are `m0=displacement_mat.xy`, `m1=displacement_mat.zw`, for direction vector `v` construct:
```
A = vec2(dot(m0,v), m0.y*v.x - m0.x*v.y)
B = vec2(dot(m1,v), m1.y*v.x - m1.x*v.y)
dirRef = vec2(dot(A,n), dot(B,n))
```
Uniform correction: RenderBox packs `displacement_mat` as `[sdf-distance-scale, sdf-distance-bias, sdf-gradient-scale, sdf-gradient-bias]` copied from the generated source-layer configuration. It is not a conventional affine matrix, so `refraction_amount` is transformed through QuartzCore SDF scale/bias rather than being a raw screen-pixel displacement.

For refraction (`refraction_dir`):
```
x = saturate((-d - refraction_offset) * inv_refraction_height)
profile = sqrt(x * (2-x))
amount = refraction_amount * (1 - saturate(profile))
centerDisp = dirRef * amount
```
Aberration uses the same construction with `aberration_dir`, `aberration_offset`, `inv_aberration_height`, `aberration_amount`; in the standard `glass_foreground_lph` call the aberration sampler flags are false and amount zero, so the resulting source sample is effectively a single tap at `texcoord0 + centerDisp`.

Output:
```
src = texture(source_texture, texcoord0 + centerDisp)
alpha = edge * src.a * edr_scale
rgb = src.rgb * alpha
depthT = saturate((d - edge_start)/(edge_end-edge_start)) // implemented as fma
opacity = 1 - mix(edge_opacity_start, edge_opacity_end, depthT)
return vec4(rgb, alpha) * opacity
```
This output is premultiplied. `edge_start/end` are distances (defaults -4.5/-3 from the CAFilter generator) and opacity endpoints default 0/1, producing the narrow bright/dark edge-layer falloff.

## QuartzCore SDF texture generation

`sdf_gen_field_lpf` (`blob_051`) is a jump-flood finalization pass. It reads the nearest seed coordinate, computes Euclidean distance, negates it when the nearest source alpha exceeds the inside threshold, and writes:

```text
encodedDistance = (signedDistance + 0.5 - nearestAlpha) * u.z + u.w
output = (encodedDistance, 0, 0, 1)
```

`sdf_gen_gradients_lpf` (`blob_052`) then central-differences a blurred copy of that field, normalizes the finite-difference gradient and writes:

```text
out.r = field.r * u.x + u.y
out.gb = normalize(vec2(right-left, down-up)) * u.z + u.w
out.a = 1
```

Thus glass shader red/green/blue samples are encoded QuartzCore generator values, not necessarily raw screen-pixel distance and raw geometric normals. The four `sdf-* scale/bias` scalars in `displacement_mat` belong to this encoding/coordinate pipeline and are mandatory for exact reconstruction.
