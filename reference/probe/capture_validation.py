#!/usr/bin/env python3
"""Capture non-grid validation colors; run after colorgrid.py."""
import os, subprocess, time
from pathlib import Path
ROOT = Path(__file__).resolve().parent
UDID = os.environ.get('SIM_UDID', '6BEB7BD8-AE3F-4F33-B063-19266C7CDB8F')
COLORS = ['v0','v1','v2','v3','v4','v5','v6','v7','v8','v9']
app = ROOT.parent / 'ios-app/build/GlassRef.app'
subprocess.run(['xcrun', 'simctl', 'install', UDID, str(app)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
shots = ROOT / 'shots/validation'; shots.mkdir(parents=True, exist_ok=True)
for dark in (0, 1):
    for name in COLORS:
        out = shots / f'A-regular-d{dark}-{name}.png'
        if out.exists(): continue
        env = os.environ.copy(); env.update({'SIMCTL_CHILD_SCREEN':'probe','SIMCTL_CHILD_LAYOUT':'A','SIMCTL_CHILD_VAR':'regular','SIMCTL_CHILD_DARK':str(dark),'SIMCTL_CHILD_BG':f'probe-{name}'})
        subprocess.run(['xcrun','simctl','launch','--terminate-running-process',UDID,'dev.liquidglass.ref'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        time.sleep(float(os.environ.get('PROBE_DELAY','1.45')))
        subprocess.run(['xcrun','simctl','io',UDID,'screenshot',str(out)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
print('validation captured')
