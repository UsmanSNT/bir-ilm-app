"""Build the "Bir Ilm Wordmark" web font: the logotype's letters as a tiny font.

The project name is set in custom lettering (heavy geometric caps whose stems end
in quarter-round "leaf" corners). No published typeface has these shapes, so the
five letters it needs (B, I, R, L, M) are constructed here from the logo's
measured geometry and written as a WOFF2 font. Lowercase b/i/r/l/m map to the
same glyphs, so "Bir Ilm" in the markup renders as the logotype.

Requirements: Python 3.10+, `pip install fonttools brotli skia-pathops`
Usage:        python3 scripts/build-wordmark-font.py
Output:       app/fonts/bir-ilm-wordmark.woff2 (referenced from app/globals.css)

Geometry is in logo pixels: y grows downward from the cap line (0) to the
baseline (CAP_PX); x starts at each glyph's left edge.
"""

from __future__ import annotations

import math
from pathlib import Path

import pathops
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.areaPen import AreaPen
from fontTools.pens.reverseContourPen import ReverseContourPen
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.transformPen import TransformPen

OUTPUT = Path(__file__).resolve().parent.parent / "app" / "fonts" / "bir-ilm-wordmark.woff2"
FAMILY = "Bir Ilm Wordmark"
PS_NAME = "BirIlmWordmark-Regular"
VERSION = "1.000"
# Fixed head timestamps keep rebuilds byte-identical (seconds since 1904-01-01).
HEAD_TIMESTAMP = 3_848_000_000

UPM = 1000
CAP_UNITS = 700
ASCENT, DESCENT = 850, -150  # caps sit centred in a 1em line box

CAP_PX = 64.26
SCALE = CAP_UNITS / CAP_PX

# Spacing measured between the logo's letters (px). Straight stems start every glyph.
LEFT_BEARING = 4.8
RIGHT_BEARING = {"B": 2.5, "I": 4.8, "R": 2.5, "L": 3.13, "M": 4.8}
SPACE = 18.25

STEM = 15.65  # vertical stem width; leaf corners use the same radius
G = {
    "L_w": 42.12, "L_foot": 12.72, "L_r": 12.4,
    "B_top": 12.57, "B_mid1": 26.25, "B_mid2": 36.72, "B_bot": 51.5, "B_c1x": 32.78, "B_c2x": 34.85,
    "Bu_y1": 31.4, "Bu_at": 29.85, "Bu_ab": 31.8, "Bu_xm": 48.8, "Bu_ym": 16.04,
    "Bl_y0": 29.3, "Bl_at": 32.71, "Bl_ab": 31.1, "Bl_xm": 51.25, "Bl_ym": 46.3,
    "R_top": 12.72, "R_cnt_b": 29.88, "R_bar_b": 42.25, "R_cx": 33.8,
    "R_at": 29.05, "R_ab": 30.3, "R_xm": 50.0, "R_ym": 21.1,
    "R_leg_r": 51.7, "R_leg_dx": 0.51, "R_leg_w": 16.9, "R_leg_f": 27.52,
    "M_w": 71.95, "M_shoulder": 19.23, "M_apex": 40.5, "M_sr": 28.6, "M_vb": 9.2, "M_crotch": 24.4,
}
BOWL_K = 0.55          # cubic handle ratio of bowls (0.5523 is a circle)
LEAF = STEM - 1e-3     # a fillet as wide as its edge would leave a zero-length segment


Point = tuple[float, float]


