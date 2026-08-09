# East End Vintage Market — sales site prototype

A working storefront and staff admin for **East End Vintage Market** (Kerrville, TX) and
**Vintage Comfort** (Comfort, TX), built by PotatoServer as a pitch prototype.

Zero dependencies. Node 22.5+ and nothing else — no `npm install`, no build step, no external
services. It runs on a laptop with the wifi off, and in a container on `sastx.net`.

```bash
node server.js
# storefront   http://localhost:3000/
# staff admin  http://localhost:3000/admin      PIN 1712
```

```bash
npm test          # 29 tests, no dependencies
npm run reset     # wipe and reseed the demo floor
```

---

## What it demonstrates

**The problem this solves is not "they need a website."** It's that a booth mall with 20 dealers
and one-of-a-kind stock in two towns cannot use an off-the-shelf store, because:

- every piece is quantity 1, so the real risk is selling the same chair twice;
- every piece belongs to a dealer at a split, and Shopify has nowhere to put "booth 14, 90/10";
- every piece physically lives in one of two towns 18 miles apart, so pickup is item-scoped;
- and whatever system they use today has to keep working.

### Storefront

- Browse and filter across both stores, by category, price, era, shippability
- Every listing shows **which town it's in** and whether it can ship at all
- Claim a piece → 45-minute exclusive hold, no card required
- **Multi-store carts**: collect from each shop, or have everything shuttled to one counter
- Reserve online, pay at pickup (card-on-checkout is a settings toggle)
- Order lookup, store pages with hours and pickup instructions, dealer directory
- Read-only JSON API at `/api/items` for any other channel

### Staff admin

- **"Something just sold at the counter"** — type a tag number, it's off the site in one action.
  If a web customer was waiting on it, you get their name and phone number instead of a silent
  overwrite.
- List a piece from a phone standing in the booth — live in under a minute
- **Pick list** ordered by booth, per store, printable — walk the floor once
- Orders with per-line fulfillment; the order closes itself when the last line is collected
- **Store-to-store transfers** with a status flow, and the item's location follows it
- **Promote**: five caption angles per piece, location-aware hashtags, a tracked share link, and
  a 1080×1920 story card — all linking to a page that can take the order
- **Import & reconcile** with a conflict queue that names the customer to call
- Dealer roster and payout report, split by the rate snapshotted at sale time
- Settings: hold duration, tax, fees, payment mode

---

## Design decisions worth defending in the meeting

**Four layers against double-selling.** Adding to cart takes an exclusive expiring lock
(enforced by a partial unique index, so two carts physically cannot both win). Checkout re-reads
availability *inside* the same transaction that writes the order, so a floor sale landing
mid-checkout loses cleanly instead of overselling. Expired holds are swept lazily on read, so
there's no cron job for anyone to keep alive. And the sync reconciles anything the first three
missed.

**The two sides own different columns.** A POS or spreadsheet owns price, existence, sold-or-not,
dealer and booth. The website owns photographs, description, tags, curation and shipping rules. A
sync can change a price and pull a listing but can *never* blank a description or drop a photo —
that's what makes it low-maintenance, and there's a test that fails if anyone breaks it.

**Never guess destructively.** An item that vanishes from an import is flagged, never deleted —
a filtered export must not wipe the floor. Unknown dealer codes auto-create rather than blocking
the import. Ambiguous conflicts surface once, with a phone number, not on every sync.

**Reserve-and-pay-at-pickup by default.** Nothing to refund when a piece sells twice, no PCI
surface, and it gets people into the shop where they buy a second thing.

**Pickup is item-scoped, not order-scoped.** A cart spanning both towns is normal and handled
explicitly. Pieces being shuttled show under the store the customer chose, flagged in transit —
never under the town they're sitting in tonight.

---

## Layout

```
server.js               HTTP server, routing, admin auth
lib/
  schema.sql            the data model, with the reasoning in comments
  db.js                 node:sqlite wrapper
  inventory.js          availability engine — holds, sweeps, status transitions
  orders.js             cart, checkout, multi-store pickup, transfers, payouts
  sync.js               reconciliation + conflict queue
  promo.js              caption generation, hashtags, share links, story cards
  seed.js               demo floor: 2 stores, 22 dealers, 55 pieces
  placeholder.js        generated stand-in imagery
  adapters/
    util.js             shared normalisation
    sheet.js            CSV / Google Sheets  (live)
    manual.js           site is the source of truth  (live)
    square.js           Square Catalog + Inventory  (real code, needs a token)
    simpleconsign.js    vendor-mall POS  (interface stub — vendor API is gated)
  views/                server-rendered HTML
public/app.css          all styling; system fonts, no external requests
test/run.js             29 tests
docs/                   research, integration scenarios
```

---

## Deploying to the sastx.net Docker host

```bash
docker compose up -d --build
```

Then point the reverse proxy at `127.0.0.1:3210`.

Before showing it to anyone:

| Env var | Why |
|---|---|
| `BASE_URL` | Set to the real public URL. Every share link, caption and QR code uses it — without it staff paste `localhost` into Instagram. |
| `ADMIN_PIN` | **Change it.** The demo is on a public host. |
| `HIDE_PIN_HINT=1` | Stops the login screen printing the PIN, once the client has it. |
| `FORCE_SECURE_COOKIES=1` | Correct behind TLS termination. |

The app reads `X-Forwarded-Proto` and `X-Forwarded-Host`, so links come out as real `https://`
URLs behind the proxy. `/healthz` is wired to the container healthcheck.

The SQLite database and uploaded photos live on the `vintage-data` volume — back that up and the
whole demo state travels with it. Everything else in the image is disposable.

### Before the pitch

The seeded inventory is invented and the photography is generated placeholder art. **Pull a dozen
real photos from their Instagram and drop them in `public/uploads/`**, then reference them in the
admin as `/uploads/name.jpg`. A demo showing *their* pieces lands very differently from one
showing abstract shapes — and "Reset demo data" in Settings puts the sample floor back if you
need it.

---

## Screenshots

Captured from the running prototype; see `docs/screenshots/`.

| | |
|---|---|
| `home.jpg` | Storefront — every listing labelled with its town |
| `item.jpg` | Item page — "where it is right now", pickup vs shipping |
| `checkout.jpg` | A cart spanning both shops: collect from each, or consolidate |
| `dashboard.jpg` | Staff admin — "something just sold at the counter" first |
| `picklist.jpg` | Printable pull sheet, grouped by store, ordered by booth |
| `promo.jpg` | Caption composer — five angles, hashtags, tracked share link |
| `sync.jpg` | Inventory sources, CSV import, conflict queue |
| `phone.jpg` | The admin on a phone, for use standing in a booth |
