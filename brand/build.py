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
# Drawn front-on, latch up, in a 240x240 box. Technically-literal RJ45:
#   * plain rectangular shell, no decorative fins or "wings"
#   * 8 contact slots, evenly spaced
#   * locking tab centred on the shell's top face
#   * ribbed strain-relief boot behind, cable exiting from it
# Contacts sit LOW on the face because on a real plug the gold contacts and
# the latch live on OPPOSITE faces of the shell. See alt_pins=True for the
# common-but-wrong icon convention (latch and contacts both up).
# =========================================================================
CX = 120
MARK_NUDGE = (3.5, -11.5)  # centres the drawn content in the 240 box

# Latch, shell and boot are ONE closed outline rather than three stacked
# shapes. Stacking them meant the tab/shell and shell/boot seams overlapped,
# and fill-rule="evenodd" turns an overlap into a hole.
#   tab:   y 30-52, 40 wide at the tip flaring to 50 at the base
#   shell: y 52-124, x 72-168
#   boot:  y 124-162, 68 wide tapering to 50
SHELL = (
    "M80,52 H95 L99.5,36 Q100,30 106,30 H134 Q140,30 140.5,36 L145,52 H160 "
    "A8,8 0 0 1 168,60 V116 A8,8 0 0 1 160,124 H154 "
    "L145,156 Q145,162 139,162 H101 Q95,162 95,156 L86,124 "
    "H80 A8,8 0 0 1 72,116 V60 A8,8 0 0 1 80,52 Z"
)

PIN_W, PIN_GAP, PIN_N = 6.0, 4.6, 8
PIN_SPAN = PIN_N * PIN_W + (PIN_N - 1) * PIN_GAP
PIN_X0 = CX - PIN_SPAN / 2


def pins(alt=False):
    y = 62 if alt else 78
    return " ".join(
        rrect(PIN_X0 + i * (PIN_W + PIN_GAP), y, PIN_W, 36, 2) for i in range(PIN_N)
    )


# ribs sit high in the boot, clear of the cable's round cap (which reaches
# up to y=151 and would otherwise fill them back in)
RIBS = rrect(100, 130, 40, 5, 2.5) + " " + rrect(103, 141, 34, 5, 2.5)

# one open sweep: down out of the boot, then a clean bend to the left
CABLE = "M120,164 C120,198 108,218 78,220"
CABLE_W = 26


def mark(fill=BLACK, pin_fill=ORANGE, alt=False, mono=False, simple=False, head_only=False):
    """The connector as SVG fragment, drawn inside a 240x240 box.

    simple=True    drops the boot ribs, which silt up below ~32px.
    head_only=True drops the cable too and re-centres on the plug alone --
                   the only version that still reads at favicon sizes.
    """
    if head_only:
        simple = True
    shell = SHELL + ("" if simple else f" {RIBS}")
    nudge = (0, 24) if head_only else MARK_NUDGE
    cable = (
        ""
        if head_only
        else f'<path d="{CABLE}" fill="none" stroke="{fill}" stroke-width="{CABLE_W}" '
        f'stroke-linecap="round"/>'
    )
    if mono:
        # one compound path: contacts + boot ribs become knockouts
        body = (
            f'<path d="{shell} {pins(alt)}" fill="{fill}" fill-rule="evenodd"/>'
        )
        return f'<g transform="translate{nudge}">{body}{cable}</g>'
    return (
        f'<g transform="translate{nudge}">'
        f'<path d="{shell}" fill="{fill}" fill-rule="evenodd"/>'
        f'<path d="{pins(alt)}" fill="{pin_fill}"/>'
        f"{cable}</g>"
    )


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
    made.append(
        write("mark-alt-pins-high.svg", svg(240, 240, mark(alt=True)))
    )

    # --- enclosed roundel (the shared element in badge + lockups) ---------
    def roundel(cx, cy, r, ring=True, field=CREAM, shell=BLACK, ring_c=ORANGE, alt=False):
        s = ""
        if field:
            s += f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{field}"/>'
        if ring:
            s += (
                f'<circle cx="{cx}" cy="{cy}" r="{r + r * 0.09}" fill="none" '
                f'stroke="{ring_c}" stroke-width="{r * 0.115}"/>'
            )
        sc = (r * 1.82) / 240
        s += placed(cx - 120 * sc, cy - 120 * sc, sc, fill=shell, alt=alt)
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
    # head only: the bar and "SAS" need the room the cable would have taken,
    # and a compact glyph is closer to how the Bell mark actually behaved
    sc = (r * 1.82) / 240
    body += placed(
        cx - 120 * sc, cy - 45 - 120 * sc, sc,
        fill=BLACK, pin_fill=ORANGE, head_only=True,
    )
    body += f'<line x1="{cx - 118}" y1="{cy + 62}" x2="{cx + 118}" y2="{cy + 62}" stroke="{BLACK}" stroke-width="6"/>'
    body += line(cx, cy + 124, "SAS", 58, 112, ORANGE, 700, "middle")
    body += wordmark(500, 148, 840, dark_bg=False)
    made.append(write("lockup-bell-system.svg", svg(W, H, body, CREAM)))

    # --- 4b. annotated spec drawing --------------------------------------
    SW, SH, MSC = 980, 560, 2.2
    box_x, box_y = 430 - 120 * MSC, 21

    def S(gx, gy):
        """geometry point -> spec-drawing canvas point"""
        return (
            box_x + (gx + MARK_NUDGE[0]) * MSC,
            box_y + (gy + MARK_NUDGE[1]) * MSC,
        )

    callouts = [
        ((128, 38), "right", 84, "LOCKING TAB", "centred on the top face"),
        ((158, 96), "right", 212, "8 CONTACT SLOTS", "even pitch, knocked out in one-colour"),
        ((150, 143), "right", 322, "STRAIN-RELIEF BOOT", "two ribs, steps down from the shell"),
        ((72, 78), "left", 168, "PLAIN SHELL", "flat sides — no fins, no wings"),
        ((96, 210), "left", 452, "CABLE", "one open sweep out of the boot"),
    ]
    body = f'<rect width="{SW}" height="{SH}" fill="{BLACK}"/>'
    body += placed(box_x, box_y, MSC, fill=CREAM, pin_fill=ORANGE)
    for (gx, gy), side, ly, title, sub in callouts:
        px, py = S(gx, gy)
        lx = 640 if side == "right" else 300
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
        + placed(
            120 - 120 * 0.82, 120 - 120 * 0.82, 0.82,
            fill=CREAM, pin_fill=ORANGE, simple=True,
        )
    )
    made.append(write("favicon.svg", svg(240, 240, body)))

    # <=32px: plug head only, cropped tight. The cable is the first thing to
    # go -- its tail turns to mush long before the shell does.
    body = (
        f'{rr_bg(240, 240, 46, BLACK)}'
        + placed(
            120 - 120 * 1.42, 120 - 120 * 1.42, 1.42,
            fill=CREAM, pin_fill=ORANGE, head_only=True,
        )
    )
    made.append(write("favicon-small.svg", svg(240, 240, body)))

    return made


if __name__ == "__main__":
    for n in build():
        print("wrote", n)
