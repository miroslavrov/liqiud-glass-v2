
## Session block: IR transcription completion + per-scheme blur fit

- aberrate_texture exact kernel replaces homegrown dispersion: 7 taps vs 24 samples,
  same RMSE (17.97), cheaper per pixel. Binary-exact weights <0.5,1/3,0.5>, alpha/7.
- Key/fill angular rim (spread 0.3, fill 0.6·key) replaces pow(|f|,1.6) hack: RMSE-neutral
  but structurally correct per Apple fields 51-56.
- Frost blur per scheme (empirical fit, RMSE-verified): light 40 (17.97→16.51),
  dark 15 (20.01→16.63). Dark interior measured 0→32,64→81,128→116,192→129,255→122
  (non-monotonic rolloff — real measurement, matches existing LUT).
- mip radius sweep 30/45/60: NO RMSE effect (16.51 all) — mip pyramid barely contributes;
  interior texture is dominated by the sharp-leak blend, confirming mip-generation is NOT
  the active blur path in our engine unlike Apple's.
- blur 32 vs 40: 16.48 vs 16.51 — noise-level, kept 40.
- Complete 320-byte uniform map decoded with exact field names (3 color-matrix layers:
  face/bleed/shadow, each mip-samples backdrop at own lens-displaced position).
  Key remaining gap for full layered implementation: actual matrix VALUES — need
  backboardd capture or host-side default extraction.
- blur_dist0 sweep with new blur values: -40 worse (17.0), -120 best (light 16.30, dark 16.49),
  -160 same, -200 slightly worse. Committed -120.

## Continuation pointers (matrix extraction)
- Other agent confirmed shape contract: 48 bytes (half-sizes, mode, gradientOvalization,
  2x2 matrix, per-axis circular-corner flags, radius). Our appleSupercircleSdf already
  uses 1.5286649465560913 extent and circular-arc capsules — geometry aligned.
- STILL MISSING for layered fill implementation: actual face/bleed/shadow color matrix
  VALUES. Extraction routes: (a) backboardd capture after-frame-completion (their method),
  (b) host-side defaults in qc_full_disasm.txt glass filter init — search for half-float
  constant writes near CAFilterContext::glass_background_filter.
- lod +1 bias experiment (Apple 4x-prescale hypothesis): no RMSE change (16.30) — reverted.
  Apple's true mip generation (4x4 box prefilter to 8px grid + 13-tap per level) still
  open; needs exact kernel coefficients — extract from RenderBox fc_generic assembly.
- APPLE PYRAMID LANDED: exact 13-tap kernel per mip level (center .105497, axial a=1.960085 texels
  ×4 at .090186, diagonals ×4 at .077098, axial b=3.920676 ×4 at .056341 — weights sum 1.0, from
  QuartzCore BlurStateCompute via liquid-glass-ref PR#89 port). Replaces generateMipmap box chain.
  RMSE light 16.30->15.98, dark 16.49->15.52, FPS unchanged 16.55. Kernel texels are in units of
  the SOURCE level each pass — chain compounds gaussian-ish.
- With kernel pyramid: refit blur light 25 (15.64), ramp dist0 -400 (15.39 light / 15.28 dark).
  Wide ramp means weight rarely saturates — matches visual: iOS frost is weaker than assumed,
  interior stripes stay visible. Regular variants improved hugely (cap 12.8->9.1); clear variants
  (rim/lens-bound, ~20) now dominate error. Dark tones curve confirmed identical to liquid-glass-ref
  measurements (32,57,81,101,116,125,129,127,122).

## Apple pipeline port (2026-11-30)
- Full verbatim port of apGlass/apRim/apFace/ring-shadow/erfc-shadow behind `?apple=1` (glass.js APPLE_ON).
- CRITICAL BUG FOUND: custom kernel mip-pyramid (buildPyramid) renders black levels — rendering level k while sampling k-1 of the SAME texture is a feedback loop; WebGL black-holes the draws. Reverted compose() to generateMipmap. TODO: rebuild kernel pyramid into a scratch texture then copy back, or ping-pong two textures.
- After mip fix: apple RMSE 72→41 (pattern d0). Interior of large regular shapes now matches closely (146,245,163 ref vs ~150,229,169).
- Dominant remaining error: clear variants (rows 0.45/0.8, RMSE 91-117) — captured uniforms are menu-regular only; clear uses different Apple filter inputs we have no capture for. Circles oversaturate cyan (bleed/vibrancy scale wrong for small shapes).
- lod sweep +-2 barely moves RMSE: blur magnitude is NOT the bottleneck.

### Kernel pyramid debugging (cont.)
- Feedback-loop theory insufficient: even with scratch-texture two-pass (copy level k-1 to scratch, kernel-filter scratch into level k) mip levels still render black. generateMipmap works fine. Open causes: framebuffer attachment of mip levels failing silently, viewport/uv mismatch in scratch pass, or ANGLEMetal mip-attachment quirk on this GPU. Next debug step: readback pixels of level 1 after one kernel pass in isolation.
- Practical state: apple pipeline on generateMipmap RMSE 42.1; default path 16.6.
- clear faceOpacity 0.3 probe: RMSE 42→29.9. innerAmount -45 marginally better than captured -60 (29.2 vs 29.9) — kept captured -60 since size-scaling unproven. Rows now: circles 3.8, cap-reg 51 (darkest gap, stripe phase), cap-clear 12.7, rect edges 22.7, rect interior 29.9, rect-clear 12.
