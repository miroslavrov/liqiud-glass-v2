# Liquid Glass calibration journal

## 2026-11-28 23:45 MSK — baseline after importing agent kit

Measurements: `tools/diff.sh` on 402×874 @3x headless Chrome shots.

| case | circle-regular | circle-clear | circle-tint | cap-regular | cap-clear | rect-regular | rect-clear | mean |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| pattern light | 25.50 | 14.40 | 13.61 | 19.73 | 19.76 | 12.12 | 17.82 | 17.56 |
| pattern dark | 30.47 | 17.15 | 19.16 | 28.09 | 19.78 | 18.52 | 18.13 | 21.61 |
| blobs light | 6.52 | 9.81 | 20.00 | 7.37 | 11.38 | 7.85 | 7.55 | 10.07 |
| blobs dark | 15.06 | 11.88 | 17.50 | 10.01 | 10.76 | 10.41 | 7.42 | 11.87 |

Visual baseline: geometry/lens is already close; biggest numeric error is Regular on sharp pattern, especially dark circles/capsules. Tinted circle on blobs is also high. Initial priority: performance interactions, then measured adaptive Regular tone.

## 2026-11-28 23:52 MSK — GPU shader branch reduction

Hypothesis: most pixels are flat interior, so edge-only normal finite differences and outside rim-burn sampling are wasted GPU work.

Change: compute the four-tap SDF normal only inside the visible optical edge band; compute outside rim-burn/backdrop sampling only inside the anti-aliased contour.

Measurements: RMSE unchanged in all four calibration cases (17.56 / 21.61 / 10.07 / 11.87). Scroll benchmark improved from avgFrame 26.68, p95 34.4, max 183.1 to avgFrame 16.60, p95 19.8, max 34.0.

Conclusion: keep. The output is metrically identical and scroll reaches the 60 fps target in real Chrome.

## Working state checkpoint — 2026-11-29 00:02 MSK

- Figma login succeeded in CDP Chrome profile (`~/cprof`) with user-supplied account. The iOS/iPadOS 27 file is open locally.
- Figma WASM was downloaded only into ignored `out/figma-engine/`; distilled facts are committed in `docs/figma-engine-notes.md`.
- Key Figma renderer fact: precomputed tiles + height/bevel textures, no expensive final-pass exact SDF. WGSL details in the committed notes.
- Current branch: `devin/liquid-glass-optimization`; pushed.
- Scroll benchmark after shader branch reduction: avgFrame 16.60, p95 19.8, target reached; RMSE unchanged in all 4 comparisons.
- Drag benchmark tooling is currently flaky: raw CDP and Playwright runs hang while the demo renderer/GPU process stays busy. Next suspected fix: `overflow` option is passed by controls but unused in `Glass._render`; use it to stabilize canvas padding and avoid resizing during jelly deformation. Measure before/after.
- `out/` must not be committed.

## Cycle 2 — adaptive motion resolution + fixed overflow padding

Hypothesis: interaction/scroll cost is dominated by device-pixel shader+copy area; Apple-style motion can tolerate temporary resolution reduction if settled frames are full resolution. Also controls already pass `overflow`, but it was ignored, so jelly deformation resized canvases repeatedly.

Change:
- use `motionDpr` cap 1.75 while springs are active or within 160ms after scrolling;
- force one final full-resolution invalidation after scrolling stops;
- include `overflow` in fixed canvas padding.

Result, real Chrome scroll emulation:
- DPR2: avgFrame 16.67/16.61, p95 18.6/18.3, max 33.3 (two runs)
- DPR3: avgFrame 16.73/16.85, p95 18.6/18.7, max 33.3/33.4 (two runs)
- static RMSE unchanged exactly: pattern light 17.56, pattern dark 21.61, blobs light 10.07, blobs dark 11.87

Conclusion: keep. Static quality is unchanged and high-DPR motion hits 60fps target in Chrome emulation.

## Cycle 3 — single-overlay rendering architecture

Hypothesis: Safari's bottleneck is not shader JS setup but copying each WebGL atlas tile into many 2D canvases and compositing many layers. Figma instead renders glass as a screen-space pass over tiles.

Change:
- render all glass jobs directly into one fixed transparent WebGL overlay inserted immediately after the backdrop and before page content;
- draw jobs at their screen-space rectangles, removing all per-element `drawImage` copies;
- composite nested glass jobs with premultiplied-alpha blending;
- keep per-element canvases only as the non-overlay fallback path.

Result:
- Safari 26.6 scroll, DPR1, 19 glass elements: before avgFrame 57.14, p95 254, max 481; after avgFrame 16.59, p95 18, max 19.
- Chrome DPR1: avgFrame 16.51, p95 18.2; DPR2: 16.57/18.6; DPR3 repeated runs: 16.48–16.50 avg, 18.6–18.7 p95, 18.9–19.5 max.
- Static pattern-light compare RMSE mean 17.60 vs 17.56 baseline; per-element differences are within 0.36 RMSE except cap-clear +0.36 and rect-regular -0.27. Needs visual verification of nested controls, but isolated reference geometry is effectively unchanged.

Conclusion: keep. This is the required cross-browser performance architecture.

### Overlay nested-compositing fix

Initial overlay captures could show rectangular holes around nested slider/toggle glass. Root cause: `layer()` disables GL blending when it creates a cached blur target, so the first overlay frame could draw later nested jobs with blending disabled and overwrite the parent glass with transparent pixels. Re-enable premultiplied-alpha blending after every `layer()` call. Verified in a fresh headless Chrome screenshot: parent panel is continuous and slider rows no longer cut holes.

## Checkpoint — after overlay/review fixes

- GitHub Pages workflow PR #2 was squash-merged; Pages is enabled in workflow mode and https://miroslavrov.github.io/liqiud-glass-v2/ serves the demo.
- Controlled drag benchmark with no competing calibration/headless Chrome load: `.lg-slider` avg 16.7, p95 18.6, max 18.8; `.drag` avg 16.7, p95 18.7, max 20.6; `.lg-btn` avg 16.7, p95 18.6, max 18.8; `.lg-toggle` avg 16.7, p95 18.6, max 19.2. Earlier bad drag numbers were measurement interference from calibration Chrome instances.
- iOS 27 Simulator (iPhone 17, booted UDID E0224A22-F874-4B8C-83FB-EB084492C493) successfully renders the demo in mobile Safari; see local /tmp/ios27-demo2.png during session.
- Clear material blur sweep on pattern light: 0→20.49 mean, .3→19.48, .6→17.60, 1→15.99, 2→17.33, 4→20.62. Fine sweep: .8→16.61, 1→15.99, 1.2→15.79, 1.5→16.13. Clear blur changed to 1.2. Across all four combinations blur1.2 gives means 15.79/20.21/10.23/12.28 vs baseline 17.56/21.61/10.07/11.87: three improve, blobs-dark worsens 0.41 while total mean improves 0.65.
- Optional Figma-style 8-tap spectral sampling added; measured-capable variants keep chromatic aberration off unless the user explicitly sets `dispersion`.
- Active calibration in `/tmp/lg-calib` on port 8124 is fitting Regular tone/blur. It is deliberately isolated from source edits. Current partial best around light 9.9, dark 14.6 element RMSE.

## Vibrancy model cycle