def fillet_polygon(points: list[Point], radii: list[float]) -> pathops.Path:
    """Closed polygon with a circular fillet of the given radius at each vertex."""
    count = len(points)
    used = [0.0] * count  # tangent length taken from edge i -> i+1
    parts: list[tuple] = []
    for i in range(count):
        prev, corner, nxt = points[i - 1], points[i], points[(i + 1) % count]
        radius = radii[i]
        if radius <= 0:
            parts.append(("point", corner))
            continue
        d_in = math.dist(prev, corner)
        d_out = math.dist(corner, nxt)
        u_in = ((corner[0] - prev[0]) / d_in, (corner[1] - prev[1]) / d_in)
        u_out = ((nxt[0] - corner[0]) / d_out, (nxt[1] - corner[1]) / d_out)
        interior = math.acos(max(-1.0, min(1.0, -(u_in[0] * u_out[0] + u_in[1] * u_out[1]))))
        tangent = radius / math.tan(interior / 2)
        used[i - 1] += tangent
        used[i] += tangent
        handle = 4 / 3 * math.tan((math.pi - interior) / 4) * radius
        start = (corner[0] - u_in[0] * tangent, corner[1] - u_in[1] * tangent)
        end = (corner[0] + u_out[0] * tangent, corner[1] + u_out[1] * tangent)
        parts.append((
            "arc",
            start,
            (start[0] + u_in[0] * handle, start[1] + u_in[1] * handle),
            (end[0] - u_out[0] * handle, end[1] - u_out[1] * handle),
            end,
        ))
    for i in range(count):
        if used[i] > math.dist(points[i], points[(i + 1) % count]) + 1e-6:
            raise ValueError(f"fillets overlap on edge {points[i]} -> {points[(i + 1) % count]}")

    path = pathops.Path()
    pen = path.getPen()
    first = parts[0]
    pen.moveTo(first[1] if first[0] == "point" else first[4])
    for part in parts[1:] + parts[:1]:
        pen.lineTo(part[1])
        if part[0] == "arc":
            pen.curveTo(part[2], part[3], part[4])
    pen.closePath()
    return path


def rounded_rect(x0: float, y0: float, x1: float, y1: float, *, tl=0.0, tr=0.0, br=0.0, bl=0.0) -> pathops.Path:
    return fillet_polygon([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], [tl, tr, br, bl])


def bowl(x0: float, y0: float, y1: float, top_x: float, bottom_x: float, max_x: float, max_y: float,
         k: float = BOWL_K) -> pathops.Path:
    """Flat left side, top and bottom edges, and a right side curving out through (max_x, max_y)."""
    path = pathops.Path()
    pen = path.getPen()
    pen.moveTo((x0, y0))
    pen.lineTo((top_x, y0))
    pen.curveTo((top_x + k * (max_x - top_x), y0), (max_x, max_y - k * (max_y - y0)), (max_x, max_y))
    pen.curveTo((max_x, max_y + k * (y1 - max_y)), (bottom_x + k * (max_x - bottom_x), y1), (bottom_x, y1))
    pen.lineTo((x0, y1))
    pen.closePath()
    return path


def counter(x0: float, y0: float, y1: float, max_x: float) -> pathops.Path:
    """Counter with a straight left side and a semicircular right end."""
    radius = (y1 - y0) / 2
    return bowl(x0, y0, y1, max_x - radius, max_x - radius, max_x, y0 + radius, k=0.5523)


def union(*paths: pathops.Path) -> pathops.Path:
    result = pathops.op(paths[0], pathops.Path(), pathops.PathOp.UNION)
    for other in paths[1:]:
        result = pathops.op(result, other, pathops.PathOp.UNION)
    return result


def difference(base: pathops.Path, *holes: pathops.Path) -> pathops.Path:
    for hole in holes:
        base = pathops.op(base, hole, pathops.PathOp.DIFFERENCE)
    return base


def glyph_i() -> pathops.Path:
    return union(rounded_rect(0, 0, STEM, CAP_PX, tr=LEAF, bl=LEAF))


def glyph_l() -> pathops.Path:
    stem = rounded_rect(0, 0, STEM, CAP_PX, tr=LEAF)
    foot = rounded_rect(0, CAP_PX - G["L_foot"], G["L_w"], CAP_PX, tr=G["L_r"])
    return union(stem, foot)


def glyph_b() -> pathops.Path:
    upper = bowl(0, 0, G["Bu_y1"], G["Bu_at"], G["Bu_ab"], G["Bu_xm"], G["Bu_ym"])
    lower = bowl(0, G["Bl_y0"], CAP_PX, G["Bl_at"], G["Bl_ab"], G["Bl_xm"], G["Bl_ym"])
    return difference(
        union(upper, lower),
        counter(STEM, G["B_top"], G["B_mid1"], G["B_c1x"]),
        counter(STEM, G["B_mid2"], G["B_bot"], G["B_c2x"]),
    )


def glyph_r() -> pathops.Path:
    stem = rounded_rect(0, 0, STEM, CAP_PX, br=LEAF)
    head = bowl(0, 0, G["R_bar_b"], G["R_at"], G["R_ab"], G["R_xm"], G["R_ym"])
    right, slope, width = G["R_leg_r"], G["R_leg_dx"], G["R_leg_w"]
    top = G["R_cnt_b"] + 1.0  # hidden inside the bowl's lower bar
    leg = fillet_polygon(
        [(right - width - slope * (CAP_PX - top), top), (right - slope * (CAP_PX - top), top),
         (right, CAP_PX), (right - width, CAP_PX)],
        [0, 0, 0, G["R_leg_f"]],
    )
    return difference(union(stem, head, leg), counter(STEM, G["R_top"], G["R_cnt_b"], G["R_cx"]))


