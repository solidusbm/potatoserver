#!/usr/bin/env python3
"""
Trace the connector off the original branding board into vector paths.

The board renders the mark at only ~70px across, so each instance is
upsampled 8x with a Lanczos filter before thresholding -- the antialiased
edges carry sub-pixel position, which is what makes the traced outline
smooth rather than staircased.

Two instances are needed:
  * OPTION 1's badge  -- the mark is solid dark on a cream field, so the
    head, wings and boot come out as filled shapes with the contact slots
    and boot ribs as real knockouts. Its cable leaves the cream circle and
    is lost against the black panel.
  * OPTION 5's hexagon -- the mark is drawn cream on black and the cable
    curls complete inside the frame, so the hook comes from here.

The two are aligned on mark width and on where the cable meets the boot.

Run: python3 brand/trace_source.py   ->  brand/traced_paths.py
"""

import os
import numpy as np
from PIL import Image
from scipy import ndimage
from skimage import measure

SRC = os.environ.get(
    "SAS_BOARD",
    "/root/.claude/uploads/e9b7cc2c-fd56-5021-8821-9cd3dd9105ef/9f36c62b-1975.png",
)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "traced_paths.py")
UP = 8
TOL = 1.1           # polyline tolerance at 8x -> ~0.14px on the board
DROP_WINGS = True   # clip the flared collar back to the boot


def sample(box):
    im = Image.open(SRC).convert("RGB").crop(box)
    im = im.resize((im.width * UP, im.height * UP), Image.LANCZOS)
    a = np.asarray(im).astype(float)
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    lum = 0.299 * R + 0.587 * G + 0.114 * B
    sat = a.max(2) - a.min(2)
    orange = (R > 135) & (sat > 55) & (B < 140)
    return lum, orange


def components(mask, min_px):
    mask = ndimage.binary_opening(mask, np.ones((3, 3)))
    lab, n = ndimage.label(mask)
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    return [lab == i + 1 for i, s in enumerate(sizes) if s >= min_px]


def contours(mask):
    """Sub-pixel outlines of one component, outer ring plus any holes."""
    padded = np.pad(mask.astype(float), 1)
    out = []
    for c in measure.find_contours(padded, 0.5):
        c = measure.approximate_polygon(c, TOL)
        if len(c) >= 4:
            out.append(c[:, ::-1] - 1)  # (row,col) -> (x,y), undo pad
    return out


# ---------------------------------------------------------------- badge
def badge_parts():
    lum, orange = sample((70, 45, 225, 210))
    cream = ndimage.binary_opening((lum > 140) & ~orange, np.ones((3, 3)))
    lab, n = ndimage.label(cream)
    sizes = ndimage.sum(cream, lab, range(1, n + 1))
    field = lab == (1 + int(np.argmax(sizes)))
    ys, xs = np.where(field)
    cy, cx = ys.mean(), xs.mean()
    r = np.sqrt(field.sum() / np.pi)
    Y, X = np.ogrid[: lum.shape[0], : lum.shape[1]]
    disc = ((Y - cy) ** 2 + (X - cx) ** 2) <= (r * 0.985) ** 2

    body = components((lum < 108) & disc & ~orange, 400)
    pins = components(orange & disc, 150)
    # the cable is the component reaching lowest; everything else is the plug
    lowest = max(range(len(body)), key=lambda i: np.where(body[i])[0].max())
    cable = body.pop(lowest)

    def span(m):
        xs = np.where(m)[1]
        return xs.max() - xs.min()

    # The head is the topmost part; the collar is the widest. Filling the
    # head's holes drops the traced contact slots -- they are regenerated
    # parametrically instead, so the number of contacts is a knob.
    head = min(range(len(body)), key=lambda i: np.where(body[i])[0].min())
    body[head] = ndimage.binary_fill_holes(body[head])
    collar = max(range(len(body)), key=lambda i: span(body[i]))

    if DROP_WINGS:
        # The collar does two jobs: it runs up either side of the head and it
        # flares out into the wings. Keeping only the part below the head, and
        # only as wide as the ribbed bands, leaves a plain boot behind them.
        ribs = [m for i, m in enumerate(body) if i not in (head, collar)]
        xs = np.concatenate([np.where(m)[1] for m in ribs])
        lo, hi = int(xs.min()), int(xs.max())
        head_bottom = int(np.where(body[head])[0].max())
        clipped = body[collar].copy()
        clipped[: head_bottom - 4, :] = False
        clipped[:, :lo] = False
        clipped[:, hi + 1:] = False
        kept = components(clipped, 400)
        body = [m for i, m in enumerate(body) if i != collar] + kept

    return body, pins, cable


# ------------------------------------------------------------------ hex
def hex_cable():
    """The cable plus the rest of the hex mark, which fixes the scale.

    Selecting on vertical span picks a wing (they run taller than the hook),
    so the cable is the component reaching furthest down instead.
    """
    # bottom edge stops short of the "ADVANCED" line below the hexagon --
    # those letters sit lower than the cable and would win the pick
    lum, orange = sample((700, 545, 850, 684))
    cream = ndimage.binary_opening((lum > 140) & ~orange, np.ones((3, 3)))
    comps = components(cream, 800)
    cable = max(comps, key=lambda m: np.where(m)[0].max())
    rest = [m for m in comps if m is not cable]
    return cable, rest