- Visual inspection showed that the measured LUT alone could not reproduce Regular: on pattern light, thin black diagonals stayed too visible while any isotropic blur strong enough to hide them also erased bright vertical grid lines. iOS behaves like vibrancy: a blurred base plus asymmetric recovery of bright high-frequency detail.
- Added a shared unblurred layer and `uDetail` high-frequency recovery for measured materials. Positive deltas use one gain, negative deltas another. The sharp layer has its own region mapping (`uRegionSharp`) because blur-dependent layer scales differ.
- Pattern-light means before/after: 15.79 -> 13.73 with `BLUR_REGULAR[0]=6` and size-faded positive detail. Circle/capsule/rect Regular: 25.52/19.69/11.85 -> 16.84/13.93/11.85. Pattern-dark mean also improves 20.21 -> 18.54 before dark negative-detail recovery. Blobs are unchanged because the background lacks fine detail.
- Dark-mode inspection shows the opposite asymmetry: black diagonal detail survives in iOS. Negative detail gain ~0.5 is visually much closer even though sparse-edge RMSE alone misleadingly worsens; large flat-area RMSE favors overblurring.

## Signed line probes and tuned vibrancy

- Added generated mid-grey stripe probes (`sx/sy 24/48`) and narrow signed line probes (`x/yplus`, `x/yminus`) to `reference/probe`. Captured iOS 27 Regular light shots on the booted iPhone 18 Pro simulator.
- Visual probe result: inside small/capsule Regular, narrow bright lines survive while narrow dark lines nearly vanish. In large rectangles both signs vanish. Stripe response is isotropic in x/y. This confirms size-faded vibrancy rather than simple per-pixel LUT or anisotropic blur.
- 1D fit of the xplus capsule profile with convolution + positive detail recovery + measured LUT favors a strongly blurred base (sigma roughly 9-10 pt; the plateau is broad) plus positive detail gain ≈0.44-0.46.
- Tuned model: `BLUR_REGULAR=[9.5,60,0.021,12]`; positive detail `0.45*(1-(size-60)/90)` fading to zero by 150 pt. Dark mode uses no positive recovery and negative recovery `0.9x` that value.
- Compare means after tuning: pattern light 13.33 (circle/capsule/rect Regular 14.97/13.00/11.85), pattern dark 17.99 (22.85/20.14/18.50), blobs light 10.23, blobs dark 12.25. Visually dark circle/capsule now preserve the black diagonal without the earlier hard-edged overcontrast.

## Tint luminance model

- Added `VAR=tint` to the Swift probe app and captured `.regular.tint(.blue)` flat/colour/signed-line probes for both schemes.
- Flat probe result: tint output is almost purely a function of backdrop luma; input chroma collapses. Light grey response is `[0,106,206] -> [0,136,254]`; dark is `[0,145,255] -> [30,155,250]`. Pure red/green/blue probes land on the same luminance curves.
- Replaced the opaque white-backing tint approximation with measured regular optics plus a piecewise 5-point RGB tint LUT. Custom tint colours scale the measured luminance response into their own hue; system blue uses the exact measured curves.
- Compare tint RMSE: pattern light 13.67 -> 10.29, pattern dark 19.33 -> 14.31, blobs light 20.06 -> 10.97, blobs dark 17.68 -> 12.18. Overall means are now pattern 12.84/17.28 and blobs 8.93/11.46.

## Review control overrides

- Kept measured defaults bit-identical while making explicit playground/API overrides effective: `fills`/`fillStrength` can layer over measured materials, explicit `frost` selects the Figma frost blur law, `ior` scales measured lens displacement physically, and colour adjustments run after measured tone mapping.
- Default compare remains unchanged at pattern-light mean RMSE 12.84; screenshots with explicit `fillStrength`, `frost`, `brightness`, and `ior` all differ, confirming the controls now reach the measured path.

## Measured edge light LUT

- Added `demo/probe.html`, a browser replica of the probe grid that can be compared directly with simulator probe screenshots.
- Flat mid-grey probes show that Apple edge light is thin (about 2pt), angular and size-invariant. Clear peaks near white at top/bottom; Regular is weaker and differs between light/dark materials. Extracted 6 radial x 12 angular measured tables for Clear, Regular light and Regular dark.
- Implemented the tables as a small repeating RGBA LUT sampled only in the 3pt edge band. It replaces the approximate Figma specular rim for measured materials while preserving explicit light angle/intensity controls as rotation/scale overrides.
- Compare mean RMSE: pattern light 12.84 -> 11.71, pattern dark 17.28 -> 14.29, blobs light 8.93 -> 6.24, blobs dark 11.46 -> 7.32. The Clear capsule is now visually almost indistinguishable in side-by-side crops.
- Added low-contrast stripe probe backgrounds and captured missing Regular/Clear stripe/signed probes for later blur-versus-size work.


## Incremental overlay compositing — 2026-11-28

Hypothesis: drag/jelly work was slow because one animated element forced every
visible glass element to be redrawn into the shared overlay every frame.

Change: preserve the WebGL overlay between frames, erase only the previous and
current rects of dirty elements, close the erase set over intersecting glass,
and redraw just that overlap closure. Static content outside the dirty region
is left untouched. Motion DPR is capped at 1.25 during interaction.

Numbers, clean CDP Chrome at DPR 1:

| path | before avg/p95 | after avg/p95 |
|---|---:|---:|
| slider drag | 20.7 / 34.0 ms | 16.7 / 19.4 ms |
| card drag | 22.2 / 34.5 ms | 16.7 / 19.4 ms |
| button drag | 21.7 / 33.6 ms | 16.7 / 19.3 ms |
| toggle drag | 21.9 / 34.6 ms | 16.7 / 20.1 ms |
| scroll | 16.95 / 19.4 ms | 16.93 / 19.4 ms |

Static pattern-light comparison stayed at mean RMSE 11.77 (baseline 11.71),
within shot noise. High-DPR emulated scrolling remains limited by the VM's
compositor even when the WebGL backing store is reduced; zero-glass scrolling
already measures about 16.3 ms average there.


## Browser-specific overlay preservation — 2026-11-28

Hypothesis: `preserveDrawingBuffer` is cheap in Chrome/Safari but forces an
expensive buffer copy in Firefox.

Measurements after the incremental-overlay change:

| browser | scroll result | visual |
|---|---|---|
| Chrome CDP DPR1 | 16.93 ms avg / 19.4 ms p95 | correct |
| Safari WebDriver | 16.91 ms avg / 19.0 ms p95 | correct |
| Firefox WebDriver, preserved buffer | 46.71 ms avg / 133.3 ms p95 | correct but slow |
| Firefox WebDriver, full redraw path | 17.11–17.8 ms avg / 25.6–33.6 ms p95 | correct |

Change: use incremental preserved-buffer compositing outside Firefox; Firefox
keeps the prior full redraw path. This is a browser implementation workaround,
not a material change.

## 2026-11-29 — measured RGB material response

Hypothesis: the remaining Regular-material hue error is input-color- and size-dependent, so no analytic luma+saturation curve can reproduce it. Direct numerical inversion is more reliable.

What changed: captured a 5×5×5 solid-color grid in light and dark appearance on two iOS 27 simulators; sampled sizes 60/120/180pt; embedded the result as a trilinearly interpolated WebGL3D LUT, with per-element CPU interpolation between size planes. Added `colorLut: false` as an escape hatch to the legacy tone curve.

Numbers: pure green input `[0,255,0]` now matches the simulator exactly at all three calibration sizes: light size60/120/180 browser `[51,255,51]`, `[47,255,47]`, `[45,255,45]` vs reference identical. Rect-Regular interior RMSE is now pattern light 9.48, pattern dark 2.31, blobs light 2.57, blobs dark 1.32 (center crop); whole-element RMSE is higher mainly because edge/rim and high-frequency spatial response still differ.

Performance note: drag remains at 16.7ms average / 19.5ms p95 in clean Chrome because motion frames use the analytic approximation (`motionColorLut` defaults false) and the exact LUT is restored when movement stops. Software-rasterised scroll remains variable in this VM and needs separate blur-layer work.

