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

Not redrawn by eye &mdash; traced off the original branding board by
`trace_source.py`, which upsamples the artwork 8&times;, thresholds it, and
fits sub-pixel contours. The result lands in `traced_paths.py`, the single
place the shape is defined.

The board draws the connector as a three-quarter view seen slightly from
below. What reads as "wings" is the flared collar of a ribbed strain-relief
boot, with the plug head sitting inside it. It has six contacts, not the
eight a real 8P8C plug has &mdash; that is what the source drew.

Two instances of the mark are needed:

- **Option 1, the classic badge** &mdash; solid dark on a cream field, so the
  head, boot and collar come out as filled shapes with the contact slots and
  rib gaps as real knockouts. Its cable runs off the cream circle and is lost
  against the black panel.
- **Option 5, the hexagon** &mdash; drawn cream on black, and the only panel
  where the whole cable hook stays inside the frame.

They are aligned on overall mark width and on where the cable meets the boot.
Each panel of the board is a separate render, so the cable differs slightly
between them; the hexagon's is the one that is complete.

To retrace from a different source image:

```sh
SAS_BOARD=/path/to/board.png python3 brand/trace_source.py
```

### Structure

`PLUG` carries the contact slots and rib gaps as holes, so filling `PLUG` and
`CABLE` alone gives the one-colour mark, and dropping `PINS` on top gives the
two-colour one. `mark(head_only=True)` drops the cable and re-centres.

## Files

| File | Use |
| --- | --- |
| `mark-2color.svg` | primary symbol |
| `mark-mono-black.svg` / `mark-mono-cream.svg` | single colour, contacts knocked out — embroidery, etching, vinyl |
| `mark-reverse.svg` | dark grounds |
| `mark-head-only.svg` | plug without the cable |
| `lockup-classic-badge.svg` | roundel + stacked wordmark |
| `lockup-horizontal.svg` | roundel, rule, wordmark |
| `lockup-bell-system.svg` | cream Bell System colourway with SAS monogram |
| `seal-circular.svg` | circular seal |
| `spec-drawing.svg` | annotated symbol |
| `../ref/source-badge.png` | the board crop the trace came from |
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
