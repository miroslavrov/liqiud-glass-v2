# liquid-glass

Zero-dependency Apple **Liquid Glass** for the web (iOS 27 / macOS 27 look): WebGL2 refraction,
chromatic dispersion, frost, Figma-accurate layer stack, superellipse corners and velocity-driven
"jelly" controls. Chrome, Safari (macOS + iOS) and Firefox via WebGL2; CSS `backdrop-filter`
fallback elsewhere.

Calibrated against two sources:

- **Device**: a SwiftUI app on the iOS 27 Simulator (`reference/ios-app`) rendering `.glassEffect`,
  native buttons, sliders, toggles, segmented controls and tab bars over deterministic backgrounds
  (`reference/shots`).
- **Figma**: the numbers of the iOS 27 UI kit's Glass effect and the layers around it
  (`reference/figma-recipe.txt`, numeric values only — no Apple assets are included).

## Install

```bash
npm i @miroslavrov/liquid-glass
```

React / Next.js (the bindings are client components, no build step needed):

```tsx
'use client'; // only needed in a Next.js server-component tree
import { GlassBackdrop, GlassButton, GlassSlider, GlassSurface } from '@miroslavrov/liquid-glass/react';

export default function Page() {
  return (
    <>
      <GlassBackdrop content="#content" style={{ background: 'url(photo.jpg) center/cover' }} />
      <main id="content">
        <GlassSurface options={{ variant: 'regular', radius: 34 }} style={{ width: 260, height: 160 }} />
        <GlassButton tint="#0088ff">Save</GlassButton>
        <GlassSlider value={0.4} onChange={console.log} />
      </main>
    </>
  );
}
```

Vanilla JS works with plain script tags — see below. The research record —
how the implementation was decoded from Apple's iOS 27 binaries byte by byte —
is in [docs/RESEARCH.md](docs/RESEARCH.md); side-by-side device comparisons are in
`reference/shots/` and reproduced live by `demo/compare.html`.

## Quick start

```html
<div id="bg" style="position:fixed;inset:0;background:url(photo.jpg) center/cover"></div>
<div id="card" style="width:260px;height:160px"></div>
<script type="module">
  import { Glass, setBackdrop, GlassSlider } from './src/index.js';
  setBackdrop('#bg');                       // what the glass refracts (img, video, canvas or CSS background)
  new Glass('#card', { variant: 'regular', radius: 34 });
  new GlassSlider(document.querySelector('#slider'), { value: 0.4, onInput: console.log });
</script>
```

Or declaratively: `<div data-glass="clear" data-glass-radius="capsule"></div>` + `autoInit()`.

Open `demo/index.html` (any static server, e.g. `python3 -m http.server`) for the playground and
`demo/compare.html` for the side-by-side iOS comparison. `demo/ios-controls.html`, `demo/ios-buttons.html`, and `demo/ios-tabbar.html` reproduce the measured native control layouts.

## How close it is

Left: iOS 27 Simulator running native `UIGlassEffect`. Right: this library in Chrome, same scene.

![iOS 27 vs web comparison](docs/img/cmp-glass.png)

![pattern/blobs in light and dark — iOS 27 left, this library right](docs/img/cmp-glass-grid.png)

iOS 27 alert (left) vs `GlassAlert` (right) — the iOS 27 redesign with left-aligned
text and separate capsule glass buttons:

![iOS 27 alert vs GlassAlert](docs/img/cmp-alert.png)

Device references for every element (buttons, controls, tab bar, both backgrounds, light + dark)
live in [`reference/shots/`](reference/shots/) and are reproduced live by `demo/compare.html` —
the diff harness scores them per element (`tools/diff.sh`). Current full-scene mean RMSE:
pattern 12.5 light / 11.7 dark, blobs 5.0 light / 3.9 dark (0–255 scale), at 16.6 ms avg frame time.

## Materials

| variant | use | Figma Glass (light, refraction, depth, dispersion, frost, splay) |
|---|---|---|
| `regular` | large surfaces, cards | 0° 25%, 70, 30, 20, 16, 20 |
| `small` | buttons, tab bars, toolbars | 0° 25%, 70, 30, 20, 6, 20 |
| `clear` | over media | 0° 40%, 70, 30, 20, 6, 20 |
| `knob` | pressed slider/toggle knob | 0° 0%, 80, 7, 0, 0, 0 |

## `new Glass(el, options)`

