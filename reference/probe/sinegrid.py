#!/usr/bin/env python3
"""Capture small-signal sinusoidal probe responses for blur/vibrancy analysis."""
import os, subprocess, sys, time
from pathlib import Path
import numpy as np
from PIL import Image
ROOT = Path(__file__).resolve().parent
UDID = os.environ.get('SIM_UDID', '6BEB7BD8-AE3F-4F33-B063-19266C7CDB8F')
PERIODS = [4, 8, 16, 32, 64]  # css pt per cycle

def generate():
    outdir = ROOT / 'bg'; outdir.mkdir(exist_ok=True)
    w, h = 1206, 2622
    x = np.arange(w) / 3.0
    for p in PERIODS:
        vals = np.round(128 + 24 * np.sin(2 * np.pi * x / p)).astype(np.uint8)
        arr = np.tile(vals[None, :, None], (h, 1, 3))
        f = outdir / f'probe-sin{p}.png'
        if not f.exists(): Image.fromarray(arr, 'RGB').save(f, optimize=True)

def capture(darks=(0, 1), variant='regular'):
    app = ROOT.parent / 'ios-app/build/GlassRef.app'
    subprocess.run(['xcrun', 'simctl', 'boot', UDID], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(12):
        if subprocess.run(['xcrun', 'simctl', 'install', UDID, str(app)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0: break
        time.sleep(5)
    shots = ROOT / 'shots/sine'; shots.mkdir(parents=True, exist_ok=True)
    for dark in darks:
        for p in PERIODS:
            out = shots / f'A-{variant}-d{dark}-sin{p}.png'
            if out.exists() and out.stat().st_size > 1000: continue
            env = os.environ.copy(); env.update({'SIMCTL_CHILD_SCREEN':'probe','SIMCTL_CHILD_LAYOUT':'A','SIMCTL_CHILD_VAR':variant,'SIMCTL_CHILD_DARK':str(dark),'SIMCTL_CHILD_BG':f'probe-sin{p}'})
            subprocess.run(['xcrun','simctl','launch','--terminate-running-process',UDID,'dev.liquidglass.ref'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            time.sleep(float(os.environ.get('PROBE_DELAY','1.45')))
            subprocess.run(['xcrun','simctl','io',UDID,'screenshot',str(out)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)

if __name__ == '__main__':
    generate()
    if 'gen' not in sys.argv:
        subprocess.run([str(ROOT.parent / 'ios-app/build.sh')], check=True, stdout=subprocess.DEVNULL)
        capture(tuple(map(int, os.environ.get('DARKS', '0,1').split(','))), os.environ.get('VAR', 'regular'))
