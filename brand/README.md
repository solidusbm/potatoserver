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
boot, with the plug head sitting inside it.

Three things are deliberately no longer the board's:

- **The wings are clipped off.** `DROP_WINGS` in `trace_source.py` keeps only
  the part of the collar below the head, and only as wide as the ribbed
  bands, leaving a plain boot. Set it `False` to get the flares back.
- **Eight contacts, not the board's six.** The traced slots are discarded and
  regenerated across the same window at the same slot-to-pitch ratio, so
  `PIN_N` in `build.py` sets the count.
- **The cable is authored, not traced.** It is a stroke at the thickness
  measured off the original, so `length` scales it and `cable_ring()` can
  send it round a circle instead.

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

`PLUG` carries the rib gaps as holes and takes the generated contact slots as
further holes, so filling it alone gives the one-colour mark and dropping the
same slots on top in orange gives the two-colour one.
`mark(head_only=True)` drops the cable and re-centres.

### The cable as the ring

`ring_mark()` runs the cable straight on into the circle that encloses the
mark. The join has to be tangential or the lead-in kinks: travelling
anticlockwise, a circle's tangent only points down-and-left in the upper-left
quadrant, so that is where the cable meets it. The plug hangs at the top of
the ring rather than inside it &mdash; sit it lower and the cable has to
double back up to reach the join. The arc stops `gap` degrees short so the
tail reads as a cable end.

## Files

| File | Use |
| --- | --- |
| `mark-2color.svg` | primary symbol |
| `mark-mono-black.svg` / `mark-mono-cream.svg` | single colour, contacts knocked out — embroidery, etching, vinyl |
| `mark-reverse.svg` | dark grounds |
| `mark-head-only.svg` | plug without the cable |
| `mark-cable-ring.svg` / `-light` / `-mono` | the cable drawing its own ring |
| `lockup-cable-ring.svg` | ring mark + wordmark |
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