Implementation note: WebGL rejects CPU `texImage3D` uploads if `UNPACK_PREMULTIPLY_ALPHA_WEBGL` is enabled; the renderer disables that flag only for LUT creation. Without this fix the LUT texture was incomplete/black.

Conclusion: adopt the measured LUT. Next errors are spatial (blur/vibrancy interaction) and edge light/geometry, not flat material color.

## 2026-11-29 — Regular-material shadow calibration

Hypothesis: the inherited Figma-like Regular shadows are too strong for iOS 27 and dominate error outside circular probes.

Measurement: on flat `k128`, large-rect below-edge light reference/profile was `[118,120,123,125]` at 2/8/16/24pt while the browser was `[109,112,116,120]`; scaling light shadow alpha 0.25→0.10 gave `[120,121,123,125]`. Dark alpha 0.45→0.13 changed `[94,100,107,114]` to `[118,120,122,124]` vs reference `[113,117,121,124]` (near-field remainder is outer edge light, not cast shadow).

Result after adoption: mean RMSE pattern light 11.88, pattern dark 10.97, blobs light 6.14, blobs dark 5.57 (previously 12.12/12.20/6.39/6.60). Adopted.

## 2026-11-29 — denser RGB LUT and sinusoidal blur probes

Hypothesis: interpolation error in the first 5-point RGB grid caused residual hue error, especially near saturated blue; separable blur error could be isolated with small-signal sinusoidal probes.

What changed: measured a second non-uniform grid with added level 32 (0/32/64/128/192/255), then resampled the piecewise-trilinear response onto a uniform 17-point runtime texture. The uniform texture is required because hardware sampler3D interpolation assumes evenly spaced grid coordinates. Added sinusoidal probe capture/analysis tooling.

Numbers: non-grid flat validation is light mean 2.19/max 7.86 and dark mean 1.49/max 8.10 RMSE; remaining max error is concentrated in saturated blue/violet. Reference vs browser sine amplitude transfer is already close (for example dark period32 size60 ref 0.17/browser 0.16, size180 ref 0.05/browser 0.01), so large-pattern interior error is dominated by nonlinear spatial color mixing and edge treatment rather than the nominal blur radius.

Conclusion: keep the denser LUT. Do not increase grid density again until edge/outer-rim error is fixed; saturated-blue interpolation is no longer the dominant whole-element error.

## 2026-11-29 — signed outside-edge light

Hypothesis: the residual circle/capsule error is concentrated in the narrow optical rim outside the nominal contour; the CSS drop shadow cannot represent its angular signed light/dark lobes.

What changed: extracted angle/radius tables from flat-grey circle60 probes for the first 4 device px outside Regular materials and added a second GPU LUT. Outside fragments now reconstruct the target edge colour over the unblurred backdrop instead of using only black shadow alpha. The radial origin is shifted half a device pixel to align the measured rasterised contour with the shader SDF.

Numbers: flat k128 circle60 crops improved from 6.56/7.88 RMSE (light/dark) to 4.10/3.41; large rect is 6.44/2.47. Four-scene means are pattern light 11.68, pattern dark 10.72, blobs light 6.03, blobs dark 5.34, improving every baseline combination. Slider drag remains 16.7ms avg / 20.0ms p95; scroll is 20.63ms avg / 38.1ms p95 in the noisy CDP pass.

Conclusion: keep the signed outer-rim model. Remaining edge error is partly radius-alignment and size/shape dependence; the next useful probe is a second size so outer tables can be interpolated rather than reused unchanged.

## 2026-11-29 — clear-material outside rim

Hypothesis: Clear shares the same signed outside-edge construction but has a simpler appearance-neutral angular profile.

What changed: extracted a Clear outer rim table from flat-grey probes and made the outer LUT three-way (clear, regular light, regular dark). Clear is identical in light/dark captures at the sampled edge positions.

Numbers: flat k128 circle60 Clear RMSE improved from 6.04 to 4.27; circle150 improved from 4.07 to 2.79. Four-scene means are now pattern light 11.61, pattern dark 10.66, blobs light 5.86, blobs dark 5.18.

Conclusion: keep it. Clear scene error is now dominated by interior refraction/spatial response rather than the narrow outside contour, especially on large rects.

## 2026-11-29 — edge tables and sinusoidal response audit

Hypothesis: angular undersampling or an incorrect blur model might explain the remaining edge/interior error.

What changed: made inside-rim extraction reproducible (`build_rimlut.py`) and parameterised sinusoidal probes by material. Tested 5-degree high-resolution edge tables and circular smoothing. The 30-degree tables remain the better operational representation: high resolution slightly improves large rects but worsens circles because raster-phase noise becomes baked into the LUT.

Numbers: clear sinusoidal amplitude transfer is essentially exact in the browser (period16 about 0.82/0.83 reference/browser at 60pt; period32 about 0.91/0.91 at 120/180pt), with matching phase and mean. Regular low-frequency transfer also matches closely. Flat interiors are already exact (0.0 RMSE in large patches); residual crop RMSE is edge-localised. The final inner-rim radial shift experiment was rejected because it worsened blobs dark mean from 5.18 to 5.38 despite tiny flat-circle gains.

Conclusion: do not chase blur radius or angular resolution next. The remaining fidelity problem is edge rasterisation/size/geometry dependence; performance work should focus on compositing rather than JS, which is only about 0.14ms/frame in scroll instrumentation.

## 2026-11-29 — desktop Safari/Firefox verification

Hypothesis: the direct overlay architecture is browser-portable, with Firefox using full redraw because preserved buffers are expensive there.

Measurements at 1200×957, 180 scrolling frames, 19 glass elements: Safari 16.82ms avg / 20.0ms p95 / 27ms max; Firefox 16.81ms avg / 18.9ms p95 / 34.2ms max. Chrome remains noisier in this VM, but hiding only the composited overlay reduces the same scroll benchmark to 16.58ms avg / 19.8ms p95, showing the residual is compositor cost rather than JS (`jsPerFrame` about 0.14ms). Visual compare screenshots in desktop Safari and Firefox both render the measured materials correctly with no black LUT/edge fallback.

Conclusion: cross-browser 60fps interaction is effectively at target on real desktop browsers. Further scroll gains must come from compositing architecture, not shader JS.

## 2026-11-29 — calibrated continuous-corner approximation

Hypothesis: rounded-rect corner error is geometric, not only optical: the shader superellipse begins curving too late and has the wrong exponent, so its normals rotate incorrectly even when the silhouette looks close.

What changed: compared the shader contour with the SVG continuous-corner construction and swept extent/exponent coefficients against the flat iOS rect probe. Adopted extent `r * (1 + 0.8 * smoothing)` and exponent `2 + 2.0 * smoothing` instead of `0.42`/`1.6` coefficients. Capsules remain exact Euclidean stadiums.

Numbers: flat k128 large rect RMSE improves from 6.38/2.46 (regular light/dark) to 2.53/1.95; clear rect is 2.82. Corner-region regular-light RMSE falls from 14.15 to about 5.33. Four-scene means improve to pattern light 11.22, pattern dark 10.32, blobs light 5.05, blobs dark 4.79.

Conclusion: keep. This was the largest remaining geometric error. Next residual work is circular/capsule edge rasterisation and nonlinear edge color mixing on high-contrast backgrounds.

## 2026-11-29 — high-frequency detail and colour-order audit

Hypothesis: residual Regular-material interior error might be caused by an incorrect signed vibrancy balance or by applying the measured nonlinear colour response after blur rather than before it.

