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
    <h1>Wings off,<br><em>cable running</em></h1>
    <p class="standfirst">The traced plug with the flared collar clipped back to
    the boot, eight contacts instead of six, and a cable with room to move.
    Then the part worth arguing about: letting that cable keep going and
    draw the ring itself.</p>
  </div>
  <div class="tb-meta">
    <div>SHEET<b>01 &mdash; SYMBOL</b></div>
    <div>PALETTE<b>000000 / FF7A00 / F5F5F5</b></div>
    <div>SOURCE<b>OPTION 1 + OPTION 5</b></div>
    <div>DATE<b>{today}</b></div>
  </div>
</div>"""

    p1 = plate(
        "PLATE 01", "The symbol", "four changes from the trace",
        f'<div class="frame">{s("spec-drawing.svg")}</div>'
        f'<ul><li><strong>Wings gone.</strong> The flared collar is clipped '
        f"back to the width of the ribbed bands, so the head now sits on a "
        f"plain boot. The board&rsquo;s own boot silhouette is kept.</li>"
        f"<li><strong>Eight contacts.</strong> The traced slots were thrown "
        f"away and regenerated across the same window, keeping the board's "
        f"slot-to-gap ratio. The count is a parameter &mdash; six, eight, "
        f"ten all work.</li>"
        f"<li><strong>Longer cable.</strong> Authored as a stroke rather than "
        f"traced, at the thickness measured off the original, so its length "
        f"is a single number.</li>"
        f"<li><strong>Still traced where it counts.</strong> The head and the "
        f"ribbed boot are the board&rsquo;s own outlines, untouched.</li></ul>",
    )

    p2 = plate(
        "PLATE 02", "The cable draws the ring", "the idea you asked to see",
        f'<p class="prose">The cable leaves the boot, falls, and keeps going '
        f"until it has drawn the circle the mark sits in. One stroke, one "
        f"gesture &mdash; the enclosure is not a ring the plug was dropped "
        f"into, it is the cable itself.</p>"
        f'<div class="pair">'
        f'<div class="opt pick"><div class="opt-art">{s("mark-cable-ring.svg")}</div>'
        f'<div class="opt-cap"><span class="tag">Primary</span>'
        f"<h3>Orange cable, cream plug</h3><p>The plug hangs at the top of the "
        f"ring rather than floating inside it, which is what keeps the cable "
        f"running forward the whole way.</p></div></div>"
        f'<div class="opt"><div class="opt-art light">{s("mark-cable-ring-light.svg")}</div>'
        f'<div class="opt-cap"><span class="tag">On light</span>'
        f"<h3>Same mark, cream ground</h3><p>Black plug, orange cable. This is "
        f"the one for letterhead and vehicle livery.</p></div></div>"
        f"</div>"
        f'<div class="frame">{s("lockup-cable-ring.svg")}</div>'
        f'<p class="prose">The join is tangential, which is the whole trick. '
        f"Going anticlockwise, a circle&rsquo;s tangent only points down-and-left "
        f"in the upper-left quadrant &mdash; so that is where the cable meets "
        f"it, already travelling the way the ring travels. Meet it anywhere "
        f"else and the lead-in kinks or doubles back. The tail stops short of "
        f"the join so it reads as a cable end, not a closed circle.</p>",
    )

    p3b = plate(
        "PLATE 03", "Source next to trace", "same scale, same crop",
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
        f"<tr><td>CONTACTS</td><td>8, evenly spaced across the traced window</td></tr>"
        f"<tr><td>OUTLINE</td><td>8 rings traced at 8&times;, wings clipped</td></tr>"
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
        f"<tr><td>mark-cable-ring<br>-light &middot; -mono</td><td>the cable drawing its own ring</td></tr>"
        f"<tr><td>lockup-cable-ring</td><td>ring mark + wordmark</td></tr>"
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
        f'<div class="sheet">{head}{p1}{p2}{p3b}{p3}{p4}{p5}{p6}{p7}</div>'
    )


if __name__ == "__main__":
    out = os.path.join(HERE, "review.html")
    with open(out, "w") as f:
        f.write(build_page())
    print("wrote brand/review.html")
