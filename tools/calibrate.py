#!/usr/bin/env python3
"""Fit material parameters to iOS simulator shots by coordinate descent on per-element RMSE.
usage: tools/calibrate.py <dark 0|1> [rounds]   (needs the demo server on :8123)"""
import json, math, os, subprocess, sys, tempfile, urllib.parse

DARK = sys.argv[1]
ROUNDS = int(sys.argv[2]) if len(sys.argv) > 2 else 3
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
ELEMS = {'regular': [(24, 80, 80, 80), (24, 200, 354, 64), (24, 390, 354, 180)],
         'clear': [(124, 80, 80, 80), (24, 290, 354, 64), (24, 600, 354, 180)]}
BGS = ['pattern', 'blobs']
SPACE = {  # name: (start, lo, hi, step)
    'frost': (None, 0, 40, 2), 'refraction': (None, 0, 100, 8), 'depth': (None, 2, 60, 4),
    'fillStrength': (0.55, 0, 1.5, 0.1), 'saturation': (None, 0.6, 2.2, 0.1), 'brightness': (1, 0.7, 1.3, 0.04),
    'intensity': (None, 0, 100, 8), 'glare': (1.6, 0, 3, 0.4), 'rimWidth': (1.1, 0.3, 3, 0.3),
}
DEFAULTS = {'regular': {'frost': 16, 'refraction': 70, 'depth': 30, 'saturation': 1.5, 'intensity': 25},
            'clear': {'frost': 6, 'refraction': 70, 'depth': 30, 'saturation': 1.2, 'intensity': 40}}
tmp = tempfile.mkdtemp()

def overrides(state):
    out = {}
    for v, s in state.items():
        o = {k: s[k] for k in s if k not in ('intensity', 'inner')}
        o['light'] = {'angle': 0, 'intensity': s['intensity']}
        if not s['inner']: o['inner'] = []
        out[v] = o
    return out

def rmse(ref, web, r):
    x, y, w, h = r
    c = f'crop={w*3}:{h*3}:{x*3}:{(y+62)*3}'
    p = subprocess.run(['ffmpeg', '-hide_banner', '-i', ref, '-i', web, '-lavfi', f'[0]format=rgb24,{c}[a];[1]format=rgb24,{c}[b];[a][b]psnr', '-f', 'null', '-'], capture_output=True, text=True).stderr
    v = p.split('average:')[1].split()[0]
    return 0.0 if v == 'inf' else 255 * 10 ** (-float(v) / 20)

def evaluate(state):
    q = urllib.parse.quote(json.dumps(overrides(state)))
    err = {v: 0.0 for v in ELEMS}
    for bg in BGS:
        out = f'{tmp}/{bg}.png'
        if os.path.exists(out): os.remove(out)
        for _ in range(3):
            try:
                subprocess.run([CHROME, '--headless=new', '--use-angle=metal', f'--user-data-dir={tmp}/prof', '--no-first-run', '--no-default-browser-check',
                                '--hide-scrollbars', '--virtual-time-budget=3000', '--window-size=402,874', '--force-device-scale-factor=3', f'--screenshot={out}',
                                f'http://127.0.0.1:8123/demo/compare.html?bg={bg}&dark={DARK}&p={q}'], capture_output=True, timeout=25)
            except subprocess.TimeoutExpired:
                subprocess.run(['pkill', '-f', f'{tmp}/prof'])
            if os.path.exists(out): break
        ref = f'{ROOT}/reference/shots/glass-{bg}-d{DARK}.png'
        for v, rs in ELEMS.items():
            err[v] += sum(rmse(ref, out, r) for r in rs) / len(rs) / len(BGS)
    return err

state = {v: {k: (DEFAULTS[v].get(k) if s[0] is None else s[0]) for k, s in SPACE.items()} for v in ELEMS}
for v in state: state[v]['inner'] = True
best = evaluate(state)
print('start', {k: round(e, 2) for k, e in best.items()}, flush=True)
if ROUNDS == 0: sys.exit()
for v in state:  # inner-shadow highlight bands on/off
    state[v]['inner'] = False
    e = evaluate(state)
    if e[v] < best[v]: best[v] = e[v]
    else: state[v]['inner'] = True
for rnd in range(ROUNDS):
    scale = 1 / (rnd + 1)
    for k, (_, lo, hi, step) in SPACE.items():
        for sgn in (1, -1):
            while True:
                trial = json.loads(json.dumps(state))
                changed = False
                for v in trial:
                    nv = min(hi, max(lo, round(trial[v][k] + sgn * step * scale, 3)))
                    changed |= nv != trial[v][k]
                    trial[v][k] = nv
                if not changed: break
                e = evaluate(trial)
                # accept per variant independently (each variant only affects its own elements)
                improved = False
                for v in state:
                    if e[v] < best[v] - 0.02:
                        state[v][k] = trial[v][k]; best[v] = e[v]; improved = True
                print(rnd, k, sgn, {v: round(x, 2) for v, x in best.items()}, flush=True)
                if not improved: break
print('RESULT', json.dumps({'dark': DARK, 'state': state, 'err': best}), flush=True)
