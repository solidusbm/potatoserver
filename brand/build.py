#!/usr/bin/env python3
"""
Sufficiently Advanced Solutions — brand mark generator.

Single source of truth for the RJ45 connector symbol. Every lockup below
pulls the identical geometry, so the connector can be tuned in one place
and all applications stay in sync.

Run: python3 brand/build.py
Out: brand/sas/*.svg
"""

import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sas")

# ---------------------------------------------------------------- palette
BLACK = "#000000"
ORANGE = "#FF7A00"  # Plex Orange
CREAM = "#F5F5F5"

FONT = "'Helvetica Neue', Helvetica, 'Liberation Sans', Arial, sans-serif"


# ------------------------------------------------------------- primitives
def rrect(x, y, w, h, r):
    """Closed rounded-rect subpath."""
    r = min(r, w / 2, h / 2)
    return (
        f"M{x + r},{y} H{x + w - r} A{r},{r} 0 0 1 {x + w},{y + r} "
        f"V{y + h - r} A{r},{r} 0 0 1 {x + w - r},{y + h} "
        f"H{x + r} A{r},{r} 0 0 1 {x},{y + h - r} "
        f"V{y + r} A{r},{r} 0 0 1 {x + r},{y} Z"
    )


def trap(top_y, top_w, bot_y, bot_w, cx, r):
    """Closed rounded isosceles trapezoid subpath (top edge wider or narrower)."""
    tl, tr_ = cx - top_w / 2, cx + top_w / 2
    bl, br = cx - bot_w / 2, cx + bot_w / 2
    return (
        f"M{tl + r},{top_y} H{tr_ - r} Q{tr_},{top_y} {tr_ - (tr_ - br) * 0.06},{top_y + r} "
        f"L{br},{bot_y - r} Q{br},{bot_y} {br - r},{bot_y} "
        f"H{bl + r} Q{bl},{bot_y} {bl},{bot_y - r} "
        f"L{tl + (tr_ - br) * 0.06},{top_y + r} Q{tl},{top_y} {tl + r},{top_y} Z"
    )


# =========================================================================
# THE CONNECTOR
#
# The outlines are traced straight off the original branding board by
# brand/trace_source.py -- not redrawn by eye. That module handles the
# thresholding and sub-pixel contour fitting and writes traced_paths.py,
# which is the only place the shape is defined.
#
#   PLUG   head, wings and ribbed boot, with the contact slots and the rib
#          separations as real holes (fill-rule="evenodd")
#   CABLE  the hook
#   PINS   the six orange contacts, which sit in PLUG's holes
#
# Filling PLUG + CABLE alone gives the one-colour mark; adding PINS on top
# gives the two-colour one.
# =========================================================================
from traced_paths import PLUG, CABLE, PINS, PLUG_BOX, FULL_BOX  # noqa: E402

CX = 120


def _centre(box):
    """Offset that centres a bounding box in the 240 box."""
    x0, y0, x1, y1 = box
    return 120 - (x0 + x1) / 2, 120 - (y0 + y1) / 2


def mark(fill=BLACK, pin_fill=ORANGE, mono=False, head_only=False, **_):
    """The connector as SVG fragment, drawn inside a 240x240 box.

    head_only=True drops the cable and re-centres on the plug alone -- the
    only version that still reads at favicon sizes.
    """
    shape = PLUG if head_only else f"{PLUG} {CABLE}"
    dx, dy = _centre(PLUG_BOX if head_only else FULL_BOX)
    body = f'<path d="{shape}" fill="{fill}" fill-rule="evenodd"/>'
    if not mono:
        body += f'<path d="{PINS}" fill="{pin_fill}"/>'
    return f'<g transform="translate({dx:.2f},{dy:.2f})">{body}</g>'


def placed(x, y, scale, **kw):
    return f'<g transform="translate({x},{y}) scale({scale})">{mark(**kw)}</g>'


# ------------------------------------------------------------- typography
def line(x, y, txt, size, width, fill, weight=700, anchor="start", track=0):
    tl = f' textLength="{width}" lengthAdjust="spacing"' if width else ""
    ls = f' letter-spacing="{track}"' if track else ""
    return (
        f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" '
        f'font-weight="{weight}" fill="{fill}" text-anchor="{anchor}"{ls}{tl}>{txt}</text>'
    )