def glyph_m() -> pathops.Path:
    width = G["M_w"]
    middle = width / 2
    shoulder, apex, vee, crotch = G["M_shoulder"], G["M_apex"], G["M_vb"], G["M_crotch"]
    points = [
        (0, 0), (shoulder, 0), (middle, apex), (width - shoulder, 0), (width, 0), (width, CAP_PX),
        (width - STEM, CAP_PX), (width - STEM, crotch), (middle + vee / 2, CAP_PX), (middle - vee / 2, CAP_PX),
        (STEM, crotch), (STEM, CAP_PX), (0, CAP_PX),
    ]
    radii = [0, G["M_sr"], 0, G["M_sr"], 0, 0, LEAF, 0, 0, 0, 0, LEAF, 0]
    return union(fillet_polygon(points, radii))


GLYPHS = {"B": glyph_b, "I": glyph_i, "L": glyph_l, "M": glyph_m, "R": glyph_r}


def to_font_space() -> tuple[float, float, float, float, float, float]:
    """Logo px (y down from the cap line) -> font units (y up from the baseline)."""
    return (SCALE, 0, 0, -SCALE, LEFT_BEARING * SCALE, CAP_PX * SCALE)


def build() -> Path:
    glyph_order = [".notdef", "space", *GLYPHS]
    charstrings = {}
    metrics: dict[str, tuple[int, int]] = {}
    for name, make in GLYPHS.items():
        outline = make()
        x_max = outline.bounds[2]
        advance = round((LEFT_BEARING + x_max + RIGHT_BEARING[name]) * SCALE)
        area = AreaPen()
        outline.draw(TransformPen(area, to_font_space()))
        pen = T2CharStringPen(advance, None)
        target = TransformPen(pen, to_font_space())
        # CFF convention: outer contours run counter-clockwise (positive area, y up).
        outline.draw(ReverseContourPen(target) if area.value < 0 else target)
        charstrings[name] = pen.getCharString()
        metrics[name] = (advance, round(LEFT_BEARING * SCALE))
    space = round(SPACE * SCALE)
    charstrings["space"] = T2CharStringPen(space, None).getCharString()
    metrics["space"] = (space, 0)
    charstrings[".notdef"] = T2CharStringPen(500, None).getCharString()
    metrics[".notdef"] = (500, 0)

    cmap = {0x20: "space", 0xA0: "space"}
    for letter in GLYPHS:
        cmap[ord(letter)] = letter
        cmap[ord(letter.lower())] = letter

    builder = FontBuilder(UPM, isTTF=False)
    builder.updateHead(created=HEAD_TIMESTAMP, modified=HEAD_TIMESTAMP, fontRevision=float(VERSION))
    builder.setupGlyphOrder(glyph_order)
    builder.setupCharacterMap(cmap)
    builder.setupCFF(PS_NAME, {"FullName": FAMILY, "FamilyName": FAMILY, "Weight": "Bold"}, charstrings, {})
    builder.setupHorizontalMetrics(metrics)
    builder.setupHorizontalHeader(ascent=ASCENT, descent=DESCENT)
    builder.setupNameTable({
        "familyName": FAMILY,
        "styleName": "Regular",
        "uniqueFontIdentifier": f"{PS_NAME};{VERSION}",
        "fullName": FAMILY,
        "psName": PS_NAME,
        "version": f"Version {VERSION}",
    })
    builder.setupOS2(
        version=4, usWeightClass=700, achVendID="NONE", fsSelection=0x0040 | 0x0080,
        sTypoAscender=ASCENT, sTypoDescender=DESCENT, sTypoLineGap=0,
        usWinAscent=ASCENT, usWinDescent=-DESCENT, sCapHeight=CAP_UNITS, sxHeight=CAP_UNITS,
    )
    builder.setupPost()
    builder.font.flavor = "woff2"
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    builder.save(str(OUTPUT))
    return OUTPUT


if __name__ == "__main__":
    out = build()
    print(f"{out} ({out.stat().st_size} bytes)")