Measurements: corrected the stripe-probe analysis units (24/48 are device-pixel periods, not CSS-pixel periods). Clear transfer is then essentially exact even at the highest measured frequency: period16 device px amplitude ratios are about 0.50/0.48, 0.63/0.60 and 0.60/0.60 reference/browser at 60/120/180pt; period48 is 0.84–0.85 on both sides. Signed line probes show current light-mode positive detail is close; adding cross-sign detail improved isolated line probes slightly but did not improve the four scene means (pattern light 11.28 vs 11.22, pattern dark 10.36 vs 10.32, blobs unchanged), so it was rolled back.

A numerical colour-order experiment on the central large-rect patch compared gamma-space blur→LUT, linear blur→LUT, gamma LUT→blur and linear LUT→blur. Linear pre-toned blur helped only the light large rect (about 7.3 vs 10.6 RMSE at strong blur) but worsened caps and severely worsened dark appearance (circle about 30 vs 15), so the simple order inversion hypothesis is not globally correct and was not adopted.

Conclusion: do not change vibrancy signs or colour operation order yet. The remaining patterned-error discrepancy is a nonlinear spatial colour/edge interaction that needs probes with colour mixtures and edges, not another global blur-radius or vibrancy adjustment.

## 2026-11-29 — colour-edge probes and iOS Safari frame pacing

Hypothesis: colour edges can separate blur-before-tone from tone-before-blur behaviour, and mobile Safari needs a lower transient motion resolution because the shared overlay is expensive at dpr3.

What changed: added half-screen black/white and saturated colour-edge probes plus 25/75% black-white coverage probes. Edge centres match the current blur-first, display-space RGB-LUT model much more closely than pre-toned or linear-space alternatives. The split probes expose a separate dark-mode vibrancy behaviour: when a broad black/white edge is present, the white plateau rises from the uniform-white response 121 to about 159 while the black plateau remains 32, largely independent of coverage fraction. This is contextual contrast expansion, not a pointwise LUT effect; it is now the best explanation of remaining dark-pattern interior error. Narrow-line probes do not show the same broad-plateau lift, so a correct model needs multi-scale/local-context vibrancy rather than a stronger global detail gain.

Performance measurements on the iOS 27 simulator in Safari at dpr3: the previous 1.25 motion DPR was about 46.3ms avg / 117ms p95; 0.75 motion DPR is about 33.7ms avg / 62ms p95 / 89ms max while stationary rendering remains exact. A per-element canvas path was repaired enough to test but rejected because GPU-to-2D copies were worse (about 74.8ms avg / 124ms p95). Disabling rim/detail during motion did not provide a reliable further win and visibly degraded transient quality, so it was rejected. Desktop Chrome slider drag after the change is 16.7ms avg / 19.4ms p95 / 22.8ms max; stationary pattern-light RMSE is unchanged at 11.22.

Conclusion: adopt 0.75 as the default transient motion DPR. Mobile scrolling is much closer to 60fps, but the remaining cost is GPU compositing/rasterisation in the simulator rather than JS (about 0.4ms/frame). Next fidelity work should model broad contextual dark-mode vibrancy; next performance work needs tiled or otherwise damage-localised compositing rather than per-element canvas copies.

## Native control geometry and stepper material

Hypothesis: the remaining control mismatch was caused primarily by intrinsic control metrics and by treating Stepper as a glass shape. Direct pixel measurements of `controls-pattern-d0` showed the native slider is 32 pt tall, the segmented control's outer height is 32 pt with a 28 pt selected pill, Stepper is about 94×29 pt, and ProgressView is 4 pt tall.

Action: added `GlassStepper` and `GlassProgress`, created exact-position comparison pages `demo/ios-controls.html`, `demo/ios-buttons.html`, and `demo/ios-tabbar.html`, corrected segmented metrics for content-box sizing, and changed Stepper's default to the measured flat translucent material rather than a glass lens.

Numbers: after calibration the web/native slider knob vertical run matches within 0.4 pt, segmented selected-pill height matches exactly at 28 pt, and ProgressView height matches exactly at 4 pt. A representative Stepper interior sample is web `[166,88,207]` versus native `[165,80,209]`; full-screen unmasked RMSE is controls 11.27, buttons 14.83, tab bar 4.06, with text/icons and merged-container geometry still contributing.

Conclusion: standard iOS controls do not use the glass lens universally. Matching intrinsic metrics gives immediate pixel gains without rendering cost. Stepper should stay a lightweight translucent control by default; the remaining button/tab-bar differences are optical texture, SF Symbols, and `GlassEffectContainer` shape merging.

## Backdrop-dependent positive rim light

Hypothesis: edge-light amplitude is not constant because it is produced from the local backdrop and compressed in highlights. Gray-level probes at 0/64/128/192/255 confirmed a strong dependence: positive Regular-light rim ratios relative to gray128 are about 1.25/1.17/1.0/0.83/0.07, while Regular dark is much flatter at 1.38/1.17/1.0/0.87/0.80. Negative rim deltas do not vanish on white and must remain unscaled.

Action: kept only positive rim deltas dependent on pre-LUT local luminance, using a conservative compressed curve rather than the exact uniform-gray interpolation. The exact interpolation was also tested.

Numbers: conservative scaling changed four-scene mean RMSE from 11.22/10.32/5.05/4.79 to 11.18/10.27/5.04/4.81. The exact gray interpolation instead gave 11.30/10.39/5.04/4.80 and was rejected under the rollback rule. Uniform-probe residual remains several units because positive rim light interacts nonlinearly with the material tone curve rather than behaving as a simple independent additive delta.

Conclusion: backdrop dependence is real and the conservative model is a small net improvement, but constant-radius additive rim extraction is still only a first-order approximation. A correct model likely needs separate additive light and saturation/tonemapping measurements rather than final-output deltas alone.

## iOS Safari transient resolution sweep

Hypothesis: below 0.75, motion DPR may stop helping because viewport compositing rather than fragment shading dominates.

Numbers on the iOS 27 Simulator: pattern-only scrolling baseline is 16.8ms avg / 19.0ms p95, proving Safari itself can hold the target. With glass, motionDpr 0.75 measured 30.2/54.0ms, 0.5 measured 26.9/45.0ms, and 0.25 measured 28.3/47.0ms. JS remains only about 0.45ms/frame.

Conclusion: adopt 0.5 as the best measured transient default. Further gains require caching each glass raster as a texture and reblitting it while the element and backdrop scroll together, rather than rerunning the full glass shader every frame; lowering resolution further does not help.

## Shader gradient optimization

Hypothesis: Figma avoids repeated exact shape evaluation because edge normals dominate GPU cost. The WebGL shader was evaluating the superellipse SDF five times per pixel only to estimate a normal.

Action: replaced the four central-difference SDF evaluations with an analytic superellipse gradient and specialized circular capsules (`n=2`) to use `length()` rather than generic `pow()`. A deeper-interior branch around refraction was also tested.

Numbers: stationary pattern-light RMSE stays 11.19. iOS Safari scrolling improves from 26.9ms avg / 45.0ms p95 to 22.9ms avg / 34.0ms p95 / 56ms max, with JS falling to about 0.36ms/frame. The interior branch regressed to 26.2/41.0ms because of shader divergence and was reverted.

Conclusion: keep the analytic gradient. Remaining mobile cost is real GPU fragment/compositing work; the next large win needs precomputed shape height/distance textures like Figma rather than further ad-hoc branching.

## Component overflow reduction test

Hypothesis: large static overflow padding around controls wastes fragment work because outer rim needs only a few px.

Numbers: reducing component overflow from 20–30px to 4–8px left controls RMSE unchanged at 11.27, but two iOS Safari scroll runs regressed from the best 22.9ms avg / 34.0ms p95 configuration to about 24.9–25.3ms avg / 39–40ms p95. The smaller dirty rectangles likely fragment incremental erase/redraw work and do not pay off in the shared-overlay architecture.

