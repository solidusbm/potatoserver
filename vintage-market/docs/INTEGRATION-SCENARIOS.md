# Whatever they run, this plugs into it

The point of this document: you can walk into the meeting without knowing what system they use,
ask one question, and have a real answer ready either way.

---

## The one question to ask

> **"When something sells at the counter, what do you touch?"**

Not "what's your POS" — plenty of owners don't know what that means or answer with the card
reader brand. Ask what physically happens when a customer buys a chair, and the answer sorts
them into one of four buckets immediately.

| Their answer | Bucket | What we do |
|---|---|---|
| "I ring it up on the iPad / Square" | **Square** | Webhook integration. Two to three days. |
| "I write it on the sheet / spreadsheet" | **Spreadsheet** | CSV or published-Sheet sync. Live in an afternoon. |
| "It goes in [SimpleConsign / Ricochet / the dealer system]" | **Vendor-mall POS** | Their POS stays the boss. One to two weeks, gated on vendor API access. |
| "I tear the tag off and put it in the drawer" | **Nothing yet** | The website becomes the system of record. Nothing to integrate. |

---

## The architecture that makes this true

Every source is reduced to the same row shape before it touches the database. Adapters live in
`lib/adapters/`, all implementing one interface:

```
pull(config)      -> { rows: NormalizedItem[], meta }
pushSold(...)     -> tell the source a web sale happened   (optional)
capabilities      -> what it can honestly do, so the UI degrades instead of lying
```

Swapping sources is a setting in the admin, not a rebuild. Items keep an `external_source` and
`external_id`, so two sources can even coexist during a migration — a shop can start on
spreadsheets and move to Square later without re-keying a single piece.

### The rule that makes it low-maintenance

**The two sides own different columns.**

| The POS / spreadsheet owns | The website owns |
|---|---|
| Price | Photographs |
| Whether it exists | Description and copy |
| Whether it's sold | Tags, category polish |
| Dealer and booth | Featured / curation order |
| | Ship-eligible, shipping cost |

This is the whole reason staff don't have to babysit it. Nobody is going to type three paragraphs
of romantic copy and shoot five photographs into a POS field — they'll do it once, in the
website. So **a sync can change a price and pull a listing, but it can never blank a description
or drop a photo.** Enforced in `lib/sync.js`, and there is a test that fails if anyone breaks it.

---

## Scenario 1 — Square

**Likelihood: highest.** Free to start, open APIs, and it is what a Hill Country shop with a card
reader already has.

| | |
|---|---|
| Sync direction | Two-way |
| Latency | Seconds |
| Effort | 2–3 days |

Mapping:

- Square ITEM → our item (one variation, quantity tracked)
- Square location → our store
- Square custom attributes → dealer code + booth number
- **Inventory count hits 0 → we pull the listing immediately**

The important part is the **webhook**, not the poll. `inventory.count.updated` fires within
seconds of a counter sale, which closes the double-sell window from "next hourly sync" down to
"before the customer finishes signing."

We also push web sales *back* into Square (`INVENTORY_WRITE`), so counter staff can't re-sell
something the website already sold. Without that the integration is one-way and the floor becomes
the stale side.

**What to confirm in discovery:** whether dealer and booth are recorded anywhere in Square today.
If not, that is a small data-entry project — and worth doing regardless, because it is what makes
their monthly dealer settlement automatic.

**Risk:** if they use one Square account across both stores without location separation, we need
to fix that first. It's a Square-side setting, not a code change.

---

## Scenario 2 — Spreadsheet (Google Sheets or CSV)

**Likelihood: high, and it's the universal fallback.** Even shops on a POS can export a CSV.

| | |
|---|---|
| Sync direction | One-way in |
| Latency | Scheduled — hourly, or on demand |
| Effort | Live in an afternoon |

Two modes:

1. **Drop a CSV** into the admin whenever they like. Drag, drop, import.
2. **Publish the Google Sheet to the web** once (File → Share → Publish to web → CSV) and the
   site re-reads it on a schedule. No API keys, no Google Cloud project, no OAuth consent screen.

**We do not make them reformat their sheet.** Column names are matched fuzzily — `Item`,
`item name`, `PRICE`, `Booth #`, `Condition ` (with the trailing space) all land where they
should. Making a shop restructure their spreadsheet to match our schema is how integrations die
in month two.

