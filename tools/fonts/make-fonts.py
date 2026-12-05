#!/usr/bin/env python3
"""Rebuilds lib/fonts/*.woff: ASCII subsets of the three open-licence (OFL) faces the NIKKE
theme uses. Only needed if you want to change the fonts; the repo already ships the output.
Needs: pip install fonttools. Source TTFs are the Google Fonts releases of
Archivo Black, Roboto (variable; pinned to its condensed width) and Anonymous Pro."""
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

SRC = sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/truetype/google-fonts/ofl"
OUT = sys.argv[2] if len(sys.argv) > 2 else "lib/fonts"
TEXT = "".join(chr(c) for c in range(0x20, 0x7F)) + "·—–…©×°•"

def save(font, name):
    opts = subset.Options()
    opts.flavor = "woff"
    opts.layout_features = ["kern"]
    opts.name_IDs = [1, 2]
    opts.notdef_outline = True
    opts.hinting = False
    opts.desubroutinize = True
    sub = subset.Subsetter(opts)
    sub.populate(text=TEXT)
    sub.subset(font)
    font.flavor = "woff"
    font.save(f"{OUT}/{name}.woff")

for w in (500, 700):
    f = TTFont(f"{SRC}/roboto/Roboto[wdth,wght].ttf")
    f = instancer.instantiateVariableFont(f, {"wdth": 75, "wght": w})
    save(f, f"roboto-condensed-{w}")
save(TTFont(f"{SRC}/archivoblack/ArchivoBlack-Regular.ttf"), "archivo-black-400")
save(TTFont(f"{SRC}/anonymouspro/AnonymousPro-Regular.ttf"), "anonymous-pro-400")
save(TTFont(f"{SRC}/anonymouspro/AnonymousPro-Bold.ttf"), "anonymous-pro-700")
