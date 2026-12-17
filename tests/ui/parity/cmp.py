#!/usr/bin/env python3
"""Gambar tiga panel (Astryx | ui | diff) untuk dilihat manusia. Pakai: python3 cmp.py NAMA [OUT]"""
import sys
from PIL import Image
n = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else '.parity-out'
a, b, d = (Image.open(f'{out}/{n}.{k}.png') for k in ('astryx', 'ui', 'diff'))
w, h = a.size; im = Image.new('RGB', (w * 3 + 20, h), 'white')
for i, x in enumerate((a, b, d)): im.paste(x, (i * (w + 10), 0))
im.save(f'{out}/cmp-{n}.png')
