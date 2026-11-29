#!/usr/bin/env python3
"""Validate trilinear LUT interpolation on non-grid solid colors."""
import json, re
from pathlib import Path
import numpy as np
from PIL import Image
ROOT = Path(__file__).resolve().parent
layout = json.load(open(ROOT / 'layout.json'))['A']
colors = json.load(open(ROOT / 'validation.json'))
src = open(ROOT.parent.parent / 'src/core/colorlut.js').read()
n = int(re.search(r'COLOR_LUT_N = (\d+)', src).group(1))
arrays = re.findall(r'\[((?:\s*\d+,?)+\s*)\]', src)
# first three are light planes, next three dark planes
planes = [np.array([int(x) for x in re.findall(r'\d+', a)], dtype=np.float32).reshape(-1, 3) for a in arrays[:6]]

def lut_at(plane, rgb):
    pos = np.clip(np.array(rgb, dtype=np.float32) / 255 * (n - 1), 0, n - 1)
    lo = np.floor(pos).astype(int); hi = np.minimum(lo + 1, n - 1); f = pos - lo
    def node(ix, iy, iz): return plane.reshape(n, n, n, 3)[iz, iy, ix]
    out = np.zeros(3)
    for dx in (0, 1):
      for dy in (0, 1):
       for dz in (0, 1):
        w = (f[0] if dx else 1 - f[0]) * (f[1] if dy else 1 - f[1]) * (f[2] if dz else 1 - f[2])
        out += w * node(lo[0] + dx * (hi[0] != lo[0]), lo[1] + dy * (hi[1] != lo[1]), lo[2] + dz * (hi[2] != lo[2]))
    return out

def center(im, cell):
    x = int((cell['x'] + cell['w'] / 2) * 3); y = int((cell['y'] + cell['h'] / 2) * 3)
    return np.median(im[y - 13:y + 14, x - 13:x + 14].reshape(-1, 3), axis=0)

for dark in (0, 1):
    errs = []
    for name, rgb in colors.items():
        f = ROOT / f'shots/validation/A-regular-d{dark}-{name}.png'
        if not f.exists(): continue
        im = np.array(Image.open(f).convert('RGB'))
        for plane, li in enumerate((1, 3, 7)):
            got = center(im, layout[li]); pred = lut_at(planes[dark * 3 + plane], rgb)
            errs.append((float(np.sqrt(np.mean((got - pred) ** 2))), name, plane, got.round(1).tolist(), pred.round(1).tolist()))
    if errs:
        print(('dark' if dark else 'light'), 'mean', round(np.mean([e[0] for e in errs]), 2), 'max', round(max(e[0] for e in errs), 2))
        for e in sorted(errs, reverse=True)[:5]: print(' ', e)
