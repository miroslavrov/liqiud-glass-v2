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
