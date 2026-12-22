#!/usr/bin/env python3
"""Independent check (ezdxf) of the TEXT entity written by WebCAD.

Usage: python3 scripts/check-text.py FILE.dxf CONTENT X Y HEIGHT ANGLE_DEG
Exit code 0 = OK, 1 = mismatch.
"""
import sys

import ezdxf


def main():
    path, content = sys.argv[1:3]
    x, y, height, angle = map(float, sys.argv[3:7])
    errors = []
    with open(path, "rb") as f:
        if any(b > 126 for b in f.read()):
            errors.append("file is not ASCII")
    doc = ezdxf.readfile(path)
    if doc.dxfversion != "AC1009":
        errors.append(f"version {doc.dxfversion}")
    texts = doc.modelspace().query("TEXT")
    if len(texts) != 1:
        errors.append(f"{len(texts)} TEXT entities, expected 1")
    for t in texts:
        # readfile() keeps \U+XXXX codes as they are in the file; ezdxf has a separate decoder for them.
        found = ezdxf.decode_dxf_unicode(t.plain_text())
        if found != content:
            errors.append(f"content {found!r}, expected {content!r}")
        found = (t.dxf.insert.x, t.dxf.insert.y, t.dxf.height, t.dxf.rotation)
        if any(abs(a - b) > 1e-6 for a, b in zip(found, (x, y, height, angle))):
            errors.append(f"insert/height/rotation {found}")
        style = doc.styles.get(t.dxf.style)
        if style.dxf.font.lower() != "arial.ttf":
            errors.append(f"style {t.dxf.style} uses font {style.dxf.font}")
    errors += [f"audit: {e.message}" for e in doc.audit().errors]
    for e in errors:
        print("FAIL:", e)
    if not errors:
        print("OK: R12 TEXT with diacritics, audit clean")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
