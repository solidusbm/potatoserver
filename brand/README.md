# Sufficiently Advanced Solutions — brand assets

Black / Plex orange / cream, Helvetica Neue, Bell System heritage with an
RJ45 connector where the bell used to be.

Everything here is generated from one file. The connector geometry lives in
`build.py` and every badge, lockup and seal pulls the same paths, so tuning
the connector updates all of them at once — there is no second copy to keep
in sync.

## Build

```sh
python3 brand/build.py                                   # SVGs  -> brand/sas/
NODE_PATH=/opt/node22/lib/node_modules \
  node brand/export_png.js                               # PNGs  -> brand/sas/png/
python3 brand/make_page.py                               # review sheet
```

## The connector

Traced from the original branding board, front-on:

- tapered tab on top
- broad shell with 8 orange contacts sitting **high** on the face
- swept wings flaring where the shell meets the boot
- two rib slots down the boot
- heavy cable falling away and curling into a J-hook

The whole silhouette is one closed outline — stacked shapes overlap at the
seams, and `fill-rule="evenodd"` turns an overlap into a hole.

### Knobs

Everything is a named constant near the top of `build.py`:

| Constant | Controls |
| --- | --- |
| `BODY_L` `BODY_R` `BODY_T` `BODY_B` | shell edges |
| `WING_OUT` | how far each wing reaches past the shell |
| `WING_Y` | height of the wing tips |
| `BOOT_IN` | how far the boot sits inside the wing tips |
| `PIN_W` `PIN_GAP` `PIN_N` | the contact grille |
| `CABLE` `CABLE_W` | the hook path and its weight |

And two flags on `mark()`: `wings=False` drops the wings; `alt=True` moves
the contacts low on the face (where they sit on a real plug, since the
contacts and the latch are on opposite faces).

## Files

| File | Use |
| --- | --- |
| `mark-2color.svg` | primary symbol |
| `mark-mono-black.svg` / `mark-mono-cream.svg` | single colour, contacts knocked out — embroidery, etching, vinyl |
| `mark-reverse.svg` | dark grounds |
| `mark-no-wings.svg` | shell running straight into the boot |
| `mark-alt-pins-low.svg` | contacts low on the face |
| `lockup-classic-badge.svg` | roundel + stacked wordmark |
| `lockup-horizontal.svg` | roundel, rule, wordmark |
| `lockup-bell-system.svg` | cream Bell System colourway with SAS monogram |
| `seal-circular.svg` | circular seal |
| `spec-drawing.svg` | annotated symbol |
| `favicon.svg` | app / browser icon, 32 px and up |
| `favicon-small.svg` | plug head only, holds down to 16 px |
| `png/` | rasterised symbols and icons |

## Notes for production

- **Outline the type before printing.** The lockups keep live Helvetica Neue
  text so they stay editable. Anything going to a printer or a vinyl cutter
  needs the text converted to outlines first.
- **PNGs cover the symbols only.** They are pure geometry, so they rasterise
  identically anywhere. The lockups are not exported to PNG on purpose —
  this container has no Helvetica Neue, and exporting here would silently
  bake in a substitute face. Export those from a machine that has the real
  font, or outline the text first.
- **Minimum sizes.** Full mark down to 32 px; below that use
  `favicon-small.svg`, which drops the cable and crops to the plug head.
- **Clear space.** Half the shell width on all sides.
