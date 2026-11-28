# Figma renderer reverse-engineering notes

Captured 2026-11-28 from the public Figma WebAssembly module after logging in locally. This file records implementation facts only; Figma code/assets are not vendored.

- Figma uses one visible canvas whose control is transferred to an offscreen worker. The rendering engine is a large WASM module (`fullscreen-wasm/compiled_wasm.wasm`) with both WebGL and WebGPU/WGSL shader variants.
- Liquid Glass is not DOM compositing. Figma rasterizes the scene into tiles, then draws glass as a shader pass over those tiles.
- The glass pass uses precomputed textures: backdrop tile, height map, bevel/distance texture and an optional direct-composite mask. The height/bevel textures are generated from exact corner-smoothing geometry. This avoids repeated expensive SDF evaluation in the final glass pass.
- Uniforms include `cornerRadii`, `cornerSmoothings`, `tileExpansionScale`, `heightExpansionScale`, `bevelExpansionScale`, `heightMapTexelSize`, `frameRotation`, `refractionIntensity`, `refractionDistance`, `lightIntensity`, `lightAngle`, `bevelSize`, `chromaticAberration` and `splay`.
- Refraction direction is the height-map gradient, mixed toward the shape center by `splay`, normalized, scaled by `(refractionDistance - 1) / 2`, then passed through signed `pow(abs(x), 1.4)`.
- Refraction displacement is `refractionIntensity * gradient * refractionDistance`, clamped component-wise to ±0.999 × `refractionDistance`. A second weaker displacement `0.2x` is mixed in according to the bevel mask.
- Chromatic aberration uses 8 triangularly weighted taps. For each tap it samples three positions along the displacement axis and reconstructs R/G/B from the +half, center and -half samples respectively.
- Light direction is `-(cos(angle), sin(angle))` where the effective angle is `lightAngle - frameRotation + pi/2`. The highlight is `smoothstep(0.35, 1, alignment) * bevelMask * intensity`, added once at 1.0x and once at 0.6x.
- Height-map gradients are central differences with step clamped to at most 6 texels.
- The shader decodes packed height values from RGBA using byte weights `1, 1/255, 1/65025, 1/16581375`.
- Performance implication for this project: precompute shape height/SDF data or otherwise restrict SDF work to edge bands; Figma does not evaluate full exact corner geometry per final pixel.