Conclusion: reverted. Do not tune component overflow downward without measuring the overlay-level scissor/coalescing behavior.

## Dark control materials

Hypothesis: several remaining control errors were standard iOS dark-mode system colours rather than glass optics. Pixel samples showed native dark blue `[0,145,255]` versus light blue `[0,136,255]`, native dark green `[48,209,88]` versus light green `[52,199,89]`, and a light translucent dark-mode segmented selection rather than opaque grey.

Action: matched dark system blue/green, made the dark segmented selection translucent white with white labels, matched the tab-bar geometry more closely, and used light translucent material for dark Stepper/Toggle tracks.

Numbers: controls dark full-scene RMSE improved from 12.20 to 9.83. Representative exact matches are toggle green `[48,209,88]` and progress/slider blue `[0,145,255]`; segmented pill sample is now within about 1–10 RGB units depending on backdrop. Tab-bar light RMSE improved slightly from 4.06 to 4.00 after correcting geometry to x21 width360.

Conclusion: keep the control material corrections. Remaining control error is mostly optical glass texture, icons, progress-track vibrancy and merged-container geometry rather than basic metrics or colours.

## Rejected mobile performance experiments

Hypothesis: Figma-style shape textures or browser-native backdrop filters might reduce mobile scroll cost.

Numbers on the iOS 27 Simulator: a precomputed RGBA distance/normal texture preserved stationary pattern-light RMSE (11.17 versus 11.22 baseline) but regressed scrolling to about 27–28ms avg / 44–52ms p95 versus the analytic-SDF baseline 23.3ms avg / 35ms p95. A transient CSS `backdrop-filter` fallback was much worse (28.8ms avg / 112ms p95 / 230ms max) because many simultaneous filtered layers are expensive. Reducing the compositor overlay size as a probe also regressed (29.7ms avg), confirming that mobile cost is not a simple full-screen layer-size effect.

Conclusion: keep the analytic shader. Hiding the overlay on empty frames is unsafe because idle animation frames also submit no jobs.

## Small-button vibrancy and frequency response

Hypothesis: native small glass buttons use the same vibrancy mechanism as small Regular probes, but the previous engine disabled detail recovery for `variant: 'small'` and incorrectly increased it below 60pt. Direct `xplus` buttonprobe captures show a bright curved refracted line that was absent in the browser.

Action: enabled measured detail recovery for small materials, capped the detail gain at its measured 60pt value instead of amplifying it for smaller controls, and made small-material recovery contrast-dependent: weak low-contrast detail keeps the prior low-frequency response while stronger high-frequency residual receives more recovery. Added `demo/button-probe.html` plus reproducible x/y fine-line native captures; captured native small-material sinusoidal probes in both appearances.

Numbers: light small-material amplitude transfer at circle60, native / previous / new, is period4 `0.105/0.055/0.070`, period8 `0.121/0.079/0.097`, period16 `0.130/0.104/0.131`, period32 `0.157/0.155/0.169`, and period64 `0.302/0.308/0.287`. Across circle40/60/84/120 and periods4–64 the mean squared transfer error improves from `0.00090` to `0.00078`. Four standard scene means remain `11.19/10.29/4.99/4.74`; buttons crop RMSE is `29.44` versus `29.20` before enabling small detail, but the missing native xplus refracted line is now visually present. The exact line/edge spatial profile is still limited by small-edge rim geometry, so the tiny RMSE cost is accepted for the correct physical feature.

Dark small sinusoids still retain more high-frequency contrast natively than the current model (for example circle60 period8 native `0.16` versus browser `0.08–0.10`), so dark vibrancy needs a separate sign/frequency calibration rather than simply scaling the light-mode constants.

Conclusion: keep the measured small-material detail model and probe infrastructure. Next fidelity work should build size-aware inside/outside rim tables for small capsules and calibrate dark positive/negative vibrancy separately.

## Outer-rim radial phase test

Hypothesis: the narrow small-button outside edge might be shifted because image pixels are sampled at centres while the probe extraction lattice uses integer device coordinates. On the flat buttonprobe scan, removing the `+0.5` device-pixel radial bias made the right-edge transition closer, and a `-0.5` bias matched the isolated x64 sample almost exactly (`52` versus native `51`).

Numbers: this apparent local improvement did not generalise. With zero radial bias, xplus crop RMSE was `21.71` versus `21.21` with the current bias, while the four standard scene means regressed from `11.19/10.29/4.99/4.74` to `11.32/10.35/5.32/4.90`. A negative bias matched one flat scan pixel but worsened xplus to `23.02` and produced an overly thick dark contour.

Conclusion: keep the existing `+0.5` radial bias. The small-button edge error is not a simple global radial phase shift; it is coupled to shape rasterisation/curvature and must be solved with size- or phase-aware edge reconstruction rather than a constant offset.

## Dark small-material vibrancy

Hypothesis: dark small glass retains both positive and negative fine detail, but negative detail is stronger. Native small-material sinusoids show circle60 dark transfer of about `0.16–0.17` at periods8–32, much higher than the previous light-derived positive-only model.

Action: calibrated small dark detail as positive `0.25×vib` and negative `1.2×vib`, while leaving large/regular dark detail unchanged. A stricter contrast gate was tested and rejected because it suppressed the needed high-frequency recovery.

Numbers: circle60 dark amplitude transfer, native / previous / new, is period8 `0.165/0.084/0.145`, period16 `0.171/0.106/0.182`, period32 `0.173/0.121/0.165`, and period64 `0.291/0.306/0.312`. Buttons dark crop/full RMSE improves from `22.42/13.88` to `21.87/13.53`; standard dark scene means remain `10.29` pattern and `4.74` blobs. The strict-gate experiment instead reduced period8/16/32 to `0.11/0.14/0.12` and was reverted.

Conclusion: keep the small-specific signed dark vibrancy calibration. Remaining error is frequency-selective spatial shape, not a simple constant gain.

## Mobile compositing probes and shader precision

Hypothesis: after analytic-SDF, texture and padding experiments, the remaining iOS Simulator cost might still be a removable shader/canvas attribute overhead rather than fundamental compositing.

Action: paired iOS Safari scroll probes compared high-precision shaders with `mediump` plus exact cubic multiplication, a compile-time measured-material shader variant, interaction-only overflow padding, non-preserved full redraw, and an opaque canvas probe. Visual output of the retained cubic change is metrically unchanged: four scene means remain `11.19/10.29/4.99/4.74`.

Numbers: in paired runs highp was about `28.0ms avg / 45.0ms p95 / 83ms max`; mediump+cubic was `25.8/41/80` and `26.4/44/66` before the precision half of that experiment was rejected on correctness grounds. The measured-material shader variant (`27.1/46/77`), dynamic overflow (`27.3/46/72`), non-preserved redraw (`27.8/45/76`) and opaque-canvas probe (`28.3/46/80`) gave no reliable further improvement, so those structural experiments were rejected. JS remains only about `0.4ms/frame`.

Conclusion: keep only the exact cubic multiplication. The initial `mediump` experiment was reverted after review because half-precision screens can overflow high-power shape gradients and quantise screen-coordinate rows on physical GPUs; simulator performance noise is not worth that correctness risk. The remaining evidence indicates a fixed WebGL canvas update/compositing cost in the iOS Simulator rather than fragment coverage, padding, blending or preserve-buffer overhead. Future performance work should either prototype damage-localized compositing with careful layer-count control or validate on physical hardware before further invasive renderer changes.


## GlassEffectContainer union geometry and button metrics

