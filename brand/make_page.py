#!/usr/bin/env python3
"""Assemble the connector review sheet from the generated SVGs.

Run: python3 brand/build.py && python3 brand/make_page.py
Out: brand/review.html
"""

import base64
import datetime
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "sas")


def s(name):
    with open(os.path.join(SRC, name)) as f:
        return f.read()


def data_uri(path):
    with open(os.path.join(HERE, path), "rb") as f:
        return "data:image/png;base64," + base64.b64encode(f.read()).decode()


CSS = """
:root{
  --ink:#000000;          /* ground: the brand's own black */
  --panel:#0E0D0B;        /* near-black, warmed a hair toward the accent */
  --edge:#241E17;         /* hairline, same warm bias */
  --cream:#F5F5F5;
  --orange:#FF7A00;       /* Plex orange */
  --muted:#8C837A;        /* warm grey, biased to the accent */
  --sans:'Helvetica Neue',Helvetica,Arial,sans-serif;
  --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
}
*{box-sizing:border-box}
body{
  margin:0;background:var(--ink);color:var(--cream);
  font-family:var(--sans);font-size:16px;line-height:1.6;
  -webkit-font-smoothing:antialiased;
}
.sheet{max-width:1120px;margin:0 auto;padding:48px 28px 96px;
  display:flex;flex-direction:column;gap:56px}

/* ---- title block, borrowed from a drawing sheet ---- */
.titleblock{border:1px solid var(--edge);display:grid;
  grid-template-columns:1fr auto;gap:0}
.tb-main{padding:30px 32px;display:flex;flex-direction:column;gap:14px}
.eyebrow{font-family:var(--mono);font-size:11.5px;letter-spacing:.16em;
  text-transform:uppercase;color:var(--orange);margin:0}
h1{font-size:clamp(30px,4.6vw,50px);line-height:1.04;margin:0;
  font-weight:700;letter-spacing:-.018em;text-wrap:balance}
h1 em{font-style:normal;color:var(--orange)}
.standfirst{margin:0;max-width:60ch;color:#CFC7BE;font-size:17px}
.tb-meta{border-left:1px solid var(--edge);padding:30px 32px;
  display:flex;flex-direction:column;gap:12px;justify-content:center;
  font-family:var(--mono);font-size:11.5px;letter-spacing:.06em;
  color:var(--muted);white-space:nowrap}
.tb-meta b{display:block;color:var(--cream);font-weight:400;
  letter-spacing:.02em}

/* ---- plates ---- */
.plate{display:flex;flex-direction:column;gap:18px}
.plate-head{display:flex;align-items:baseline;gap:14px;
  border-bottom:1px solid var(--edge);padding-bottom:10px;flex-wrap:wrap}
.plate-no{font-family:var(--mono);font-size:11.5px;color:var(--orange);
  letter-spacing:.14em}
h2{font-size:20px;margin:0;font-weight:700;letter-spacing:-.005em}
.plate-note{margin:0;color:var(--muted);font-size:14px;margin-left:auto}
.prose{margin:0;max-width:66ch;color:#CFC7BE}
.prose strong{color:var(--cream);font-weight:700}
.frame{background:var(--panel);border:1px solid var(--edge);padding:22px;
  overflow-x:auto}
.frame.light{background:var(--cream);border-color:#D6D2CC}
.frame.pure{background:var(--ink)}
.frame svg{display:block;width:100%;height:auto;min-width:0}

/* ---- comparison pair ---- */
.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));
  gap:18px}
.opt{background:var(--panel);border:1px solid var(--edge);
  display:flex;flex-direction:column}
.opt.pick{border-color:var(--orange)}
.opt-art{padding:26px 26px 8px}
.opt-art img{display:block;width:100%;max-width:190px;margin:0 auto;height:auto}
.opt-art.light{background:var(--cream)}
.opt-art svg{display:block;width:100%;max-width:190px;margin:0 auto;height:auto}
.opt-cap{padding:16px 22px 22px;display:flex;flex-direction:column;gap:6px}
.tag{font-family:var(--mono);font-size:10.5px;letter-spacing:.14em;
  text-transform:uppercase;color:var(--muted)}
.opt.pick .tag{color:var(--orange)}
.opt-cap p{margin:0;font-size:14px;color:#CFC7BE}
.opt-cap h3{margin:0;font-size:15px;font-weight:700}

/* ---- size ladder ---- */
.ladder{display:flex;flex-wrap:wrap;gap:34px;align-items:flex-end;
  padding:26px 22px}
.rung{display:flex;flex-direction:column;align-items:center;gap:10px}
.rung svg{display:block;height:auto}
.rung span{font-family:var(--mono);font-size:10.5px;color:var(--muted)}

/* ---- swatches + spec table ---- */
.specs{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));
  gap:18px}
.swatches{display:flex;gap:14px;flex-wrap:wrap}
.sw{display:flex;flex-direction:column;gap:8px;font-family:var(--mono);
  font-size:11px;color:var(--muted);letter-spacing:.04em}
.chip{width:76px;height:76px;border:1px solid #3A322A}
code{font-family:var(--mono);font-size:.86em;color:var(--orange)}
table{border-collapse:collapse;width:100%;font-size:14px}
td{padding:9px 0;border-bottom:1px solid var(--edge);vertical-align:top}
td:first-child{font-family:var(--mono);font-size:12px;color:var(--muted);
  letter-spacing:.04em;padding-right:20px;white-space:nowrap}
ul{margin:0;padding-left:19px;color:#CFC7BE;max-width:66ch}
li{margin-bottom:7px}
li strong{color:var(--cream)}
@media (max-width:700px){
  .titleblock{grid-template-columns:1fr}
  .tb-meta{border-left:0;border-top:1px solid var(--edge)}
  .plate-note{margin-left:0;width:100%}
}
"""


