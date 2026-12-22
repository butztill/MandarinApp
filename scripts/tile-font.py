"""Baut src/assets/look/tile.woff2: Noto Serif SC (Black) nur mit den Zeichen auf Steinen und Münzen.

    npm pack @fontsource/noto-serif-sc   # entpacken
    pip install fonttools brotli
    python scripts/tile-font.py <…>/noto-serif-sc-chinese-simplified-900-normal.woff2
"""
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
# Alle einzelnen Schriftzeichen, die als Text in Anführungszeichen im Code stehen ('家', c="好")
src = "\n".join(p.read_text("utf8") for p in (ROOT / "src").rglob("*.ts*") if "generated" not in p.parts)
chars = set(re.findall(r"""['"]([\u4e00-\u9fff])['"]""", src + (ROOT / "src/look.css").read_text("utf8"))) | set("汉")
font = TTFont(sys.argv[1])
missing = [c for c in chars if ord(c) not in font.getBestCmap()]
if missing:
    sys.exit(f"Nicht in der Schrift: {missing}")
options = subset.Options(layout_features=[])
s = subset.Subsetter(options)
s.populate(text="".join(chars))
s.subset(font)
font.flavor = "woff2"
font.save(ROOT / "src/assets/look/tile.woff2")
print(len(chars), "Zeichen")
