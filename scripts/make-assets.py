"""Generate demo cover art. Requires Pillow.

Run from the project root: python scripts/make-assets.py
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "demo" / "assets" / "cover.png"

W, H = 1440, 810
img = Image.new("RGB", (W, H), "#f6f4ee")
d = ImageDraw.Draw(img)

for x in range(0, W, 72):
    d.line([(x, 0), (x, H)], fill="#eeeae0", width=1)
for y in range(0, H, 72):
    d.line([(0, y), (W, y)], fill="#eeeae0", width=1)

serif = "C:/Windows/Fonts/georgia.ttf"
serif_i = "C:/Windows/Fonts/georgiai.ttf"
mono = "C:/Windows/Fonts/consola.ttf"
d.text((96, 88), "FOLIO  /  LOCAL-FIRST READER", font=ImageFont.truetype(mono, 18), fill="#979184")
d.line([(96, 128), (420, 128)], fill="#cec8ba", width=1)
d.text((92, 210), "A quieter", font=ImageFont.truetype(serif, 150), fill="#191813")
d.text((92, 360), "way to read.", font=ImageFont.truetype(serif_i, 150), fill="#191813")
d.line([(96, 588), (206, 588)], fill="#191813", width=2)
d.text((96, 616), "Markdown, code, images, video and SVG", font=ImageFont.truetype(serif, 34), fill="#47443b")
d.text((96, 662), "in one folder tree. Nothing leaves your device.", font=ImageFont.truetype(serif, 34), fill="#6f6a5e")

cx, cy, cw, ch = 900, 150, 400, 520
d.rectangle([cx + 14, cy + 16, cx + cw + 14, cy + ch + 16], fill="#eae5d9")
d.rectangle([cx, cy, cx + cw, cy + ch], fill="#fffdf8", outline="#d5cfc1", width=2)
d.text((cx + 38, cy + 42), "README.md", font=ImageFont.truetype(mono, 16), fill="#979184")
d.text((cx + 38, cy + 92), "Folder", font=ImageFont.truetype(serif, 54), fill="#191813")
d.text((cx + 38, cy + 156), "as navigation.", font=ImageFont.truetype(serif_i, 54), fill="#191813")
d.line([(cx + 38, cy + 246), (cx + 96, cy + 246)], fill="#191813", width=2)

for i, width in enumerate([330, 296, 250, 186]):
    d.rectangle([cx + 38, cy + 286 + i * 26, cx + 38 + width, cy + 292 + i * 26], fill="#e5e0d4")

tree = ["> docs/", "   getting-started.md", "   plugin-guide.md", "> code/", "   theme.js", "> assets/", "   cover.png"]
for i, line in enumerate(tree):
    d.text((cx + 38, cy + 402 + i * 17), line, font=ImageFont.truetype(mono, 12), fill="#6f6a5e")

d.line([(cx + 38, cy + 470), (cx + 362, cy + 470)], fill="#e1ddd2", width=1)
d.text((cx + 38, cy + 484), "FOLIO", font=ImageFont.truetype(mono, 16), fill="#979184")
d.text((cx + 310, cy + 484), "01 - 06", font=ImageFont.truetype(mono, 16), fill="#979184")
d.text((96, 746), "FOLDER READER  /  PLUGIN READY", font=ImageFont.truetype(mono, 16), fill="#979184")
d.text((1190, 746), "MMXXVI", font=ImageFont.truetype(mono, 16), fill="#979184")

OUT.parent.mkdir(parents=True, exist_ok=True)
img.save(OUT, optimize=True)
print("wrote", OUT)


def make_icon(size: int, maskable: bool = False) -> None:
    icon = Image.new("RGB", (size, size), "#f6f4ee")
    draw = ImageDraw.Draw(icon)
    pad = int(size * (0.24 if maskable else 0.17))
    w = size - pad * 2
    doc_h = int(w * 0.86)
    top = (size - doc_h) // 2
    fold = int(w * 0.28)
    draw.rectangle([pad, top, pad + w, top + doc_h], fill="#fffdf8", outline="#191813", width=max(2, size // 90))
    draw.polygon(
        [(pad + w - fold, top), (pad + w, top + fold), (pad + w - fold, top + fold)],
        fill="#efece4", outline="#191813"
    )
    line_x = pad + int(w * 0.18)
    line_w = int(w * 0.56)
    for index in range(3):
        y = top + int(doc_h * (0.46 + index * 0.13))
        draw.line([(line_x, y), (line_x + int(line_w * (1 - index * 0.22)), y)], fill="#191813", width=max(2, size // 120))
    suffix = "-maskable" if maskable else ""
    path = ROOT / "assets" / ("icon%s-%d.png" % (suffix, size))
    icon.save(path, optimize=True)
    print("wrote", path)


make_icon(192)
make_icon(512)
make_icon(512, maskable=True)


def make_media_thumb() -> None:
    """Poster for the demo video so the player shows something before play."""
    width, height = 1280, 720
    poster = Image.new("RGB", (width, height), "#181714")
    draw = ImageDraw.Draw(poster)
    for x in range(0, width, 80):
        draw.line([(x, 0), (x, height)], fill="#232019", width=1)
    for y in range(0, height, 80):
        draw.line([(0, y), (width, y)], fill="#232019", width=1)
    draw.text((90, 250), "Folio", font=ImageFont.truetype("C:/Windows/Fonts/georgia.ttf", 118), fill="#f6f4ee")
    draw.text((94, 400), "folder, as navigation.", font=ImageFont.truetype("C:/Windows/Fonts/georgiai.ttf", 40), fill="#b9b2a2")
    path = ROOT / "demo" / "assets" / "clip-poster.png"
    poster.save(path, optimize=True)
    print("wrote", path)


make_media_thumb()
