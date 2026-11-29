#!/usr/bin/env python3
"""Capture non-grid validation colors; run after colorgrid.py."""
import json, os, subprocess, time
from pathlib import Path
from PIL import Image
ROOT = Path(__file__).resolve().parent
UDID = os.environ.get('SIM_UDID', '6BEB7BD8-AE3F-4F33-B063-19266C7CDB8F')
COLORS = ['v0','v1','v2','v3','v4','v5','v6','v7','v8','v9']
colors = json.load(open(ROOT / 'validation.json'))
for name, rgb in colors.items():
    f = ROOT / f'bg/probe-{name}.png'
    if not f.exists(): Image.new('RGB', (1206, 2622), tuple(rgb)).save(f, optimize=True)
subprocess.run([str(ROOT.parent / 'ios-app/build.sh')], check=True, stdout=subprocess.DEVNULL)
app = ROOT.parent / 'ios-app/build/GlassRef.app'
subprocess.run(['xcrun', 'simctl', 'install', UDID, str(app)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
shots = ROOT / 'shots/validation'; shots.mkdir(parents=True, exist_ok=True)
for dark in tuple(map(int, os.environ.get('DARKS', '0,1').split(','))):
    for name in COLORS:
        out = shots / f'A-regular-d{dark}-{name}.png'
        if out.exists(): continue
        env = os.environ.copy(); env.update({'SIMCTL_CHILD_SCREEN':'probe','SIMCTL_CHILD_LAYOUT':'A','SIMCTL_CHILD_VAR':'regular','SIMCTL_CHILD_DARK':str(dark),'SIMCTL_CHILD_BG':f'probe-{name}'})
        subprocess.run(['xcrun','simctl','launch','--terminate-running-process',UDID,'dev.liquidglass.ref'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        time.sleep(float(os.environ.get('PROBE_DELAY','1.45')))
        subprocess.run(['xcrun','simctl','io',UDID,'screenshot',str(out)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
print('validation captured')
