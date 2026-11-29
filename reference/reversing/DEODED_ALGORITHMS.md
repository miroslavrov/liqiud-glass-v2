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
