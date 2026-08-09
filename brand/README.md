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

Front-on, latch up. Drawn to be technically literal, because the audience is
people who terminate cable for a living:

- plain rectangular shell — no fins, no wings
- 8 contact slots at even pitch
- flared locking tab on the top face, cut from the same outline as the shell
- ribbed strain-relief boot that steps down from the shell
- one open cable sweep

**Contacts sit low on the face.** On a real plug the contacts and the latch
are on opposite faces, so with the latch up the contacts belong down. The
common icon convention puts both at the top; `mark-alt-pins-high.svg` is that
version if you would rather have the more familiar reading.

## Files

| File | Use |
| --- | --- |
| `mark-2color.svg` | primary symbol |
| `mark-mono-black.svg` / `mark-mono-cream.svg` | single colour, contacts knocked out — embroidery, etching, vinyl |
| `mark-reverse.svg` | dark grounds |
| `mark-alt-pins-high.svg` | contacts-high alternative |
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
