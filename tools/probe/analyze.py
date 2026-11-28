#!/usr/bin/env python3
"""Decode iOS probe shots into per-element lens maps.
For each glass pixel: where it samples the backdrop from (x/y ramps inverted through the
per-pixel tone curve measured on flat grey levels), per channel. Prints radial profiles.
usage: ~/venvs/lg/bin/python tools/probe/analyze.py <layout A|B> <regular|clear> <dark 0|1> [json-out]"""
import json, os, subprocess, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
P = f'{ROOT}/reference/probe'
W, H, S = 1206, 2622, 3
LEVELS = [0, 64, 128, 192, 255]

def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(H, W, 3).astype(np.float32)

def sdf(shape, gw, gh, r, X, Y):
    if shape == 'circle': r = gw / 2
    elif shape == 'capsule': r = gh / 2
    qx, qy = np.abs(X) - (gw / 2 - r), np.abs(Y) - (gh / 2 - r)
    out = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    return out

def invert(o, curve):
    # curve: (..., 5) outputs at LEVELS; o: (...). Piecewise-linear inverse, NaN if non-monotonic.
    res = np.full(o.shape, np.nan, np.float32)
    for i in range(4):
        a, b = curve[..., i], curve[..., i + 1]
        ok = (b - a) > 1.5
        t = (o - a) / np.where(ok, b - a, 1)
        sel = ok & (t >= -0.02) & (t <= 1.02) & np.isnan(res)
        res[sel] = (LEVELS[i] + np.clip(t, 0, 1) * (LEVELS[i + 1] - LEVELS[i]))[sel]
    return res

def main():
    L, V, D = sys.argv[1], sys.argv[2], sys.argv[3]
    cells = json.load(open(f'{P}/layout.json'))[L]
    sh = lambda b: load(f'{P}/shots/{L}-{V}-d{D}-{b}.png')
    flats = np.stack([sh(f'k{l}') for l in LEVELS], -1)  # H W 3 5
    rx, ry = sh('x'), sh('y')
    cols = {c: sh(c) for c in ('cr', 'cg', 'cb')}
    Ypix, Xpix = np.mgrid[0:H, 0:W].astype(np.float32) + 0.5
    report = []
    for c in cells:
        x0, y0 = c['x'] * S, c['y'] * S
        cx, cy = (c['x'] + c['w'] / 2) * S, (c['y'] + c['h'] / 2) * S
        sl = (slice(y0, y0 + c['h'] * S), slice(x0, x0 + c['w'] * S))
        X, Y = (Xpix[sl] - cx) / S, (Ypix[sl] - cy) / S  # pt from centre
        d = sdf(c['shape'], c['gw'], c['gh'], c.get('r', 0), X, Y)
        inside = d < -0.7
        curve = flats[sl]
        sx = invert(rx[sl], curve) / 255 * (c['w'] * S - 1) + 0.5 + x0  # source pixel x per channel
        sy = invert(ry[sl], curve) / 255 * (c['h'] * S - 1) + 0.5 + y0
        dx = (sx - Xpix[sl][..., None]) / S
        dy = (sy - Ypix[sl][..., None]) / S
        # outward normal via SDF gradient
        gy, gx = np.gradient(d)
        n = np.hypot(gx, gy) + 1e-6
        nx, ny = gx / n, gy / n
        radial = dx * nx[..., None] + dy * ny[..., None]  # + = samples further out
        e = -d
        half = min(c['gw'], c['gh']) / 2
        bins = np.linspace(0, half, 25)
        prof = []
        for i in range(len(bins) - 1):
            m = inside & (e >= bins[i]) & (e < bins[i + 1])
            if m.sum() < 20: continue
            rr = radial[m]
            prof.append([round(float((bins[i] + bins[i + 1]) / 2), 2)] + [round(float(np.nanmedian(rr[:, k])), 2) for k in range(3)] + [round(float(np.mean(~np.isnan(rr[:, 1]))), 2)])
        # tone at centre region and near rim (grey input -> output, G channel) and colour response at centre
        mc = inside & (e > half * 0.6)
        mr = inside & (e > 0.7) & (e < 3)
        tone_c = [round(float(np.median(curve[..., 1, i][mc])), 1) for i in range(5)]
        tone_r = [round(float(np.median(curve[..., 1, i][mr])), 1) for i in range(5)]
        colr = {k: [round(float(np.median(v[sl][..., ch][mc])), 1) for ch in range(3)] for k, v in cols.items()}
        report.append({'cell': c, 'profile[e,r,g,b,valid]': prof, 'tone_centre': tone_c, 'tone_rim': tone_r, 'colour_centre': colr})
    out = json.dumps(report)
    if len(sys.argv) > 4: open(sys.argv[4], 'w').write(out)
    for r in report:
        c = r['cell']; print(f"\n== {c['shape']} {c['gw']}x{c['gh']}  tone c {r['tone_centre']} rim {r['tone_rim']}  col {r['colour_centre']}")
        for p in r['profile[e,r,g,b,valid]']: print('  ', p)

main()
