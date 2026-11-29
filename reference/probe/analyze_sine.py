#!/usr/bin/env python3
"""Analyze sinusoidal probe amplitude transfer in the interiors of layout A."""
import json, os, re
from pathlib import Path
import numpy as np
from PIL import Image
ROOT = Path(__file__).resolve().parent
layout = json.load(open(ROOT / 'layout.json'))['A']
PERIODS = [4, 8, 16, 32, 64]
SIZES = [(1, 60, 15), (3, 120, 30), (7, 180, (80, 40))]

def fit_amp(im, cell, period, half):
    cx = (cell['x'] + cell['w'] / 2); cy = (cell['y'] + cell['h'] / 2)
    if isinstance(half, tuple): hx, hy = half
    else: hx = hy = half
    x0 = int((cx - hx) * 3); x1 = int((cx + hx) * 3)
    y0 = int((cy - hy) * 3); y1 = int((cy + hy) * 3)
    a = im[y0:y1, x0:x1].astype(float).mean(axis=0)  # x, rgb
    x = (np.arange(x0, x1) + 0.5) / 3.0
    out = []
    for ch in range(3):
        y = a[:, ch]
        s = np.sin(2 * np.pi * x / period); c = np.cos(2 * np.pi * x / period)
        M = np.stack([s, c, np.ones_like(x)], 1)
        coef = np.linalg.lstsq(M, y, rcond=None)[0]
        out.append((float(np.hypot(coef[0], coef[1])), float(coef[2])))
    return out

def lut_gray_slopes():
    src = open(ROOT.parent.parent / 'src/core/colorlut.js').read()
    n = int(re.search(r'COLOR_LUT_N = (\d+)', src).group(1))
    arrays = re.findall(r'\[((?:\s*\d+,?)+\s*)\]', src)
    planes = [np.array([int(x) for x in re.findall(r'\d+', a)]).reshape(n, n, n, 3) for a in arrays[:6]]
    ans = []
    for dark in range(2):
        a = planes[dark * 3]  # dims blue,green,red; gray diagonal
        # central slope around input level 128, in output levels/input level
        mid = (n - 1) // 2; step = 255.0 / (n - 1)
        ans.append([(a[mid+1,mid+1,mid+1,ch] - a[mid-1,mid-1,mid-1,ch]) / (2 * step) for ch in range(3)])
    return ans

slopes = lut_gray_slopes()
variant = os.environ.get('VAR', 'regular')
for dark in tuple(map(int, os.environ.get('DARKS', '0,1').split(','))):
    print('appearance', 'dark' if dark else 'light', 'gray slope', [round(x, 3) for x in slopes[dark]])
    for p in PERIODS:
        rf = ROOT / f'shots/sine/A-{variant}-d{dark}-sin{p}.png'
        bf = ROOT / f'bg/probe-sin{p}.png'
        if not rf.exists(): continue
        rim = np.array(Image.open(rf).convert('RGB')); bim = np.array(Image.open(bf).convert('RGB'))
        row = []
        for li, size, half in SIZES:
            got = fit_amp(rim, layout[li], p, half)
            src = fit_amp(bim, layout[li], p, half)
            # luminance-like amplitude across channels: report green unless channels differ materially
            ratio = got[1][0] / max(src[1][0], 1e-6)
            norm = ratio / max(slopes[dark][1], 1e-6)
            row.append(f'{size}pt {ratio:.3f}/norm{norm:.3f}')
        print(f' period {p:2d}: ' + '  '.join(row))