The parser is deliberately lenient about the things real antique sheets contain:

- **Inch marks.** `26"H x 20" dia` parses correctly whether the field is quoted, unquoted, or
  quoted with undoubled quotes. A strict CSV parser mangles that row and silently drops the piece.
- **Prices as text.** `$1,250.00` → 125000 cents.
- **Store names in any form.** "East End", "kerrville", "Comfort", "VC" all route correctly.
- **Rows with no readable price** are *reported*, not silently skipped.

**The gotcha, handled:** if the sheet has no ID or tag column, we key each row on a hash of
title + dealer + booth rather than on row number. Keying on row position would mean that
inserting one row at the top silently re-maps every item below it — rewriting prices onto the
wrong pieces. The admin tells them adding a tag column would make re-imports exact.

---

## Scenario 3 — Vendor-mall POS (SimpleConsign / Ricochet / AntiqueSoft)

**Likelihood: moderate.** These are built precisely for what they are.

| | |
|---|---|
| Sync direction | Two-way |
| Latency | Poll, 5–15 minutes |
| Effort | 1–2 weeks, **gated on the vendor issuing API credentials** |

If they already run one, **it owns inventory, dealer splits and payouts, and it should keep
owning them.** The website becomes a read-mostly window onto it, plus the photography and copy
the POS has nowhere to store. Recording web sales back into the POS means dealers get paid on the
normal settlement run — no separate web-sales spreadsheet to reconcile at month end.

**Be honest in the meeting:** this adapter is an interface stub, not a working integration. Their
APIs are partner-gated — you request access, sign something, and wait. That is a phone call and
some paperwork, not an afternoon. Use the spreadsheet adapter (every one of these exports CSV) to
go live in week one, then swap the source over when credentials land. Nothing else in the
application changes.

**The upside to lead with:** these systems already hold the dealer split and booth number — the
two fields a generic e-commerce platform has nowhere to put.

---

## Scenario 4 — No system at all

**Likelihood: real, and honestly the cleanest.**

| | |
|---|---|
| Sync direction | None needed |
| Latency | Instant — there is no second system to disagree with |
| Effort | Nothing to set up |

Staff list from their phone standing in the booth: photo, title, price, store, booth. Live in
under a minute. One tap marks it sold at the register. The site is the truth, so it is never
stale.

Don't undersell this as a fallback. **Zero-lag inventory is a genuine advantage** — no sync
window means no double-sell window. And if they adopt a POS in two years, the sync layers on top
without re-keying anything.

---

## What happens when the two sides disagree

They will. A piece sells on the floor while it is in someone's cart. A dealer pulls a booth
without telling anyone. An export gets filtered wrong.

The system's rule: **never guess destructively, and never nag.**

| Situation | What happens |
|---|---|
| POS says sold, nobody is waiting on it | Pulled from the site silently. No human involved. |
| POS says sold, **a web customer is waiting** | Flagged with the customer's name and phone number. Once — not on every sync. |
| Item vanished from the feed entirely | Flagged, **never auto-deleted.** A filtered export must not wipe the floor. |
| We sold it online, POS hasn't caught up | Ignored. We're ahead; it self-corrects. |
| Unknown dealer code appears | Dealer auto-created and flagged to confirm the split. An import never blocks on it. |

Every one of these has a test. The design goal is that the conflicts queue is almost always
empty — and when it isn't, it's a short worklist with a phone number on it rather than a silent
wrong answer.

---

## Payments — worth arguing for

Default is **reserve online, pay at the counter.**

For one-of-a-kind stock this is genuinely better than taking cards up front:

- Nothing to refund when a piece sells twice. That failure mode goes from "awkward refund and a
  bad review" to "sorry, it went this morning."
- No PCI surface, no chargeback exposure, no payment processor onboarding to block launch.
- It gets people **into the shop**, where the average antique customer buys a second thing.
- It fits how the business already works: they already hold pieces for people.

Card-on-checkout is a settings toggle (`payment_mode`) with Stripe or Square Checkout dropped in
behind it. Recommend starting with reserve-and-pay, and adding cards later once shipping volume
justifies it — shipping is the one case where you really do want the money up front.
