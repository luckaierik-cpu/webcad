#!/usr/bin/env python3
"""Independent check of the "ukážkový dielec" DXF exported by e2e/sample-part.spec.ts.

Usage: python3 scripts/check-sample-part.py FILE.dxf

Expected values are written here on purpose (not shared with the TypeScript test), so a bug that
affects both the app and the test's own expectations still shows up. Part: plate 200 x 100 mm,
corners R10, four holes D12 20 mm from the edges, center hole D40, slot 60 x 10 with semicircular
ends centered 15 mm below the top edge (10 mm clear of the D40 hole), six dimensions. Tolerance 0.001 mm.
Exit code 0 = OK, 1 = mismatch, 2 = ezdxf missing.
"""
import math
import sys
from collections import Counter

try:
    import ezdxf
except ImportError:
    print("FAIL: Python package ezdxf is missing (pip install ezdxf)")
    sys.exit(2)

TOL = 1e-3
BULGE_90 = math.tan(math.radians(90) / 4)
errors = []


def check(cond, msg):
    if not cond:
        errors.append(msg)


def close(a, b):
    return abs(a - b) <= TOL


def close_pt(p, q):
    return close(p[0], q[0]) and close(p[1], q[1])


def match_all(found, expected, same):
    """True when every expected item pairs with a distinct found item (order-free, within tolerance)."""
    if len(found) != len(expected):
        return False
    free = list(found)
    for e in expected:
        hit = next((f for f in free if same(f, e)), None)
        if hit is None:
            return False
        free.remove(hit)
    return True


def fmt(p):
    return f"({p[0]:.4f}, {p[1]:.4f})"


def norm_deg(a):
    a = math.fmod(a, 360.0)
    return a + 360.0 if a < 0 else a


def close_deg(a, b):
    d = abs(norm_deg(a) - norm_deg(b))
    return min(d, 360.0 - d) <= 1e-4


