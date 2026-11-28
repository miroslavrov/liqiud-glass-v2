#!/usr/bin/env python3
"""Fit lens + colour models to analyze.py output.
Lens: inward displacement r(e) = A * max(0, 1 - e/b)^p  (e = distance from edge, pt).
Colour: out = M @ in + o (3x4, sRGB 0..255) from flat greys + R/G/B probes, clipped samples dropped."""
import glob, json, os, sys
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LEVELS = [0, 64, 128, 192, 255]
res = {}
for f in sorted([g for g in glob.glob(f'{ROOT}/out/probe/*.json') if not g.endswith('fit.json')]):
    key = os.path.basename(f)[:-5]
    for r in json.load(open(f)):
        c = r['cell']; prof = np.array(r['profile[e,r,g,b,valid]'])
        e, g = prof[:, 0], -prof[:, 2]
        best = None
        for b in np.arange(4, 40, 0.5):
            for p in ([float(os.environ["P"])] if os.environ.get("P") else np.arange(1, 4.01, 0.25)):
                basis = np.maximum(0, 1 - e / b) ** p
                m = e < b + 4
                A = float(basis[m] @ g[m] / max(basis[m] @ basis[m], 1e-9))
                err = float(np.mean((A * basis[m] - g[m]) ** 2))
                if best is None or err < best[0]: best = (err, A, b, p)
        ins, outs = [], []
        tc = r['tone_centre']
        for l, o in zip(LEVELS, tc): ins.append([l] * 3); outs.append([o] * 3)
        for k, v in zip(('cr', 'cg', 'cb'), ([200, 0, 0], [0, 200, 0], [0, 0, 200])): ins.append(v); outs.append(r['colour_centre'][k])
        X = np.hstack([np.array(ins, float), np.ones((len(ins), 1))]); Y = np.array(outs, float)
        M = []
        for ch in range(3):
            ok = (Y[:, ch] > 1) & (Y[:, ch] < 254)
            sol, *_ = np.linalg.lstsq(X[ok], Y[ok, ch], rcond=None)
            M.append([round(float(v), 3) for v in sol])
        size = min(c['gw'], c['gh'])
        res.setdefault(key, []).append({'shape': c['shape'], 'w': c['gw'], 'h': c['gh'], 'min': size, 'A': round(best[1], 2), 'b': best[2], 'p': best[3], 'rms': round(best[0] ** .5, 2), 'M': M})
json.dump(res, open(f'{ROOT}/out/probe/fit.json', 'w'))
for k, v in res.items():
    print('##', k)
    for x in v: print(f"  {x['shape']:7} {x['w']:3}x{x['h']:3} A={x['A']:6} b={x['b']:5} p={x['p']:4} rms={x['rms']:5}  M={x['M']}")