def wordmark(x, y, w, dark_bg=True, tagline=True):
    """Stacked SUFFICIENTLY / ADVANCED / SOLUTIONS, flush to width w."""
    fg = CREAM if dark_bg else BLACK
    s = []
    s.append(line(x, y, "SUFFICIENTLY", w * 0.118, w, fg, 700))
    s.append(line(x, y + w * 0.152, "ADVANCED", w * 0.162, w, ORANGE, 700))
    s.append(line(x, y + w * 0.272, "SOLUTIONS", w * 0.086, w, fg, 500))
    if tagline:
        ty = y + w * 0.345
        s.append(
            f'<line x1="{x}" y1="{ty - w * 0.018}" x2="{x + w * 0.145}" '
            f'y2="{ty - w * 0.018}" stroke="{ORANGE}" stroke-width="{w * 0.006}"/>'
        )
        s.append(
            line(x + w * 0.175, ty, "SMALL BUSINESS IT", w * 0.045, w * 0.65, ORANGE, 500)
        )
        s.append(
            f'<line x1="{x + w * 0.855}" y1="{ty - w * 0.018}" x2="{x + w}" '
            f'y2="{ty - w * 0.018}" stroke="{ORANGE}" stroke-width="{w * 0.006}"/>'
        )
    return "".join(s)


def rr_bg(w, h, r, fill):
    return f'<path d="{rrect(0, 0, w, h, r)}" fill="{fill}"/>'


def svg(w, h, body, bg=None):
    back = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" '
        f'width="{w}" height="{h}">{back}{body}</svg>'
    )


def write(name, content):
    with open(os.path.join(OUT, name), "w") as f:
        f.write(content)
    return name