def main():
    path = sys.argv[1]
    doc = ezdxf.readfile(path)
    check(doc.dxfversion == "AC1009", f"version {doc.dxfversion}, expected AC1009 (R12)")
    msp = doc.modelspace()

    # ---- layers ----
    layer_names = {l.dxf.name for l in doc.layers}
    for name in ("OBRYS", "OTVORY", "KOTY"):
        check(name in layer_names, f"missing layer {name}")

    # ---- entity counts per layer and type ----
    counts = Counter((e.dxf.layer, e.dxftype()) for e in msp)
    expected_counts = {
        ("OBRYS", "POLYLINE"): 1,
        ("OBRYS", "LINE"): 2,
        ("OBRYS", "ARC"): 2,
        ("OTVORY", "CIRCLE"): 5,
        ("KOTY", "DIMENSION"): 6,
    }
    check(dict(counts) == expected_counts, f"entities per layer/type {dict(counts)}, expected {expected_counts}")
    check(not msp.query("LWPOLYLINE"), "LWPOLYLINE found (not R12)")

    # ---- outline: closed polyline, 8 vertices, four 90° CCW arcs of R10 ----
    plines = msp.query("POLYLINE")
    if len(plines) == 1:
        pl = plines[0]
        check(pl.is_closed, "outline polyline is not closed")
        verts = [(v.dxf.location.x, v.dxf.location.y, v.dxf.bulge) for v in pl.vertices]
        expected = [
            (10, 0, 0), (190, 0, BULGE_90), (200, 10, 0), (200, 90, BULGE_90),
            (190, 100, 0), (10, 100, BULGE_90), (0, 90, 0), (0, 10, BULGE_90),
        ]
        ok = False
        if len(verts) == len(expected):
            for shift in range(len(verts)):
                rot = verts[shift:] + verts[:shift]
                if all(close_pt(a, b) and close(a[2], b[2]) for a, b in zip(rot, expected)):
                    ok = True
                    break
        check(ok, f"outline vertices {[(round(x, 4), round(y, 4), round(b, 4)) for x, y, b in verts]}")
        # Derived dimensions of the outline.
        xs = [v[0] for v in verts]
        ys = [v[1] for v in verts]
        check(close(max(xs) - min(xs), 200) and close(max(ys) - min(ys), 100), "outline is not 200 x 100")

    # ---- slot: two parallel lines 60 long, 10 apart, closed by semicircles R5 ----
    lines = [((e.dxf.start.x, e.dxf.start.y), (e.dxf.end.x, e.dxf.end.y)) for e in msp.query("LINE")]
    exp_lines = [((70, 80), (130, 80)), ((70, 90), (130, 90))]
    same_line = lambda a, b: (close_pt(a[0], b[0]) and close_pt(a[1], b[1])) or (close_pt(a[0], b[1]) and close_pt(a[1], b[0]))
    check(match_all(lines, exp_lines, same_line), f"slot lines {lines}")
    for l in lines:
        check(close(math.dist(l[0], l[1]), 60), f"slot line length {math.dist(l[0], l[1]):.4f} != 60")
    arcs = [((a.dxf.center.x, a.dxf.center.y), a.dxf.radius, a.dxf.start_angle, a.dxf.end_angle) for a in msp.query("ARC")]
    exp_arcs = [((70, 85), 5, 90, 270), ((130, 85), 5, 270, 90)]
    same_arc = lambda a, b: close_pt(a[0], b[0]) and close(a[1], b[1]) and close_deg(a[2], b[2]) and close_deg(a[3], b[3])
    check(match_all(arcs, exp_arcs, same_arc), f"slot arcs {arcs}")
    # The slot axis lies 15 mm below the top edge and is centered horizontally.
    if len(arcs) == 2:
        check(all(close(100 - a[0][1], 15) for a in arcs), "slot axis is not 15 mm below the top edge")
        check(close((arcs[0][0][0] + arcs[1][0][0]) / 2, 100), "slot is not centered")
    # The slot must stay clear of the center hole D40 (center 100,50, top at y = 70).
    if lines:
        gap = min(p[1] for l in lines for p in l) - 70
        check(gap > 5, f"slot is only {gap:.4f} mm from the D40 hole")

    # ---- holes ----
    circles = [(c.dxf.center.x, c.dxf.center.y, c.dxf.radius) for c in msp.query("CIRCLE")]
    exp_circles = [(20, 20, 6), (180, 20, 6), (20, 80, 6), (180, 80, 6), (100, 50, 20)]
    check(match_all(circles, exp_circles, lambda a, b: close_pt(a, b) and close(a[2], b[2])), f"holes {circles}")

    # ---- dimensions: type, measured value, text, defining points, anonymous block ----
    dims = list(msp.query("DIMENSION"))
    for d in dims:
        block = doc.blocks.get(d.dxf.geometry)
        check(block is not None and d.dxf.geometry.startswith("*D"), f"dimension block {d.dxf.geometry!r}")
        if block is not None:
            check(len(block) > 0, f"empty dimension block {d.dxf.geometry}")
    exp_dims = [
        # (dimtype, text, value, points to check)
        (0, "200", 200, {"defpoint2": (0, 10), "defpoint3": (200, 10), "angle": 0}),
        (0, "100", 100, {"defpoint2": (10, 0), "defpoint3": (10, 100), "angle": 90}),
        (0, "160", 160, {"defpoint2": (20, 20), "defpoint3": (180, 20), "angle": 0}),
        (0, "60", 60, {"defpoint2": (20, 20), "defpoint3": (20, 80), "angle": 90}),
        (3, "%%c40", 40, {"center": (100, 50), "radius": 20}),
        (4, "R10", 10, {"defpoint": (190, 90), "defpoint4": (190 + 10 * math.sqrt(0.5), 90 + 10 * math.sqrt(0.5))}),
    ]
    used = set()
    for dimtype, text, value, pts in exp_dims:
        match = None
        for i, d in enumerate(dims):
            if i in used or (d.dxf.dimtype & 7) != dimtype or d.dxf.get("text", "") != text:
                continue
            match = i
            break
        if match is None:
            errors.append(f"dimension {text} (type {dimtype}) not found")
            continue
        used.add(match)
        d = dims[match]
        check(d.dxf.layer == "KOTY", f"dimension {text} on layer {d.dxf.layer}")
        if dimtype == 3:
            a = (d.dxf.defpoint.x, d.dxf.defpoint.y)
            b = (d.dxf.defpoint4.x, d.dxf.defpoint4.y)
            mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            check(close(math.dist(a, b), value), f"diameter {math.dist(a, b):.4f} != {value}")
            check(close_pt(mid, pts["center"]), f"diameter midpoint {fmt(mid)} != {fmt(pts['center'])}")
            check(close(math.dist(a, pts["center"]), pts["radius"]), "diameter points are not on the D40 circle")
            continue
        check(close(d.get_measurement(), value), f"dimension {text}: measured {d.get_measurement():.4f} != {value}")
        for key, exp in pts.items():
            if key == "angle":
                check(close_deg(d.dxf.get("angle", 0), exp), f"dimension {text}: angle {d.dxf.get('angle', 0)} != {exp}")
            else:
                p = d.dxf.get(key)
                check(p is not None and close_pt((p.x, p.y), exp), f"dimension {text}: {key} {p} != {fmt(exp)}")

    auditor = doc.audit()
    for e in auditor.errors:
        errors.append(f"audit: {e.message}")

    if errors:
        for e in errors:
            print("FAIL:", e)
        return 1
    print(
        "OK: R12, layers OBRYS/OTVORY/KOTY, 1 POLYLINE + 2 LINE + 2 ARC + 5 CIRCLE + 6 DIMENSION, "
        "dimensions 200/100/160/60/%%c40/R10, audit clean"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