| option | default | meaning |
|---|---|---|
| `variant` | `'regular'` | material preset above |
| `scheme` | `'light'` | `'light'`, `'dark'` or `'auto'` |
| `radius` | `'capsule'` | px or `'capsule'` |
| `smoothing` | `0.6` | Figma corner smoothing (0 = circular, 1 = full squircle) |
| `refraction`, `depth`, `dispersion`, `frost`, `splay` | preset | Figma Glass controls (0–100, depth in px) |
| `light` | preset | `{ angle, intensity }` (degrees, 0–100) |
| `tint` | – | colour for prominent glass (`'#0088ff'`, `'blue'`, `[r,g,b]`) |
| `saturation`, `brightness`, `contrast`, `ior`, `fillStrength` | preset | fine tuning |
| `colorLut` | `true` | measured iOS RGB material response; `false` uses the legacy luma tone curve |
| `motionColorLut` | `false` | keep the exact RGB LUT active during motion; by default motion uses the cheaper close approximation and stationary frames are exact |
| `motionDpr` | `0.5` | transient render resolution while scrolling/dragging; stationary frames restore full `maxDpr` quality |
| `fills`, `inner`, `shadow`, `rim`, `stroke` | preset | Figma layer stack overrides |
| `opacity`, `backdrop`, `overflow`, `maxDpr`, `magnify` | – | rendering and control-lens magnification |
| `composite` | shared overlay | `'element'` renders an independent large moving surface into its own canvas; use only for non-overlapping glass |

Methods: `set(options)`, `setDeform({ sx, sy, x, y, scale })`, `setTouch(x, y, amount)`, `invalidate()`, `destroy()`, `path()`.
Globals: `setBackdrop(target)`, `refreshBackdrop()`, `invalidateAll()`, `resolveMaterial()`, `ENGINE`.

## Components

`GlassButton`, `GlassSlider`, `GlassToggle`, `GlassSegmented`, `GlassTabBar`, `GlassStepper`,
`GlassProgress`, `GlassMenu`, `GlassCCSlider`, `GlassSheet`, `GlassInput`, `GlassEffectContainer`, `GlassCCTile`, `GlassAlert`, `GlassBanner`, `GlassWindow` and the `Jelly` helper.

| component | iOS/macOS counterpart | notes |
|---|---|---|
| `GlassMenu` | pull-down/context menu | grows out of its anchor button with a spring, folds back; items, separators, destructive rows |
| `GlassBanner` | notification banner | spring drop-in from the top edge, swipe-up or timeout dismiss |
| `GlassWindow` | macOS window chrome | traffic lights, centred title, translucent glass chrome |
| `GlassCCSlider` | Control Center volume/brightness | vertical glass block, white fill clipped by the shape, glyph inversion inside the fill |
| `GlassSheet` | bottom sheet | detents (fractions of window height), flick/drag between them, drag-low dismiss |
| `GlassInput` | search/text field | magnifier glyph, clear button, focus lift |

All component physics — press growth, knob inertia strain, rubber-band pull — were measured
frame by frame from iOS 27 screen recordings (`reference/shots/*.mp4`). `GlassEffectContainer(el, { spacing, ...glassOptions })`
merges the capsule/circle geometry of up to four direct children into one smooth union material while the children keep their own DOM content and hit areas, matching SwiftUI's `GlassEffectContainer` for clustered tools. `Jelly` tracks pointer velocity: slow drags barely deform the shape, fast flicks stretch it
along the motion and the under-damped springs wobble back on release (`response`, `damping`,
`stretch`, `maxStretch`, `lag`).

Press-and-drag gestures follow iOS: a held button grows, lights up under the finger and leans
toward it with rubber-band resistance (`jelly.pull(dx, dy)`, `pullMax`, `pullStretch`); slider
and toggle knobs turn into a magnifying lens (`magnify`, default `1.22`) and stretch when dragged past the ends; segmented controls and
tab bars let you slide the selection and the bar itself follows a finger that leaves it.

## Tools

- `reference/ios-app/build.sh` — builds the SwiftUI reference app (Xcode 27).
- `tools/shot.sh <path> <out.png>` — headless Chrome screenshot of a demo page.
- `tools/diff.sh <ios.png> <web.png>` — per-element RMSE between a simulator shot and `demo/compare.html`.
- `tools/calibrate.py <dark 0|1>` — fits material parameters to the simulator shots by coordinate descent.
- `demo/index.html?bench` — scrolls the playground and reports the render cost per frame.

Live demo: https://miroslavrov.github.io/liqiud-glass-v2/
