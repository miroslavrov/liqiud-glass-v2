#!/usr/bin/env python3
"""Writes probe backgrounds (402x874 pt @3x): flat levels/colours and per-cell x/y ramps.
Glass over a ramp reveals where each pixel samples from; flat levels give the tone curve."""
import json, os, struct, zlib
HERE = os.path.dirname(os.path.abspath(__file__))
W, H, S = 1206, 2622, 3
FLAT = {'k0': (0, 0, 0), 'k64': (64, 64, 64), 'k128': (128, 128, 128), 'k192': (192, 192, 192), 'k255': (255, 255, 255),
        'cr': (200, 0, 0), 'cg': (0, 200, 0), 'cb': (0, 0, 200)}

def png(path, rows):
    raw = b''.join(b'\0' + r for r in rows)
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', W, H, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))

def ramp(cells, axis):
    img = [bytearray(W * 3) for _ in range(H)]
    for c in cells:
        x0, y0, x1, y1 = c['x'] * S, c['y'] * S, (c['x'] + c['w']) * S, (c['y'] + c['h']) * S
        n = (x1 - x0 if axis == 'x' else y1 - y0) - 1
        for y in range(y0, y1):
            row = img[y]
            for x in range(x0, x1):
                v = round(255 * ((x - x0) if axis == 'x' else (y - y0)) / n)
                row[x * 3:x * 3 + 3] = bytes((v, v, v))
    return [bytes(r) for r in img]

out = os.path.join(HERE, 'bg'); os.makedirs(out, exist_ok=True)
for k, c in FLAT.items():
    png(f'{out}/probe-{k}.png', [bytes(c) * W] * H)
for name, cells in json.load(open(f'{HERE}/layout.json')).items():
    for axis in 'xy':
        png(f'{out}/probe-{name}-{axis}.png', ramp(cells, axis))
# Mid-grey stripe probes for blur measurement. The ±32 levels sit in the nearly
# linear part of the material tone curve, so residual modulation is dominated by
# spatial blur rather than by the tone LUT. Periods are in device pixels and
# correspond to 8/16 pt at 3x.
for axis in 'xy':
    for period in (24, 48):
        rows = []
        for y in range(H):
            row = bytearray()
            for x in range(W):
                pos = x if axis == 'x' else y
                v = 96 if ((pos // (period // 2)) & 1) else 160
                row += bytes((v, v, v))
            rows.append(bytes(row))
        png(f'{out}/probe-s{axis}{period}.png', rows)
# Narrow signed line probes. period 24pt, line width 2pt: bright lines reveal
# positive-detail vibrancy, dark lines reveal whether dark detail is preserved.
# Low-contrast stripe probes isolate spatial blur from nonlinear tone mapping.
for axis in 'xy':
    for period in (24, 48):
        rows = []
        for y in range(H):
            row = bytearray()
            for x in range(W):
                pos = x if axis == 'x' else y
                v = 120 if ((pos // (period // 2)) & 1) else 136
                row += bytes((v, v, v))
            rows.append(bytes(row))
        png(f'{out}/probe-a{axis}{period}.png', rows)
for axis in 'xy':
    for sign, v in (('plus', 255), ('minus', 0)):
        rows = []
        for y in range(H):
            row = bytearray()
            for x in range(W):
                pos = x if axis == 'x' else y
                hit = pos % (24 * S) < 2 * S
                q = v if hit else 128
                row += bytes((q, q, q))
            rows.append(bytes(row))
        png(f'{out}/probe-{axis}{sign}.png', rows)

# Half-screen colour-edge probes. A straight vertical edge through the centre of
# the large probes separates blur-before-tone from tone-before-blur behaviour:
# at a symmetric edge the former is LUT(mix(inputs)), the latter mix(LUT(inputs)).
EDGE_COLORS = {
    'edge-kw': ((0, 0, 0), (255, 255, 255)),
    'edge-rg': ((200, 0, 0), (0, 200, 0)),
    'edge-by': ((0, 0, 200), (255, 220, 0)),
    'edge-cm': ((0, 200, 200), (200, 0, 200)),
}
for name, (left, right) in EDGE_COLORS.items():
    rows = []
    for y in range(H):
        row = bytearray()
        for x in range(W):
            row += bytes((left if x < W // 2 else right))
        rows.append(bytes(row))
    png(f'{out}/probe-{name}.png', rows)


# Black/white coverage probes for adaptive Regular tone. The number is the black
# fraction of the width; plateaus show whether tone depends on mean or extremal context.
for frac in (25, 50, 75):
    rows = []
    cut = W * frac // 100
    for y in range(H):
        row = bytearray()
        for x in range(W):
            row += bytes(((0, 0, 0) if x < cut else (255, 255, 255)))
        rows.append(bytes(row))
    png(f'{out}/probe-split{frac}.png', rows)

print('ok')