# =========================================================================
# APPLICATIONS
# =========================================================================
def build():
    os.makedirs(OUT, exist_ok=True)
    made = []

    # --- the symbol on its own -------------------------------------------
    made.append(write("mark-2color.svg", svg(240, 240, mark())))
    made.append(write("mark-mono-black.svg", svg(240, 240, mark(fill=BLACK, mono=True))))
    made.append(write("mark-mono-cream.svg", svg(240, 240, mark(fill=CREAM, mono=True))))
    made.append(
        write("mark-reverse.svg", svg(240, 240, mark(fill=CREAM, pin_fill=ORANGE)))
    )
    made.append(write("mark-head-only.svg", svg(240, 240, mark(head_only=True))))

    # --- enclosed roundel (the shared element in badge + lockups) ---------
    def roundel(cx, cy, r, ring=True, field=CREAM, shell=BLACK, ring_c=ORANGE):
        s = ""
        if field:
            s += f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{field}"/>'
        if ring:
            s += (
                f'<circle cx="{cx}" cy="{cy}" r="{r + r * 0.09}" fill="none" '
                f'stroke="{ring_c}" stroke-width="{r * 0.115}"/>'
            )
        sc = (r * 1.62) / 240
        s += placed(cx - 120 * sc, cy - 120 * sc, sc, fill=shell)
        return s

    # --- 1. classic badge -------------------------------------------------
    W, H = 1420, 460
    body = roundel(240, 230, 168)
    body += wordmark(500, 148, 840)
    made.append(write("lockup-classic-badge.svg", svg(W, H, body, BLACK)))

    # --- 2. horizontal lockup (roundel | rule | wordmark) -----------------
    body = roundel(210, 230, 150, field=None, ring=True, shell=CREAM)
    body += f'<line x1="425" y1="70" x2="425" y2="390" stroke="{ORANGE}" stroke-width="7"/>'
    body += wordmark(500, 148, 840)
    made.append(write("lockup-horizontal.svg", svg(W, H, body, BLACK)))

    # --- 3. circular seal -------------------------------------------------
    S = 560
    c = S / 2
    r_out, r_in = 268, 196
    top = f"M{c - 228},{c} A228,228 0 0 1 {c + 228},{c}"
    bot = f"M{c - 218},{c} A218,218 0 0 0 {c + 218},{c}"
    body = (
        f'<circle cx="{c}" cy="{c}" r="{r_out}" fill="none" stroke="{ORANGE}" stroke-width="9"/>'
        f'<circle cx="{c}" cy="{c}" r="{r_out - 22}" fill="none" stroke="{ORANGE}" stroke-width="3"/>'
        f'<circle cx="{c}" cy="{c}" r="{r_in}" fill="{ORANGE}"/>'
        f'<defs><path id="sealTop" d="{top}"/><path id="sealBot" d="{bot}"/></defs>'
        f'<text font-family="{FONT}" font-size="26" font-weight="700" fill="{CREAM}" '
        f'letter-spacing="3.5"><textPath href="#sealTop" startOffset="50%" text-anchor="middle">'
        f"SUFFICIENTLY ADVANCED SOLUTIONS</textPath></text>"
        f'<text font-family="{FONT}" font-size="20" font-weight="500" fill="{ORANGE}" '
        f'letter-spacing="8"><textPath href="#sealBot" startOffset="50%" text-anchor="middle">'
        f"SMALL BUSINESS IT</textPath></text>"
        f'<circle cx="{c - 227}" cy="{c}" r="6" fill="{CREAM}"/>'
        f'<circle cx="{c + 227}" cy="{c}" r="6" fill="{CREAM}"/>'
    )
    sc = (r_in * 1.52) / 240
    body += placed(c - 120 * sc, c - 120 * sc, sc, fill=BLACK, mono=True)
    made.append(write("seal-circular.svg", svg(S, S, body, BLACK)))

    # --- 4. Bell System colorway -----------------------------------------
    body = ""
    cx, cy, r = 240, 230, 160
    body += f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{BLACK}" stroke-width="9"/>'
    body += f'<circle cx="{cx}" cy="{cy}" r="{r - 15}" fill="none" stroke="{BLACK}" stroke-width="3"/>'
    # full connector, cable and all, as on the original board -- cropping to
    # the head leaves the tapered boot reading as a downward arrow
    sc = (r * 1.185) / 240
    body += placed(
        cx - 120 * sc, cy - 30 - 120 * sc, sc, fill=BLACK, pin_fill=ORANGE,
    )
    body += f'<line x1="{cx - 116}" y1="{cy + 70}" x2="{cx + 116}" y2="{cy + 70}" stroke="{BLACK}" stroke-width="6"/>'
    body += line(cx, cy + 128, "SAS", 54, 106, ORANGE, 700, "middle")
    body += wordmark(500, 148, 840, dark_bg=False)
    made.append(write("lockup-bell-system.svg", svg(W, H, body, CREAM)))

    # --- 4b. annotated spec drawing --------------------------------------
    SW, SH, MSC = 980, 560, 2.2
    box_x, box_y = 430 - 120 * MSC, 21

    def S(gx, gy):
        """240-box point -> spec-drawing canvas point (the trace is centred)"""
        return box_x + gx * MSC, box_y + gy * MSC

    callouts = [
        ((140, 40), "right", 112, "6 CONTACTS", "as drawn on the board, not 8"),
        ((177, 132), "right", 312, "WINGS", "the flared sides of the boot"),
        ((94, 68), "left", 176, "PLUG HEAD", "seen slightly from below"),
        ((88, 122), "left", 290, "RIBBED BOOT", "four bands, gaps knocked out"),
        ((92, 200), "left", 462, "CABLE", "from the hexagon lockup"),
    ]
    body = f'<rect width="{SW}" height="{SH}" fill="{BLACK}"/>'
    body += placed(box_x, box_y, MSC, fill=CREAM, pin_fill=ORANGE)
    for (gx, gy), side, ly, title, sub in callouts:
        px, py = S(gx, gy)
        lx = 640 if side == "right" else 250
        anchor = "start" if side == "right" else "end"
        ex = lx - 18 if side == "right" else lx + 18
        body += (
            f'<path d="M{px},{py} L{ex},{ly - 6}" stroke="{ORANGE}" '
            f'stroke-width="1.5" fill="none" opacity="0.85"/>'
            f'<circle cx="{px}" cy="{py}" r="4.5" fill="{ORANGE}"/>'
            f'<text x="{lx}" y="{ly}" font-family="{FONT}" font-size="17" '
            f'font-weight="700" fill="{CREAM}" text-anchor="{anchor}" '
            f'letter-spacing="1.6">{title}</text>'
            f'<text x="{lx}" y="{ly + 22}" font-family="{FONT}" font-size="13.5" '
            f'font-weight="400" fill="#9a9188" text-anchor="{anchor}">{sub}</text>'
        )
    made.append(write("spec-drawing.svg", svg(SW, SH, body)))

    # --- 5. small sizes ---------------------------------------------------
    # >=32px: full connector in a black roundel
    body = (
        f'<circle cx="120" cy="120" r="116" fill="{BLACK}"/>'
        + placed(120 - 120 * 0.86, 120 - 120 * 0.86, 0.86,
                 fill=CREAM, pin_fill=ORANGE)
    )
    made.append(write("favicon.svg", svg(240, 240, body)))

    # <=32px: plug head only, cropped tight. The cable is the first thing to
    # go -- its tail turns to mush long before the shell does.
    body = (
        f'{rr_bg(240, 240, 46, BLACK)}'
        + placed(120 - 120 * 1.30, 120 - 120 * 1.30, 1.30,
                 fill=CREAM, pin_fill=ORANGE, head_only=True)
    )
    made.append(write("favicon-small.svg", svg(240, 240, body)))

    return made


if __name__ == "__main__":
    for n in build():
        print("wrote", n)