def bbox(masks):
    ys = np.concatenate([np.where(m)[0] for m in masks])
    xs = np.concatenate([np.where(m)[1] for m in masks])
    return xs.min(), xs.max(), ys.min(), ys.max()


def main():
    body, pins, badge_cable = badge_parts()
    cable, hex_rest = hex_cable()

    # --- align the hex cable onto the badge plug -----------------------
    # Scale on overall plug width: it is the largest shared feature, so it
    # carries far less measurement noise than the cable neck does.
    bx0, bx1, _, _ = bbox(body)
    hx0, hx1, _, _ = bbox(hex_rest)
    scale = (bx1 - bx0) / (hx1 - hx0)

    # anchor: centre of the cable's top edge, where it leaves the boot
    def top_centre(m, rows=40):
        ys, xs = np.where(m)
        top = ys.min()
        sel = xs[(ys >= top) & (ys < top + rows)]
        return (sel.min() + sel.max()) / 2.0, top
    tcx, tcy = top_centre(cable)
    acx, acy = top_centre(badge_cable)

    # Ribbon thickness, not the width of a horizontal slice -- the cable
    # curves, so any slice reads wide. The largest inscribed circle does not.
    cable_w = 2 * ndimage.distance_transform_edt(badge_cable).max()

    def place_cable(pt):
        return np.column_stack([
            (pt[:, 0] - tcx) * scale + acx,
            (pt[:, 1] - tcy) * scale + acy,
        ])

    # --- collect every ring in badge units ------------------------------
    groups = {"plug": [], "pins": [], "cable": []}
    for m in body:
        groups["plug"] += contours(m)
    for m in pins:
        groups["pins"] += contours(m)
    for c in contours(cable):
        groups["cable"].append(place_cable(c))

    # --- normalise into the 240x240 box ---------------------------------
    allpts = np.concatenate(sum(groups.values(), []))
    x0, y0 = allpts[:, 0].min(), allpts[:, 1].min()
    x1, y1 = allpts[:, 0].max(), allpts[:, 1].max()
    span = max(x1 - x0, y1 - y0)
    k = 196.0 / span                     # 196 of the 240 box, 22 margin
    ox = 120 - (x0 + x1) / 2 * k
    oy = 120 - (y0 + y1) / 2 * k

    def place(r):
        return np.column_stack([r[:, 0] * k + ox, r[:, 1] * k + oy])

    def to_path(rings):
        out = []
        for r in rings:
            pts = [f"{p[0]:.2f},{p[1]:.2f}" for p in place(r)]
            out.append("M" + "L".join(pts) + "Z")
        return " ".join(out)

    def box_of(*names):
        pts = np.concatenate([place(r) for n in names for r in groups[n]])
        return tuple(round(float(v), 2) for v in
                     (pts[:, 0].min(), pts[:, 1].min(),
                      pts[:, 0].max(), pts[:, 1].max()))

    with open(OUT, "w") as f:
        f.write('"""Generated by brand/trace_source.py -- do not hand-edit.\n\n')
        f.write("Outlines traced off the original branding board, normalised\n")
        f.write("into the same 240x240 box the rest of the system uses.\n\n")
        f.write("PLUG carries the contact slots and boot ribs as real holes, so\n")
        f.write("filling PLUG alone gives the one-colour mark and dropping PINS\n")
        f.write('on top of it gives the two-colour one.\n"""\n\n')
        for name in ("plug", "cable", "pins"):
            f.write(f'{name.upper()} = "{to_path(groups[name])}"\n\n')
        f.write(f"PLUG_BOX = {box_of('plug')}\n")
        f.write(f"FULL_BOX = {box_of('plug', 'cable')}\n")
        f.write(f"PIN_BOX  = {box_of('pins')}\n")
        f.write(f"# where the cable leaves the boot, and how thick it is\n")
        f.write(f"CABLE_START = ({acx * k + ox:.2f}, {acy * k + oy:.2f})\n")
        f.write(f"CABLE_W = {cable_w * k:.2f}\n\n")
        f.write(f"# rings: plug={len(groups['plug'])} "
                f"cable={len(groups['cable'])} pins={len(groups['pins'])}\n")
    # keep the crop the trace came from, so the comparison in the review
    # sheet survives after the original upload is gone
    ref = os.path.join(os.path.dirname(OUT), "ref")
    os.makedirs(ref, exist_ok=True)
    Image.open(SRC).convert("RGB").crop((75, 50, 220, 205)).resize(
        (580, 620), Image.LANCZOS
    ).save(os.path.join(ref, "source-badge.png"))

    pts = sum(len(r) for g in groups.values() for r in g)
    print(f"wrote {OUT}")
    print(f"  plug rings {len(groups['plug'])}, cable rings "
          f"{len(groups['cable'])}, pin rings {len(groups['pins'])}, "
          f"{pts} points, scale {scale:.3f}")


if __name__ == "__main__":
    main()
