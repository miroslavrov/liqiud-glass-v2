# Active reverse-engineering continuation state

Current branch/PR: `devin/1795969023-quartzcore-sdf`, PR #14, commit after docs update pushed. Do not add untracked probe artifacts or `.ll`/blob files.

Completed in this phase:
- Exact QuartzCore metallib extraction/disassembly pipeline works.
- Exact uniform layouts and fragment/SDF architecture documented in `REVERSE_FACTS.md`.
- Exact supercircle SDF implemented in `src/render/shaders.js`; exact circular capsule special case retained.
- Exact foreground algorithm documented in `DEODED_ALGORITHMS.md`.
- Runtime layer tree dumped: `CABackdropLayer` + `glassBackground`, child `CASDFLayer`, sibling `CASDFLayer` with vibrant matrix.

Immediate next work:
1. Read `qcll/blob_064_off447228.ll` lines 77-1176 in chunks and transcribe `glass_background_base` into implementation pseudocode in `DEODED_ALGORITHMS.md`.
2. Decode/confirm actual CAFilter default values from `/Users/devin/reversing-ios27/disasm/glass_background_filter_annot.s`.
3. Implement exact foreground edge layer first (small, fully decoded), then background blur/refraction/color matrix pipeline.
4. Measure RMSE/FPS and open separate focused PRs.

Useful files outside repo: `/Users/devin/reversing-ios27/qcll`, `/Users/devin/reversing-ios27/qcblobs`, `/Users/devin/reversing-ios27/objc/QuartzCore`, `/Users/devin/reversing-ios27/glassdump-regular.txt`.