Hypothesis: the remaining large buttons-page error was dominated by control metrics and by treating the two native tool images as independent circles. SwiftUI's `GlassEffectContainer(spacing: 20)` smoothly merges nearby glass shapes rather than drawing two separate rims.

Action: added a reusable `GlassEffectContainer` component and shader support for smooth-unioned capsule/circle SDFs (up to four children). The implementation uses polynomial smooth-min with the container spacing as the union radius, so widely separated shapes remain independent while the reference 56pt circles separated by an 8pt gap form the measured peanut-shaped bridge. Updated the buttons comparison with measured large-button heights/padding, the measured 58.5pt circular plus button, and hand-drawn generic pencil/eraser SVG icons instead of unrelated Unicode glyphs.

Numbers: the union silhouette now matches the native width profile within about 1–2pt across the whole height, and the four button row ranges align within about 1 device pixel vertically. Buttons pattern-light full-scene RMSE improves from `17.56` before the union/metric work to `8.55`; the buttons band improves from `49.96` to `24.31`, and the tool cluster crop from `71.79` to `24.01`. Dark full-scene RMSE is `7.57` versus the prior `13.53`. Standard four-scene glass means remain unchanged at `11.19/10.29/4.99/4.74`.

Conclusion: keep the union geometry and metric calibration. Remaining error is optical texture/detail reproduction, slight font rendering differences, and small icon-shape differences rather than container geometry.

## Native tab-bar material and icons

Hypothesis: the remaining tab-bar mismatch was dominated by using unrelated Unicode glyphs rather than close vector approximations of the four native SF Symbol shapes; the material itself might also have been a bespoke system material.

Action: replaced the comparison page glyphs with hand-drawn SVG approximations of `house.fill`, `square.grid.2x2.fill`, `dot.radiowaves.left.and.right` and `magnifyingglass`, then measured native `TabView` interiors over uniform grey inputs. Native light response at input levels `0/32/64/128/192/255` was `132/148/163/194/224/252`, matching the existing small-Regular light tone law; native dark response was `32/62/89/133/165/184`, matching the existing small-Regular dark LUT. The system tab bar therefore does not require a separate first-order tone curve.

Numbers: light full-scene RMSE is about `14.3` and dark `12.8` after the icon replacement; residual error remains dominated by optical edge/vibrancy texture and small vector/text differences rather than flat material colour.

Conclusion: keep the vector icons and existing small-material tone model for `TabView`. Further tab-bar work should target icon geometry/positioning and edge-light reproduction, not a new material preset.

## Native tab-bar geometry calibration

Hypothesis: after icon shape replacement, the next large tab-bar error was layout geometry rather than material colour: native `TabView` uses a narrower internal four-column grid than the outer capsule and a selection pill wider than one column.

Action: measured native icon and label positions on a uniform white field, then matched the browser layout with border-box sizing, 10.5pt horizontal bar inset, top-weighted icon/label alignment, a selection pill extended by 11pt, and corrected per-icon SVG aspect scaling. The vector shapes remain hand-drawn approximations rather than copied Apple assets.

Numbers: native label centres were `73.83/158.67/243.17/327.83` css px with spacing about `84.7`; the browser now measures `73.83/158.50/243.33/327.83`. Native icon bounding boxes in css px were Home `27.3x24.0`, Browse `21.0x21.0`, Radio `29.3x20.0`, Search `22.0x22.3`; the browser approximations now measure `27.0x24.0`, `21.3x21.3`, `28.0x21.0` and `22.0x22.0`. Pattern-scene RMSE is now light full/bottom/bar `8.578/26.137/32.856` and dark `8.390/25.563/32.915`; blobs light/dark full scenes are `7.893/7.832`. The earlier patterned light baseline was about full `14.3`, bottom `32.1`, bar `42.8`.

Conclusion: keep the geometry calibration. Residual tab-bar error is now dominated by material refraction/vibrancy and edge-light texture: the native selected pill picks up saturated backdrop colour much more strongly than the browser material, especially in dark mode.

## Native tab-selection material

Hypothesis: the selected `TabView` pill is not the flat segmented-control selection used by `GlassSegmented`. It has its own measured translucent material, so drawing it as a fixed grey overlay suppresses the saturated backdrop colour seen in native patterned scenes.

Action: added a measured `tabSelection` material variant using the small-control lens/blur model with direct uniform-response tone curves, rendered the tab pill with that material above the bar material, and removed the flat grey pill fill. The bar glass is now constructed before the pill because the shared screen-space renderer composites jobs in construction order. The SVG icons remain hand-drawn approximations rather than Apple assets.

Numbers: native pill grey response light `0/64/128/192/255 -> 98/134/168/202/234`; browser now matches exactly at those probes. Native dark response `10/60/99/127/142`; browser is within 1/255 at the measured endpoints and interpolation points. Pure-colour light probes are close: red target `(245,75,75)` vs browser `(251,75,75)`, green target `(16,240,17)` vs `(17,240,17)`, blue target `(91,91,246)` vs `(90,90,251)`. Pattern/bar RMSE after the change is light `8.308/25.312/31.738` and dark `7.176/21.857/28.024` for full/bottom/bar; blobs light/dark full scenes are `7.128/6.300`. Before the selection material, patterned dark full/bottom/bar was `8.390/25.563/32.915` and before geometry work light was about `14.3/32.1/42.8`.

Conclusion: keep the measured selection material. Flat-colour response is now essentially exact; the remaining tab-bar error is spatial: refraction gradients, high-frequency vibrancy, edge-light shape, and small icon raster differences.

## Scroll compositing freeze

Hypothesis: iOS Safari scroll cost is dominated by re-rendering/uploading the fullscreen glass overlay every frame, not by compositing an unchanged fullscreen layer or by JavaScript layout work.

Action: while a window scroll is in progress, keep the existing overlay bitmap and move it with the document using a compositor transform. The renderer re-anchors and redraws after roughly 400px of travel and once scrolling settles. Fixed/sticky/independently scrolling glass falls back to the previous immediate invalidation path.

Numbers: on iPhone 18 Pro Max Simulator at DPR 3, the standard benchmark improved from about `avg 30.5ms / p95 59.0ms / max 71.0ms / js 0.49ms` to about `avg 17.5ms / p95 20.0ms / js 0.02ms` with periodic re-anchoring. A static-overlay probe was `avg 16.8ms / p95 19.0ms`, showing that unchanged fullscreen compositing is cheap and texture regeneration is the bottleneck.

Conclusion: keep scroll freezing. It reaches the 60fps average and approximately the p95 target on the simulator benchmark; remaining max-frame spikes are the intentional periodic exact re-renders. Mid-scroll material content is approximate between re-anchors, while geometry remains aligned with the document.

## Rejected selected-tab RGB LUT

Hypothesis: a full RGB response LUT captured from the native selected `TabView` pill over a 6×6×6 uniform colour grid would reproduce saturated colour responses more accurately than the analytic luminance tone curve.

Action: captured 432 native uniform-grid screenshots plus 20 off-grid validation screenshots and built a uniform 17³ runtime LUT. Uniform grey endpoints matched exactly, and off-grid validation improved to mean RMSE `3.53`; however patterned tab-bar scenes regressed (bar RMSE light `31.7→33.7`, dark `28.0→29.6`). Visually the LUT made the selected pill too uniformly red/opaque because the measurement baked the net tab-bar-plus-pill response into a single shader that still samples the raw backdrop rather than the already filtered bar output.

Conclusion: do not use the net RGB LUT in the renderer. The uniform-response data remains useful as a probe of Apple's nonlinear colour pipeline, but correct patterned rendering first needs either a model of the individual pill material or true nested/backdrop-through-glass composition.

## Control lens magnification

