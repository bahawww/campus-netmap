#!/usr/bin/env python3
"""Diff piksel Astryx vs src/ui: persen piksel yang beda (jumlah selisih RGB > 24), plus gambar diff merah. Pakai: python3 diff.py [OUT]"""
import sys, glob, os
import numpy as np
from PIL import Image
out = sys.argv[1] if len(sys.argv) > 1 else '.parity-out'
worst = 0
for a in sorted(glob.glob(f'{out}/*.astryx.png')):
    b = a.replace('.astryx.', '.ui.')
    A = np.asarray(Image.open(a).convert('RGB')).astype(int); B = np.asarray(Image.open(b).convert('RGB')).astype(int)
    bad = np.abs(A - B).sum(axis=2) > 24
    pct = 100 * bad.mean(); worst = max(worst, pct)
    d = (A // 2).astype('uint8'); d[bad] = [255, 0, 0]
    Image.fromarray(d).save(a.replace('.astryx.png', '.diff.png'))
    print(f'{pct:6.2f}  {os.path.basename(a).replace(".astryx.png", "")}')
print(f'worst {worst:.2f}')
