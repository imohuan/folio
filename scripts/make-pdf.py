"""Generate the small demo PDF without extra dependencies.

Run from the project root: python scripts/make-pdf.py
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "demo" / "docs" / "folio-overview.pdf"

LINES = [
    ("Folio", 30, 46),
    ("A local-first folder reader", 13, 74),
    ("", 11, 100),
    ("Select a folder, then read it like a book.", 12, 120),
    ("", 11, 136),
    ("Built-in viewers", 14, 164),
    ("Markdown / code / images / SVG", 11, 186),
    ("video / audio / PDF", 11, 202),
    ("", 11, 218),
    ("Extension model", 14, 246),
    ("Folio.viewers.register({ ... })", 10, 268),
    ("A new viewer is one script file.", 11, 286),
    ("", 11, 302),
    ("Privacy", 14, 330),
    ("Every byte stays in your browser. No server.", 11, 352),
]


def escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


content_lines = ["BT", "/F1 10 Tf", "1 0 0 1 56 760 Tm", "0.12 0.11 0.09 rg"]
first = True
for text, size, y in LINES:
    content_lines.append("/F1 %d Tf" % size)
    content_lines.append("1 0 0 1 56 %d Tm" % (760 - y + 56))
    content_lines.append("(%s) Tj" % escape(text))
content_lines.append("ET")
content = "\n".join(content_lines).encode("latin-1")

objects = []
objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
objects.append(b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>")
objects.append(
    b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
    b"/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>"
)
objects.append(b"<< /Length " + str(len(content)).encode() + b" >>\nstream\n" + content + b"\nendstream")
objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

pdf = bytearray(b"%PDF-1.4\n")
offsets = [0]
for index, obj in enumerate(objects, start=1):
    offsets.append(len(pdf))
    pdf += str(index).encode() + b" 0 obj\n" + obj + b"\nendobj\n"

xref_at = len(pdf)
pdf += b"xref\n0 " + str(len(objects) + 1).encode() + b"\n"
pdf += b"0000000000 65535 f \n"
for offset in offsets[1:]:
    pdf += ("%010d 00000 n \n" % offset).encode()
pdf += b"trailer\n<< /Size " + str(len(objects) + 1).encode() + b" /Root 1 0 R >>\nstartxref\n"
pdf += str(xref_at).encode() + b"\n%%EOF\n"

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_bytes(pdf)
print("wrote", OUT, len(pdf), "bytes")