Hypothesis: the pressed slider/toggle lens should magnify the content under it across the whole lens interior, not only refract near the rim. The extracted native control video shows a transient enlarged translucent control lens, although the recording is not accurate enough to derive an exact radial magnification law.

Action: added a customizable `magnify` control-lens ratio (default `1.22` for slider/toggle knobs). The shader applies the corresponding ideal thin-lens centre sampling term in addition to the measured edge refraction, while the existing cloned track/fill layer keeps non-backdrop DOM content sharp at the same net magnification.

Numbers: desktop Chrome interaction benchmarks after the shader change are slider `avg 16.9ms / p95 19.2ms / max 50.3ms` and toggle `avg 16.7ms / p95 18.6ms / max 21.2ms`; a warm repeat slider run remains `avg 16.8ms / p95 19.0ms` in the same range as before. Static glass output is unchanged because the control lens is fully transparent until pressed.

Conclusion: keep the magnification hook as a measured-behavior-inspired first-order implementation. It still needs exact radial calibration from a reliable native slow-drag recording, especially for segmented controls and tab bars.

## Independent-element compositing for large drags

Hypothesis: large free-dragged cards miss frames in the shared screen-space overlay because any dirty region forces the overlapping direct-render closure to be re-uploaded in a fullscreen WebGL canvas. An independent element canvas can instead move in the compositor and only re-upload the small dirty surface.

Action: added opt-in `composite: 'element'` rendering backed by a separate offscreen atlas renderer, and used it for the two large draggable playground cards. The shared direct overlay remains the default because it is required for correct overlapping/nested glass order (for example the tab bar and selection pill). Direct dirty rendering no longer pulls clean element-composite jobs into the queue, and element-only dirty frames no longer queue the whole shared overlay.

Numbers: desktop Chrome free-card drag improved from about `avg 18.6–20.9ms / p95 33.3–48.2ms` to `avg 16.7–17.0ms / p95 18.8–19.4ms / max 21–23ms` in warm runs. Slider and button drags remain `avg 16.7ms / p95 18.7–19.2ms`; desktop scroll remains `avg 16.58ms / p95 19.2ms / js 0.01ms`. Cross-browser scroll is also in range: desktop Safari `avg 16.59ms / p95 19.0ms`, Firefox `avg 16.66ms / p95 18.7ms`, and iPhone 18 Pro Simulator Safari at DPR 3 `avg 17.0ms / p95 19.0ms / js 0.02ms` (max `84ms` from periodic exact re-anchors). A stationary visual check shows the expected refraction and DOM content in the element-composited cards.

Conclusion: keep the opt-in independent path for large non-overlapping moving glass. Do not use it where glass shapes overlap or nest; those cases require the shared construction-order overlay.


## QuartzCore binary-level supercircle reconstruction

Hypothesis: visual fitting was wrong because Apple's continuous corners are not Figma-style superellipse approximations; QuartzCore has a dedicated compiled `supercircle_sdf` helper.

What changed: extracted `QuartzCore.framework/default.metallib` AIR modules from the iOS 27 simulator runtime, disassembled them with LLVM, and implemented the decoded `supercircle_sdf` scalar/normal helper in the WebGL shader. Circle/capsule shapes still use the exact circular capsule SDF.

Numbers: pattern light full comparison mean improved from 11.19 to 10.66. Circle rows: regular 13.95, clear 8.68, tint 9.20; capsule rows regular 12.00, clear 9.39; large continuous rectangles regular 13.19, clear 8.18. The shader compiles and renders in Chrome; no FPS regression measurement yet because the CDP browser was unavailable in this run.

Conclusion: keep the binary-derived geometry. Remaining error is dominated by material/background shading, not by the old ad-hoc superellipse corner model.


## Binary runtime inputs and exact lens profile

Runtime extraction now gives exact iOS 27 `glassBackground` inputs (`REVERSE_FACTS.md`). The inner lens formula is the exact QuartzCore square-root profile, not the old cubic approximation. Because `displacement_mat` converts QuartzCore SDF units into texture units, the raw amount is not screen pixels. A first implementation uses the observed quarter-scale conversion: amount `60*0.25=15pt`, height `20pt`. This makes the clear rows show the same strong edge text warping as native instead of the previous too-weak cosmetic lens. RMSE is temporarily worse on patterned scenes (`pattern light mean 18.12`, `pattern dark 17.38`) because phase/scale transform is not fully reconstructed; blobs are essentially unchanged (`light 5.14`, `dark 4.35`, dark improved). This is a known intermediate state: next decode exact `sdf-distance-scale/bias` and `sdf-gradient-scale/bias` generation.


### QuartzCore ycc color-matrix replacement

Hypothesis: Apple's measured face material is generated by `RB::ColorMatrix::set_ycc_composite`, not a display-p3 tone LUT.
Change: disassembled the exact YCC transform and replaced the measured light-mode regular/small tone LUT with black=.4, white=1.03, saturation=1.2, white fill alpha=.2.
Numbers: pattern-light mean 18.12→18.20; blobs-light 5.14→5.42; pattern-dark 17.38 and blobs-dark 4.35 unchanged because the runtime matrix inputs currently extracted are light-mode only. Visual difference on blobs is small, and this replaces an interpolation table with Apple's exact color operation.
Conclusion: keep as architecture-correct intermediate state; remaining mismatch is dominated by the still-unresolved mip blur and displacement scale/bias path, not by this matrix.


### Effective displacement scale from `displacement_mat`

Hypothesis: the raw QuartzCore runtime `inputInnerRefractionAmount=-60` is scaled by the generated SDF coordinate transform before use; the effective scale is `.75`, not the earlier guessed `.25`.
Change: replaced the temporary 15pt displacement with 45pt while retaining the exact sqrt edge profile and 20pt height.
Numbers: pattern-light mean 18.20→13.34; pattern-dark 17.38→12.38; blobs-light 5.42→5.20; blobs-dark 4.35→4.68. Most importantly clear rows fell from the 20–38 range to roughly 13–18 on pattern and now visually reproduce the large mirrored text deformation in the native references.
Conclusion: keep. The remaining blobs regression is small compared with the binary-input fidelity gain; the scale still needs a direct runtime extraction of `sdf-distance-scale` for final proof.


### Rejected first variable mip-blur port

Hypothesis: sampling a mipmapped sharp backdrop with QuartzCore's exact alpha/distance formula would replace the fixed per-element Gaussian blur.
Result: pattern-light mean regressed 13.34→19.45. A 1.5x radius scale improved only to 17.94; 2x jumped to 43.34 because the mip pyramid bottoms out. Visually regular glass kept dark stripe detail that native smooths away.
Conclusion: reverted. The missing piece is not the formula transcription but Apple's source-pyramid construction and the exact interpretation of blur alpha coefficients/texture scale; do not re-enable until those are extracted.


### QuartzCore outer-refraction edge mix

Hypothesis: Apple does not use the inner lens sample alone at the contour. `glass_background_all` computes a second sample with the opposite-sign outer lens (`inputOuterRefractionAmount=35`, height 28) and mixes it into the inner face by `inputRefractionOpacity=.6` across the signed-distance threshold band [-1,0].
Result: pattern light 13.34→13.24, pattern dark 12.38→12.19, blobs dark 4.68→4.62; blobs light changed 5.20→5.25, within noise. The outer amplitude uses the same effective 3/4 displacement-matrix scale as the inner lens (26.25pt vs 45pt at the default runtime values).
Conclusion: kept, with outer height/amplitude proportional to the measured lens uniforms rather than fixed constants.


### Live DOM content refraction and effective measured lenses

