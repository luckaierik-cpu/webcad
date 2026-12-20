#!/usr/bin/env python3
"""Validates DXF files exported by WebCAD with ezdxf (PLAN.md 3.10).

Usage: python3 scripts/verify-dxf.py FILE.dxf [--png OUT.png]

Checks: the file loads, is R12 (AC1009), contains no LWPOLYLINE, and the ezdxf auditor reports no
errors. With --png and LibreCAD installed, also renders the file (LibreCAD 2.2 offers only
`librecad dxf2pdf`; the PDF is turned into a PNG with pdftoppm).
Exit code 0 = OK, 1 = problems found.
"""
import argparse
import os
import shutil
import subprocess
import sys
from collections import Counter

import ezdxf
from ezdxf import recover


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("file")
    ap.add_argument("--png", help="render with LibreCAD into this PNG file")
    args = ap.parse_args()

    ok = True
    try:
        doc = ezdxf.readfile(args.file)
    except ezdxf.DXFStructureError as e:
        print(f"FAIL: strict load: {e}")
        doc, _ = recover.readfile(args.file)
        ok = False

    print(f"dxfversion: {doc.dxfversion}")
    if doc.dxfversion != "AC1009":
        print("FAIL: expected AC1009 (R12)")
        ok = False

    msp = doc.modelspace()
    counts = Counter(e.dxftype() for e in msp)
    print("entities:", dict(sorted(counts.items())))
    if counts.get("LWPOLYLINE"):
        print("FAIL: LWPOLYLINE is not R12")
        ok = False
    print("layers:", [(l.dxf.name, l.dxf.color, l.is_on(), l.is_locked()) for l in doc.layers])
    for dim in msp.query("DIMENSION"):
        block = doc.blocks.get(dim.dxf.geometry)
        if block is None:
            print(f"FAIL: DIMENSION without block {dim.dxf.geometry}")
            ok = False
            continue
        inner = Counter(e.dxftype() for e in block)
        print(f"  {dim.dxf.geometry}: type={dim.dxf.dimtype} text={dim.dxf.text!r} block={dict(inner)}")

    auditor = doc.audit()
    for err in auditor.errors:
        print(f"AUDIT ERROR: {err.message}")
    for fix in auditor.fixes:
        print(f"AUDIT FIX: {fix.message}")
    if auditor.has_errors:
        ok = False
    print(f"audit: {len(auditor.errors)} errors, {len(auditor.fixes)} fixes")

    if args.png:
        exe = shutil.which("librecad")
        if not exe:
            print("SKIP: librecad not installed")
        else:
            pdf = args.png.rsplit(".", 1)[0] + ".pdf"
            env = dict(os.environ, QT_QPA_PLATFORM="offscreen")
            cmd = [exe, "dxf2pdf", "-a", "-p", "297x210", "-o", pdf, args.file]
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=120, env=env)
            print(f"librecad dxf2pdf exit {r.returncode} -> {pdf}")
            if r.returncode != 0 or not os.path.exists(pdf):
                print(r.stdout[-2000:], r.stderr[-2000:])
                ok = False
            elif shutil.which("pdftoppm"):
                base = args.png.rsplit(".", 1)[0]
                subprocess.run(["pdftoppm", "-png", "-r", "100", "-singlefile", pdf, base], check=True, timeout=120)
                print(f"rendered {base}.png")

    print("OK" if ok else "PROBLEMS FOUND")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