def plate(no, title, note, inner):
    n = f'<p class="plate-note">{note}</p>' if note else ""
    return (
        f'<section class="plate"><div class="plate-head">'
        f'<span class="plate-no">{no}</span><h2>{title}</h2>{n}</div>'
        f"{inner}</section>"
    )


def build_page():
    today = datetime.date.today().strftime("%d %b %Y").upper()

    head = f"""<div class="titleblock">
  <div class="tb-main">
    <p class="eyebrow">Sufficiently Advanced Solutions &middot; sastx.net</p>
    <h1>The connector,<br><em>traced not redrawn</em></h1>
    <p class="standfirst">Twice I tried to redraw this by eye and twice I got it
    wrong. So this one is lifted off your board directly: the artwork is
    upsampled, thresholded, and contour-fitted into vector outlines. The
    shape is the original&rsquo;s, to the pixel it was drawn at.</p>
  </div>
  <div class="tb-meta">
    <div>SHEET<b>01 &mdash; SYMBOL</b></div>
    <div>PALETTE<b>000000 / FF7A00 / F5F5F5</b></div>
    <div>SOURCE<b>OPTION 1 + OPTION 5</b></div>
    <div>DATE<b>{today}</b></div>
  </div>
</div>"""

    p1 = plate(
        "PLATE 01", "The symbol", "vectorised from the board artwork",
        f'<p class="prose">What I had been drawing was a flat, front-on plug. '
        f"The board&rsquo;s connector is nothing of the sort &mdash; it is a "
        f"three-quarter view seen slightly from below, and the &ldquo;wings&rdquo; "
        f"are the flared sides of a ribbed strain-relief boot. That is why "
        f"redrawing it kept missing.</p>"
        f'<div class="frame">{s("spec-drawing.svg")}</div>'
        f'<ul><li><strong>Six contacts, not eight.</strong> That is what the '
        f"board drew. A real plug has eight; say the word and it is a "
        f"one-line change.</li>"
        f"<li><strong>The boot is four ribbed bands</strong>, with the gaps "
        f"between them knocked out rather than painted &mdash; so the mark "
        f"works in one colour on any ground.</li>"
        f"<li><strong>The head sits inside the boot collar</strong>, which is "
        f"what gives the mark its shouldered silhouette.</li>"
        f"<li><strong>The cable comes from the hexagon lockup.</strong> In the "
        f"badge it runs off the edge of the cream circle and is lost against "
        f"the black panel; the hexagon is the one panel where the whole hook "
        f"is visible.</li></ul>",
    )

    p2 = plate(
        "PLATE 02", "Source next to trace", "same scale, same crop",
        f'<p class="prose">Left is Option&nbsp;1 off your board. Right is the '
        f"vector, at the same size. The trace carries the board&rsquo;s own "
        f"proportions rather than my reading of them.</p>"
        f'<div class="pair">'
        f'<div class="opt"><div class="opt-art">'
        f'<img src="{data_uri("ref/source-badge.png")}" alt="the connector as '
        f'drawn on the original board"></div>'
        f'<div class="opt-cap"><span class="tag">Source</span>'
        f"<h3>Your board</h3><p>Option&nbsp;1, classic badge. About 70&nbsp;px "
        f"across in the original file.</p></div></div>"
        f'<div class="opt pick"><div class="opt-art light">{s("mark-2color.svg")}</div>'
        f'<div class="opt-cap"><span class="tag">Trace</span>'
        f"<h3>The vector</h3><p>Contours fitted at 8&times; upsample, so it is "
        f"resolution-free from here on.</p></div></div>"
        f"</div>",
    )

    p3 = plate(
        "PLATE 03", "The three you picked", "same symbol, no redraws",
        f'<div class="frame">{s("lockup-classic-badge.svg")}</div>'
        f'<div class="frame">{s("lockup-horizontal.svg")}</div>'
        f'<div class="frame light">{s("lockup-bell-system.svg")}</div>'
        f'<p class="prose">The Bell System colourway carries the compact version '
        f"of the plug &mdash; no cable. The bar and the SAS monogram need that "
        f"room, and a tighter glyph is closer to how the Bell mark actually "
        f"behaved inside its circle.</p>",
    )

    p4 = plate(
        "PLATE 04", "Circular seal", "for shirts, trucks, stickers",
        f'<div class="frame pure" style="display:flex;justify-content:center">'
        f'<div style="max-width:440px;width:100%">{s("seal-circular.svg")}</div></div>',
    )

    ladder = "".join(
        f'<div class="rung"><div style="width:{px}px">{s(f)}</div>'
        f"<span>{px}px</span></div>"
        for f, px in [("favicon.svg", 128), ("favicon.svg", 32), ("favicon.svg", 16)]
    )
    ladder2 = "".join(
        f'<div class="rung"><div style="width:{px}px">{s(f)}</div>'
        f"<span>{px}px</span></div>"
        for f, px in [
            ("favicon-small.svg", 128),
            ("favicon-small.svg", 32),
            ("favicon-small.svg", 16),
        ]
    )
    p5 = plate(
        "PLATE 05", "Where it breaks", "and what to ship instead",
        f'<p class="prose">The cable is the first thing to fail. Below about '
        f"32&nbsp;px it turns to mush while the shell is still perfectly "
        f"readable, so the small sizes drop it and crop to the plug head. "
        f"Both are generated from the same geometry.</p>"
        f'<div class="frame ladder">{ladder}</div>'
        f'<div class="frame ladder">{ladder2}</div>'
        f'<p class="prose">Top row is the full mark; bottom row is the head-only '
        f"cut. At 16&nbsp;px the difference is the whole argument.</p>",
    )

    swatches = "".join(
        f'<div class="sw"><div class="chip" style="background:{hexv}"></div>'
        f"<div>{hexv}<br>{label}</div></div>"
        for hexv, label in [
            ("#000000", "Black"),
            ("#FF7A00", "Plex&nbsp;Orange"),
            ("#F5F5F5", "Cream"),
        ]
    )
    p6 = plate(
        "PLATE 06", "Specification", None,
        f'<div class="specs">'
        f'<div class="frame"><div class="swatches">{swatches}</div></div>'
        f'<div class="frame"><table>'
        f"<tr><td>TYPEFACE</td><td>Helvetica Neue &mdash; Bold for the name, "
        f"Medium for SOLUTIONS and the tagline</td></tr>"
        f"<tr><td>SYMBOL BOX</td><td>240 &times; 240, mark centred</td></tr>"
        f"<tr><td>CONTACTS</td><td>6, as drawn on the board</td></tr>"
        f"<tr><td>OUTLINE</td><td>19 rings, 389 points, traced at 8&times;</td></tr>"
        f"<tr><td>CLEAR SPACE</td><td>half the shell width on all sides</td></tr>"
        f"<tr><td>MIN SIZE</td><td>32&nbsp;px full mark &middot; 16&nbsp;px "
        f"head&nbsp;only</td></tr>"
        f"</table></div></div>",
    )

    p7 = plate(
        "PLATE 07", "Files", "brand/sas/ on branch claude/sas-ethernet-connector-e4qw3x",
        f'<div class="frame"><table>'
        f"<tr><td>mark-2color</td><td>primary symbol, black shell + orange "
        f"contacts</td></tr>"
        f"<tr><td>mark-mono-black<br>mark-mono-cream</td><td>single colour, "
        f"contacts knocked out &mdash; for embroidery, etching, vinyl</td></tr>"
        f"<tr><td>mark-reverse</td><td>for dark grounds</td></tr>"
        f"<tr><td>mark-head-only</td><td>plug without the cable</td></tr>"
        f"<tr><td>lockup-classic-badge<br>lockup-horizontal<br>"
        f"lockup-bell-system</td><td>full lockups</td></tr>"
        f"<tr><td>seal-circular</td><td>the seal</td></tr>"
        f"<tr><td>favicon<br>favicon-small</td><td>app and browser icons</td></tr>"
        f"<tr><td>png/</td><td>rasterised symbols and icons</td></tr>"
        f"</table></div>"
        f'<p class="prose">The outlines live in <strong>brand/traced_paths.py</strong>, '
        f"regenerated by <strong>brand/trace_source.py</strong> from the board "
        f"image. Every lockup on this sheet pulls those same paths, so the "
        f"connector is defined once. The lockups keep live Helvetica&nbsp;Neue "
        f"text &mdash; convert it to outlines before sending anything to a "
        f"printer.</p>",
    )

    return (
        f"<title>SAS &mdash; connector spec sheet</title>"
        f"<style>{CSS}</style>"
        f'<div class="sheet">{head}{p1}{p2}{p3}{p4}{p5}{p6}{p7}</div>'
    )


if __name__ == "__main__":
    out = os.path.join(HERE, "review.html")
    with open(out, "w") as f:
        f.write(build_page())
    print("wrote brand/review.html")