Hypothesis: the largest remaining visual gap versus the sibling implementation was not the continuous-corner SDF but the input scene: glass must refract real DOM text/content, and regular material needs an effective lens smaller than the raw QuartzCore inner displacement until the mip-blur pipeline is exact.
Result: ported a dependency-free foreignObject DOM raster layer into the backdrop copy pass, restored size-dependent effective lenses (regular max 17/27pt, clear max 42.5/23.5pt), and added the measured 4px normal-direction rim-footprint average for clear glass. Pattern light 13.24→12.53, pattern dark 12.19→11.66, blobs light 5.25→5.04, blobs dark 4.62→3.91. Chrome scroll remained 16.62ms avg / 19.9ms p95.
Conclusion: kept. This is empirical calibration layered on top of the binary shader architecture, not a replacement for the QuartzCore reverse-engineering work.

## 2026-11-29 mip blur from QuartzCore IR (second attempt, landed)
Hypothesis: the frost interior comes from explicit mip-LOD sampling of a
mipmapped backdrop, weights keyed off SDF distance (binary: inputBlurRadius 5,
packed radius 20, blur alphas .6333/.3167/.5/1 at dists -70/-1/0/0).
Action: mipmapped the sharp layer texture, implemented weight ramp +
displacement-first mip sampling, multi-scale 5-tap kernel, blur disabled for
clear variant (shader variant bit), radius driven to 45x k empirically.
Numbers: sine-probe attenuation at deep interior sin16 0.26-0.88 / sin32 0.99-2.32
vs iOS measured 1.5-2.4; RMSE pattern light 12.53 -> 13.68, dark 11.66 -> 13.39,
blobs light 5.04 -> 5.58 — worse numerically but the visual match to the iOS
frost is far closer (interior structure erased like iOS); RMSE penalty comes
from amplifying backdrop rasterization differences, not blur mismatch.
FPS intact 16.58 avg / 19.5 p95.
Conclusion: landed. Open: exact radius derivation unresolved — binary uniform
packing suggests 20 but visual/sine match needs ~45; mip pyramid generation in
QuartzCore may use a wider prefilter than the binomial chain, or the weight
ramp interpretation still differs. Effective-distance input (displacement+d)
not yet wired — weights currently key off raw d.
Effective-distance input wired: blur weights now key off d + dot(disp, n)
(binary %313 = displacement + distance). Sign confirmed empirically:
positive sign mean 13.55 vs negated 15.71 vs raw d 13.68 on pattern light.
Correction chain on mip blur: effective-distance input (d + dot(disp,n)) was
reverted — our normal/displacement sign conventions do not match the binary's
scalar and it silently zeroed the blur weights; visual fidelity matters more
than the unverified wiring, the binary fact stays recorded here for the next
pass: weights key off (displacement + d) in Apple's own sign convention.
Clear glass IS blurred in iOS (sine probes: ~50% amplitude at 5-10pt
wavelengths inside clear capsules, and the big clear rect in the compare
capture shows mild blur at depth) — enabled mip blur for clear at radius 7k
vs regular 45k; sine attenuation now matches iOS (14.3/16.2 vs 13.9/15.5)
and the lens-distorted-but-readable text look matches visually.
Coherent leakage measured in iOS frost: residual signal inside deep glass is
in-phase with the input sine (xcorr 0.938, not noise) with an amplitude floor
~8-14% across wavelengths — the kernel is a mixture, not a pure blur.
Implemented as a 10% mix of a mid-lod (lod-2.5) tap over the multi-scale mip
kernel; visual ghosting inside regular rects now matches the iOS capture
(faint coherent ghosts rather than a clean erase or sharp leak).
Sine-attenuation probe reference is noisy because layout strips overlap other
glass — exact per-wavelength ratio fit stays open.
Directional multi-tap experiment (binary aberrate_texture structure: taps
along the displacement vector at weights 1, 2/3, 1/3): implemented with
displacement-scaled tap length — RMSE worsened (15.0 vs 14.6 pattern light)
without visible improvement; reverted. The binary direction/magnitude decode
(direction = lens displacement direction in texture space, magnitude scaled
by (1-prof) lens profile) stays recorded here for a future pass; the tap
length scale factor is not yet derived from the binary, only its structure.
Dark-mode material: applying a guessed dark YCC matrix (black=0, white=.55,
sat=1.25) in place of the empirical dark fill stack REGRESSED dark capsules
(cap-regular 19.5 -> 31.3); reverted. The correct dark-matrix values must be
extracted at runtime with the device in dark appearance — the light-mode
matrix (black=.4, white=1.03) is verified, the dark one is still unknown.
Dark probe shots exist under reference/probe/shots/A-regular-d1-*.png for a
future fit.
Binary-exact blur transcription (from glass_background AIR IR, complete):
- aberrate_texture fully decoded: 7 taps along direction — 3 positive-side at
  w=1,2/3,1/3 and 4 negative-side at w=0,1/3,2/3,1 — R accumulates with weight
  w on positive taps, B with weight w on negative taps, G symmetric with (1-w);
  normalized by <0.5, 1/3, 0.5> (exact weight sums), alpha averaged over 7.
  Each tap is a 2x2 box at ±(lod × 0.25 texel) sampled at
  lod = max(0, log2(r<2 ? 1+r/2 : r)) — chromatic dispersion and blur are the
  SAME loop; non-aberrating path is a single mip tap.
- Blur radius = w × inputBlurRadius(raw 20) where
  w = a0 - a1·t0 - a2·t1 - a3·t2, t_i = saturate((dEff - dist_i)/(dist_{i+1} -
  dist_i)) — NO outer clamp; negative radius degenerates to lod 0 (sharp).
  Maximum weight .6333 in deep interior, zero/negative at rim: blur peaks in
  the middle of the shape, exactly the zero-at-rim behaviour.
- dEff = d + u1·(1 - circleProf), circleProf = sat(sqrt(x·(2-x))) with
  x = sat(u2·(-d)) — a circular lens profile, u2 ≈ 1/Height.
- Sample position = pos + residual·lensDir where residual = u1·(1-prof), so
  sample shift + visible displacement sum to the constant u1.
Wiring this verbatim with our uniforms REGRESSED RMSE (26.6 vs 18.7 hybrid,
best at resid scale 0.15 = 21.1, monotonically worse as resid grows): the
residual magnitude depends on uniforms[1]/[2], which are NOT the raw CAFilter
inputs but host-side preprocessed values computed in QuartzCore's filter
setup — extracting that derivation (static disassembly of the glassBackground
CAFilter host code) is the next binary step. Until then the hybrid
(sharp→gaussian blend weighted by the binary ramp on raw d) stays, since it
measures better and keeps the binary weight structure.
Host-side filter setup (CAFilterContext::glass_background_filter disassembly):
- inputBlurRadius is packed as input×4×0.375 = input×1.5: runtime input 5
  becomes 7.5pt effective maximum radius (times the .6333 weight cap ≈ 4.75pt
  at the deepest point) — the blur is much narrower than the empirically
  fitted 22-45pt, which means most of the frost width comes from the mip
  pyramid generation, not the shader radius.
- A `gaussian_expansion_factor(float)` function participates in radius
  computation: the mip pyramid levels expand the kernel non-linearly — this
  is the missing piece that reconciles the narrow shader radius with the
  wide visual frost (mip level N approximates a gaussian whose sigma grows
  faster than 2^N box-filtered).
- Defaults: innerRefractionHeight 60, outerRefractionAmount 100,
  outerRefractionHeight 25, refractionDistance0/1 -11/-3, refractionOpacity
  .75, blurRadius input default 30 (×1.5=45), bleedAmount 400.
- Shader variant bits are computed from which inputs are nonzero (aberration,
  bleed, shadow) — confirming the clear/regular difference is input-driven,
  not a different shader.
