#!/usr/bin/env python3
"""Capture flat-color Regular-material responses from the iOS Simulator.

The generated backgrounds and screenshots are measurement probes owned by this
repository; no Apple asset is copied. One simulator shot contains every probe
size, so a small RGB grid can be converted into a size-dependent material LUT.
"""
import os, subprocess, sys, time
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent
UDID = os.environ.get('SIM_UDID', '6BEB7BD8-AE3F-4F33-B063-19266C7CDB8F')
LEVELS = [0, 32, 64, 128, 192, 255]

def colors():
    for ri, r in enumerate(LEVELS):
        for gi, g in enumerate(LEVELS):
            for bi, b in enumerate(LEVELS):
                yield f'g{r:03d}-{g:03d}-{b:03d}', (r, g, b)

def migrate_v5_names():
    old_levels = [0, 64, 128, 192, 255]
    for ri, r in enumerate(old_levels):
        for gi, g in enumerate(old_levels):
            for bi, b in enumerate(old_levels):
                old = f'g{ri}{gi}{bi}'
                new = f'g{r:03d}-{g:03d}-{b:03d}'
                for dark in (0, 1):
                    o = ROOT / f'shots/colorgrid/A-regular-d{dark}-{old}.png'
                    n = ROOT / f'shots/colorgrid/A-regular-d{dark}-{new}.png'
                    if o.exists() and not n.exists(): o.rename(n)
                o = ROOT / f'bg/probe-{old}.png'
                n = ROOT / f'bg/probe-{new}.png'
                if o.exists() and not n.exists(): o.rename(n)

def generate():
    out = ROOT / 'bg'
    out.mkdir(exist_ok=True)
    (ROOT / 'shots/colorgrid').mkdir(parents=True, exist_ok=True)
    migrate_v5_names()
    for name, rgb in colors():
        p = out / f'probe-{name}.png'
        if not p.exists(): Image.new('RGB', (1206, 2622), rgb).save(p, optimize=True)

def capture(darks=(0, 1)):
    app = ROOT.parent / 'ios-app/build/GlassRef.app'
    subprocess.run(['xcrun', 'simctl', 'boot', UDID], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(12):
        if subprocess.run(['xcrun', 'simctl', 'install', UDID, str(app)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
            break
        time.sleep(5)
    shots = ROOT / 'shots/colorgrid'
    shots.mkdir(parents=True, exist_ok=True)
    total = 0
    for dark in darks:
        for name, _ in colors():
            out = shots / f'A-regular-d{dark}-{name}.png'
            if out.exists() and out.stat().st_size > 1000:
                continue
            env = os.environ.copy()
            env.update({
                'SIMCTL_CHILD_SCREEN': 'probe', 'SIMCTL_CHILD_LAYOUT': 'A',
                'SIMCTL_CHILD_VAR': 'regular', 'SIMCTL_CHILD_DARK': str(dark),
                'SIMCTL_CHILD_BG': f'probe-{name}',
            })
            subprocess.run(['xcrun', 'simctl', 'launch', '--terminate-running-process', UDID, 'dev.liquidglass.ref'], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            time.sleep(float(os.environ.get('PROBE_DELAY', '1.55')))
            r = subprocess.run(['xcrun', 'simctl', 'io', UDID, 'screenshot', str(out)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if r.returncode == 0 and out.exists() and out.stat().st_size > 1000:
                total += 1
                if total % 20 == 0: print(f'captured batch {total}', flush=True)
            else:
                if out.exists(): out.unlink()
                raise SystemExit(f'screenshot failed for {out.name}; is simulator {UDID} booted?')
    print(f'captured {total} new shots')

if __name__ == '__main__':
    generate()
    subprocess.run([str(ROOT.parent / 'ios-app/build.sh')], check=True, stdout=subprocess.DEVNULL)
    if 'build' not in sys.argv: capture(tuple(map(int, os.environ.get('DARKS', '0,1').split(','))))
