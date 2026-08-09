# East End Vintage Market — what the public record says

Compiled August 2026 from public listings, chamber directories, review sites and local press.
Everything here should be confirmed in the discovery call; a few sources contradicted each other
and several pages were unreachable, which is flagged inline.

---

## The business, corrected

Your brief said "Vintage Market, Kerrville, two locations." Close, but the shape matters for the pitch:

| | |
|---|---|
| **Legal entity** | East End Vintage Market, LLC |
| **Store 1** | **East End Vintage Market** — 1712 Water St, Kerrville, TX 78028 · (830) 955-5882 |
| **Store 2** | **Vintage Comfort** — 402 Seventh St, Comfort, TX 78013 · (830) 995-2846 |
| **Hours (both)** | Tue–Sat 10am–5pm · Sun 12–4pm · Closed Monday |
| **Owners** | Susie Schwethelm and Austin Tonroy |
| **Took over** | January (rebranded from "East End Market" to "East End Vintage Market") |
| **Instagram** | @eastendvintagemarkettx · @_vintagecomforttx |
| **Facebook** | facebook.com/eastendvintagemarkettx · a "Vintage Comfort \| Comfort TX" page |
| **Website** | **None.** This is the opening. |
| **Reviews** | ~4.5 stars, ~52 reviewers; 13 reviews / 29 photos on Yelp |

### The single most important correction

**The second store is not in Kerrville.** Vintage Comfort is in **Comfort, TX** — a different town,
about 18 miles southeast, ~25 minutes down TX-27.

That changes the product. "Local pickup at whichever location the item is at" is not a
nice-to-have detail, it is a routing problem across two towns. A customer who buys a lamp and a
table can easily end up with a two-town errand unless the site handles it explicitly. The
prototype treats this as a first-class feature.

### The second most important correction

**This is a multi-vendor booth mall, not a shop with its own stock.** Local press reports
**about 20 dealers from across the Hill Country** renting booths at the Kerrville store. Vintage
Comfort is described in its own listing as "a dealer-based vintage shop."

That single fact rules out a plain Shopify install. Every sale has to be attributed to a dealer
at a split, because that is how these businesses actually settle up. A generic e-commerce
platform has nowhere to put "booth 14, 90/10 split."

---

## What people say about them

Consistent themes across reviews:

- **The new owners are the story.** Reviewers repeatedly note the transformation since Susie and
  Austin took over — "premier destination shopping experience," friendly staff, better layout.
  They widened the walkways between booths specifically so people can see the pieces.
- **Curation is the differentiator.** "The vibe of the big city stores without paying a lot."
  Balance of high-end and affordable. Tastefully arranged, not overwhelming — which in antique-mall
  terms is high praise.
- **Prices run a little higher than other shops.** Mentioned more than once. Worth knowing: they
  are competing on curation, not price, which is exactly the positioning that survives being online.
- **One complaint about a promised item.** A reviewer mentions poor service around an item they
  were told would be held. Anecdotal, but it points at the operational gap this project closes:
  holds and reservations currently live in someone's memory or a DM thread.

Inventory range: furniture and furnishings for every room, original artwork, jewellery,
knick-knacks, glassware "from many nostalgic eras," vintage clothing.

---

## Geography, and why it is worth money

- **Kerrville** — pop. ~24,000, the commercial hub of the region. The Water St store sits on the
  east end of town, across from the River Trail Cottages.
- **Comfort** — pop. under 3,000, but it punches far above its weight for antiques. High Street is
  a compact strip of 19th-century limestone storefronts with one of the densest concentrations of
  antique dealers in Texas, plus tasting rooms and restaurants. It is right off I-10 at Hwy 27,
  **about 45 minutes from San Antonio**, and it is a well-established day-trip destination.

Vintage Comfort is two blocks off High Street. So its foot traffic is substantially
out-of-towners on a planned antiquing day — people who arrived by car, are already spending, and
who will absolutely buy something online after they get home if there is anywhere to buy it.

