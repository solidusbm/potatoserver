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
from traced_paths import PLUG, PLUG_BOX, PIN_BOX, CABLE_START, CABLE_W  # noqa: E402

CX = 120
PIN_N = 8            # contacts. The board drew six; a real 8P8C plug has eight
PLUG_H = 118         # how tall the plug stands in the 240 box
PLUG_TOP = 16


def _fit(height, top):
    """Scale/offset that puts the traced plug at a given height and top edge."""
    x0, y0, x1, y1 = PLUG_BOX
    s = height / (y1 - y0)
    return s, 120 - (x0 + x1) / 2 * s, top - y0 * s


S, TX, TY = _fit(PLUG_H, PLUG_TOP)
# where the cable leaves the boot, and how thick it is, in 240-box units
CSX, CSY = CABLE_START[0] * S + TX, CABLE_START[1] * S + TY
CW = CABLE_W * S
PLUG_BOTTOM = PLUG_BOX[3] * S + TY


def pins(n=PIN_N):
    """Contact slots, in traced-plug coordinates.

    Redistributed across the traced contact window, keeping the board's
    slot-to-pitch ratio, so the count is a knob rather than a redraw.
    """
    x0, y0, x1, y1 = PIN_BOX
    pitch = (x1 - x0) / n
    w = pitch * 0.56
    return " ".join(
        rrect(x0 + i * pitch + (pitch - w) / 2, y0, w, y1 - y0, min(w * 0.3, 1.6))
        for i in range(n)
    )


def plug(fill=BLACK, pin_fill=ORANGE, mono=False, n=PIN_N, s=None, tx=None, ty=None):
    """The plug head and ribbed boot. Contacts knock out of the shape."""
    s = S if s is None else s
    tx = TX if tx is None else tx
    ty = TY if ty is None else ty
    holes = pins(n)
    out = f'<path d="{PLUG} {holes}" fill="{fill}" fill-rule="evenodd"/>'
    if not mono:
        out += f'<path d="{holes}" fill="{pin_fill}"/>'
    return f'<g transform="translate({tx:.3f},{ty:.3f}) scale({s:.5f})">{out}</g>'


# ---------------------------------------------------------------- cables
def _bez(segs, n=28):
    """Sample cubic segments so a stroked path can be bounded."""
    pts = []
    for p0, p1, p2, p3 in segs:
        for i in range(n + 1):
            t = i / n
            u = 1 - t
            pts.append((
                u**3 * p0[0] + 3*u*u*t * p1[0] + 3*u*t*t * p2[0] + t**3 * p3[0],
                u**3 * p0[1] + 3*u*u*t * p1[1] + 3*u*t*t * p2[1] + t**3 * p3[1],
            ))
    return pts


def _d(segs):
    d = f"M{segs[0][0][0]:.2f},{segs[0][0][1]:.2f}"
    for _, p1, p2, p3 in segs:
        d += (f"C{p1[0]:.2f},{p1[1]:.2f} {p2[0]:.2f},{p2[1]:.2f} "
              f"{p3[0]:.2f},{p3[1]:.2f}")
    return d


def cable_hook(sx=None, sy=None, length=1.0):
    """The falling J. length scales how far it runs before curling."""
    sx = CSX if sx is None else sx
    sy = CSY if sy is None else sy
    L = 46 * length
    segs = [
        ((sx, sy), (sx, sy + L * 0.62), (sx - 3, sy + L * 1.02), (sx - 24, sy + L * 1.16)),
        ((sx - 24, sy + L * 1.16), (sx - 48, sy + L * 1.31), (sx - 70, sy + L * 1.12),
         (sx - 68, sy + L * 0.82)),
    ]
    return segs


def stroke(segs, fill, w=None, extra=""):
    w = CW if w is None else w
    return (f'<path d="{_d(segs)}{extra}" fill="none" stroke="{fill}" '
            f'stroke-width="{w:.2f}" stroke-linecap="round"/>')


def cable_ring(cx, cy, r, by, w, entry=206, gap=86, drop=0.55, ease=0.55,
               tuck=0.42):
    """The cable leaving the boot and becoming the enclosing circle.

    The join has to be tangential or the lead-in bulges into an S. Travelling
    anticlockwise, the circle's tangent points down-and-left only in the
    upper-left quadrant, so the cable meets the ring there -- just above nine
    o'clock -- already going the way the ring goes. From there it sweeps
    anticlockwise nearly the whole way round, stopping `gap` degrees short so
    the tail reads as a cable end and leaves the plug its own space at the top.
    """
    from math import cos, radians, sin
    a = radians(entry)
    ex, ey = cx + r * cos(a), cy + r * sin(a)
    tx, ty = sin(a), -cos(a)                 # unit tangent, anticlockwise
    sweep = 360 - gap
    b = radians(entry - sweep)
    tail = (cx + r * cos(b), cy + r * sin(b))
    # start inside the boot so the round cap is hidden behind it rather than
    # bulging out below
    sy = by - w * tuck
    lead_in = [((cx, sy),
                (cx, sy + (ey - sy) * drop),
                (ex - tx * r * ease, ey - ty * r * ease),
                (ex, ey))]
    large = 1 if sweep > 180 else 0
    arc = f"A{r:.2f},{r:.2f} 0 {large} 0 {tail[0]:.2f},{tail[1]:.2f}"
    return lead_in, arc