There is real competition in Comfort (Comfort Antique Mall on High St, among others), and
essentially none of it sells online either. First mover on a small street is worth something.

---

## What they run on today — unknown, and that is the point

Nothing public reveals their POS or inventory system. That uncertainty is not a gap in the
research; it is the central design constraint, and the prototype is built so the answer does not
change the product. The realistic possibilities, in rough order of likelihood for a two-store
booth mall this size:

1. **Square** — most likely. Free to start, a card reader on the counter, open APIs (no partner
   approval), and inventory webhooks that fire within seconds of a counter sale.
2. **A spreadsheet** — Google Sheets or Excel, one row per piece, maybe one tab per dealer.
   Extremely common at this scale, and the thing every other system can also export to.
3. **A vendor-mall POS** — SimpleConsign (~$159–359/mo), Ricochet (~$199–278/mo plus card fees),
   or AntiqueSoft. These are purpose-built for booth malls: dealer splits, booth rent, consignor
   portals. If they run one, it is the system of record and should stay that way. Their APIs are
   partner-gated, so integration is a phone call plus paperwork, not an afternoon.
4. **Paper tags and a card reader** — entirely plausible, and in some ways the easiest to serve:
   the website simply becomes the system of record.

Ask in the first ten minutes of the meeting. The prototype ships an adapter for each of these,
and switching between them is a setting, not a rebuild.

---

## Sources

- [East End Market — Yelp](https://www.yelp.com/biz/east-end-market-kerrville-2)
- [East End Vintage Market — Kerrville Chamber directory](https://business.kerrvillechamber.biz/list/member/east-end-vintage-market-llc-10429)
- [A treasure trove of antiques at East End Vintage Market — Kerrville Daily Times](https://dailytimes.com/news/a-treasure-trove-of-antiques-at-east-end-vintage-market/article_ae50e7ae-db2b-4536-ae30-4c886a0e6034.html)
- [East End Vintage Market — Kerrville CVB](https://kerrvillecrafted.com/business/east-end-market/)
- [East End Vintage Market — Instagram](https://www.instagram.com/eastendvintagemarkettx/)
- [Vintage Comfort — Instagram](https://www.instagram.com/_vintagecomforttx/)
- [Vintage Comfort — Comfort Area Chamber of Commerce](https://business.comfortchamber.com/member-directory/Details/vintage-comfort-4678168)
- [Where to Shop in Comfort, TX — Visit Comfort](https://www.visitcomforttx.com/shop-in-comfort-texas)
- [Antique Shopping in Comfort: The Best Shops Along High Street — LoneStar Network](https://www.thelonestarnetwork.com/blog/antique-shopping-in-comfort-the-best-shops-along-high-street)
- [Comfort, Texas — Texas Hill Country](https://texashillcountry.com/comfort-texas/)
- [Vendor Mall POS — SimpleConsign](https://www.simpleconsign.com/retail/vendor-malls)
- [Top POS Systems for Antique Malls 2026 — ConnectPOS](https://www.connectpos.com/best-pos-systems-for-antique-malls/)
- [Best POS for consignment stores — Fit Small Business](https://fitsmallbusiness.com/best-pos-system-for-consignment-store/)

### Caveats

- Instagram, Facebook, the Daily Times article, the Kerrville CVB page and several directory
  pages were **blocked by the network from this environment**. Their content here comes from
  search-result summaries, not from reading the pages directly. Confirm owner names, the
  ownership date, and the current dealer count before putting any of it in a proposal.
- "About 20 dealers" refers to the Kerrville store at the time of the article. Vintage Comfort's
  dealer count is not published anywhere I could reach.
- Vintage Comfort appears to have opened recently — recent enough that most directories still
  list only the Kerrville store. Treat it as new, and expect its processes to be unsettled, which
  is an argument for doing this now rather than after they invent a workaround.