def ring_mark(cx, cy, r, fill=BLACK, pin_fill=ORANGE, ring_fill=None,
              mono=False, plug_h=0.74, plug_at=0.98, entry=206, gap=86):
    """Plug hung at the top of a ring that its own cable draws.

    The plug straddles the ring's top rather than floating inside it. That
    keeps the boot well above where the cable meets the ring -- put the plug
    lower and the cable has to double back up to reach the join.
    """
    ph = r * plug_h
    top = cy - r * plug_at - ph / 2
    s, tx, ty = _fit(ph, top)
    tx += cx - 120                      # _fit centres on 120; move to cx
    by = PLUG_BOX[3] * s + ty
    segs, arc = cable_ring(cx, cy, r, by, CABLE_W * s, entry=entry, gap=gap)
    out = stroke(segs, ring_fill or fill, w=CABLE_W * s, extra=arc)
    out += plug(fill, pin_fill, mono, s=s, tx=tx, ty=ty)
    return out


def mark(fill=BLACK, pin_fill=ORANGE, mono=False, head_only=False,
         length=1.4, **_):
    """The connector inside a 240x240 box, re-centred to fill it."""
    body = plug(fill, pin_fill, mono)
    box = [PLUG_BOX[0] * S + TX, PLUG_TOP, PLUG_BOX[2] * S + TX, PLUG_BOTTOM]
    if not head_only:
        segs = cable_hook(length=length)
        body += stroke(segs, fill)
        for x, y in _bez(segs):
            box[0] = min(box[0], x - CW / 2); box[1] = min(box[1], y - CW / 2)
            box[2] = max(box[2], x + CW / 2); box[3] = max(box[3], y + CW / 2)
    k = 200 / max(box[2] - box[0], box[3] - box[1])
    dx = 120 - (box[0] + box[2]) / 2 * k
    dy = 120 - (box[1] + box[3]) / 2 * k
    return f'<g transform="translate({dx:.2f},{dy:.2f}) scale({k:.4f})">{body}</g>'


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

    # --- the cable drawing its own ring -----------------------------------
    RW, RH, RC = 400, 470, (200, 252, 150)
    ring_kw = dict(plug_h=0.86, plug_at=1.02, entry=206, gap=86)
    made.append(write("mark-cable-ring.svg", svg(RW, RH, ring_mark(
        *RC, fill=CREAM, pin_fill=ORANGE, ring_fill=ORANGE, **ring_kw), BLACK)))
    made.append(write("mark-cable-ring-light.svg", svg(RW, RH, ring_mark(
        *RC, fill=BLACK, pin_fill=ORANGE, ring_fill=ORANGE, **ring_kw), CREAM)))
    made.append(write("mark-cable-ring-mono.svg", svg(RW, RH, ring_mark(
        *RC, fill=CREAM, ring_fill=CREAM, mono=True, **ring_kw), BLACK)))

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

    # --- 1b. cable-ring lockup -------------------------------------------
    body = ring_mark(250, 250, 148, fill=CREAM, pin_fill=ORANGE,
                     ring_fill=ORANGE, plug_h=0.86, plug_at=1.02)
    body += wordmark(530, 148, 810)
    made.append(write("lockup-cable-ring.svg", svg(W, H, body, BLACK)))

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
        ((163, 36), "right", 104, "8 CONTACTS", "count is a parameter now"),
        ((170, 116), "right", 268, "RIBBED BOOT", "gaps knocked out, not painted"),
        ((118, 62), "left", 160, "PLUG HEAD", "traced from the board"),
        ((62, 188), "left", 432, "LONGER CABLE", "one length parameter"),
    ]
    body = f'<rect width="{SW}" height="{SH}" fill="{BLACK}"/>'
    body += placed(box_x, box_y, MSC, fill=CREAM, pin_fill=ORANGE)
    for (gx, gy), side, ly, title, sub in callouts:
        px, py = S(gx, gy)
        lx = 690 if side == "right" else 180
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
