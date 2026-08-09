-- East End Vintage Market / Vintage Comfort -- prototype schema
--
-- Design notes that drive everything below:
--
--  1. Inventory is one-of-a-kind. Every item is qty 1. The hard problem is not
--     "e-commerce", it is "this sold off the floor 40 seconds ago and the site
--     does not know yet". Hence `items.status` + `holds` + `item_events`.
--  2. Every item physically lives at ONE location, in ONE dealer's booth.
--     Pickup therefore has to be item-scoped, not order-scoped, and a single
--     cart can legitimately span both stores.
--  3. The shop's real system of record may be a POS, a spreadsheet, or nothing.
--     `items.external_source` / `external_id` let any of those own an item
--     without the rest of the app caring which.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS locations (
  id                  INTEGER PRIMARY KEY,
  slug                TEXT NOT NULL UNIQUE,
  name                TEXT NOT NULL,
  street              TEXT NOT NULL,
  city                TEXT NOT NULL,
  state               TEXT NOT NULL DEFAULT 'TX',
  zip                 TEXT NOT NULL,
  phone               TEXT,
  hours_json          TEXT NOT NULL DEFAULT '{}',
  pickup_instructions TEXT,
  tax_rate            REAL NOT NULL DEFAULT 0.0825,
  lat                 REAL,
  lng                 REAL,
  active              INTEGER NOT NULL DEFAULT 1
);

-- Booth vendors. ~20 of them across the two stores. They are the reason a
-- generic Shopify install does not fit: money has to be attributed per item.
CREATE TABLE IF NOT EXISTS dealers (
  id            INTEGER PRIMARY KEY,
  code          TEXT NOT NULL UNIQUE,        -- booth tag code, e.g. "D14"
  name          TEXT NOT NULL,
  location_id   INTEGER REFERENCES locations(id),
  booth         TEXT,
  split_pct     REAL NOT NULL DEFAULT 90.0,  -- dealer's share of the sale price
  contact_email TEXT,
  contact_phone TEXT,
  allow_online  INTEGER NOT NULL DEFAULT 1,  -- dealer opted in to online selling
  active        INTEGER NOT NULL DEFAULT 1,
  notes         TEXT
);

CREATE TABLE IF NOT EXISTS items (
  id                     INTEGER PRIMARY KEY,
  sku                    TEXT NOT NULL UNIQUE,
  title                  TEXT NOT NULL,
  description            TEXT,
  price_cents            INTEGER NOT NULL,
  sale_price_cents       INTEGER,
  category               TEXT,
  era                    TEXT,
  condition              TEXT,
  dimensions             TEXT,
  materials              TEXT,

  dealer_id              INTEGER REFERENCES dealers(id),
  location_id            INTEGER NOT NULL REFERENCES locations(id),
  booth                  TEXT,

  -- available | on_hold | sold_online | sold_instore | pulled | transferring
  status                 TEXT NOT NULL DEFAULT 'available',

  primary_image          TEXT,
  images_json            TEXT NOT NULL DEFAULT '[]',
  tags_json              TEXT NOT NULL DEFAULT '[]',

  featured               INTEGER NOT NULL DEFAULT 0,
  sort_weight            INTEGER NOT NULL DEFAULT 0,

  ship_eligible          INTEGER NOT NULL DEFAULT 0,
  ship_flat_cents        INTEGER,
  oversized              INTEGER NOT NULL DEFAULT 0,   -- furniture: pickup/delivery only
  local_delivery_eligible INTEGER NOT NULL DEFAULT 0,

  -- Provenance of the record itself, so a sync knows what it may overwrite.
  external_source        TEXT,   -- 'square' | 'sheet' | 'simpleconsign' | 'manual' ...
  external_id            TEXT,
  external_rev           TEXT,
  last_synced_at         TEXT,

  created_at             TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at             TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_items_status   ON items(status);
CREATE INDEX IF NOT EXISTS idx_items_location ON items(location_id);
CREATE INDEX IF NOT EXISTS idx_items_dealer   ON items(dealer_id);
CREATE INDEX IF NOT EXISTS idx_items_external ON items(external_source, external_id);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);

-- Append-only audit trail. When a dealer asks "what happened to my chair",
-- this is the answer, and it is also how we prove the site did not oversell.
CREATE TABLE IF NOT EXISTS item_events (
  id         INTEGER PRIMARY KEY,
  item_id    INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  event      TEXT NOT NULL,
  detail     TEXT,
  actor      TEXT NOT NULL DEFAULT 'system',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_item_events_item ON item_events(item_id, id DESC);

-- Soft reservation. A cart holds an item for N minutes; expiry is lazy-swept
-- on every read so there is no cron job to babysit.
CREATE TABLE IF NOT EXISTS holds (
  id          INTEGER PRIMARY KEY,
  item_id     INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  cart_token  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  released_at TEXT,
  reason      TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_holds_active_item
  ON holds(item_id) WHERE released_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_holds_cart ON holds(cart_token);

CREATE TABLE IF NOT EXISTS orders (
  id               INTEGER PRIMARY KEY,
  order_number     TEXT NOT NULL UNIQUE,
  customer_name    TEXT NOT NULL,
  email            TEXT NOT NULL,
  phone            TEXT,

  -- pickup | ship | local_delivery
  fulfillment      TEXT NOT NULL DEFAULT 'pickup',
  ship_address     TEXT,

  subtotal_cents   INTEGER NOT NULL DEFAULT 0,
  shipping_cents   INTEGER NOT NULL DEFAULT 0,
  tax_cents        INTEGER NOT NULL DEFAULT 0,
  total_cents      INTEGER NOT NULL DEFAULT 0,

  -- pending_payment | reserved | paid | ready | completed | cancelled
  status           TEXT NOT NULL DEFAULT 'reserved',
  payment_mode     TEXT NOT NULL DEFAULT 'pay_at_pickup',
  payment_ref      TEXT,

  notes            TEXT,
  staff_notes      TEXT,
  cart_token       TEXT,

  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at          TEXT,
  completed_at     TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at DESC);

-- One row per item. Carries a snapshot of price/dealer/booth so a later edit
-- to the item never rewrites history or a dealer's payout.
CREATE TABLE IF NOT EXISTS order_items (
  id             INTEGER PRIMARY KEY,
  order_id       INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_id        INTEGER NOT NULL REFERENCES items(id),
  title_snapshot TEXT NOT NULL,
  sku_snapshot   TEXT NOT NULL,
  price_cents    INTEGER NOT NULL,
  dealer_id      INTEGER,
  dealer_code    TEXT,
  dealer_split_pct REAL,
  location_id    INTEGER NOT NULL REFERENCES locations(id),
  booth          TEXT,
  -- Per-line fulfillment: the whole point of location-aware pickup.
  -- awaiting | staged | picked_up | shipped | cancelled
  line_status    TEXT NOT NULL DEFAULT 'awaiting',
  staged_at      TEXT,
  released_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_item  ON order_items(item_id);

-- Customer wants everything at one store but the pieces are in two towns.
CREATE TABLE IF NOT EXISTS transfers (
  id               INTEGER PRIMARY KEY,
  item_id          INTEGER NOT NULL REFERENCES items(id),
  order_id         INTEGER REFERENCES orders(id),
  from_location_id INTEGER NOT NULL REFERENCES locations(id),
  to_location_id   INTEGER NOT NULL REFERENCES locations(id),
  -- requested | in_transit | arrived | cancelled
  status           TEXT NOT NULL DEFAULT 'requested',
  requested_by     TEXT,
  notes            TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at     TEXT
);

-- Staff-authored social posts. Generated from an item, edited, then either
-- copied out by hand or pushed by a channel integration.
CREATE TABLE IF NOT EXISTS promo_posts (
  id            INTEGER PRIMARY KEY,
  item_id       INTEGER REFERENCES items(id) ON DELETE SET NULL,
  channel       TEXT NOT NULL,          -- instagram | facebook | both
  caption       TEXT NOT NULL,
  hashtags      TEXT,
  share_url     TEXT,
  -- draft | ready | posted | skipped
  status        TEXT NOT NULL DEFAULT 'draft',
  scheduled_for TEXT,
  posted_at     TEXT,
  created_by    TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_promo_status ON promo_posts(status, created_at DESC);

-- Every inbound/outbound sync leaves a receipt. This is what makes the
-- integration story trustworthy in a sales conversation.
CREATE TABLE IF NOT EXISTS sync_runs (
  id           INTEGER PRIMARY KEY,
  adapter      TEXT NOT NULL,
  direction    TEXT NOT NULL,          -- pull | push
  status       TEXT NOT NULL,          -- running | ok | error
  created_n    INTEGER NOT NULL DEFAULT 0,
  updated_n    INTEGER NOT NULL DEFAULT 0,
  sold_n       INTEGER NOT NULL DEFAULT 0,
  skipped_n    INTEGER NOT NULL DEFAULT 0,
  conflict_n   INTEGER NOT NULL DEFAULT 0,
  message      TEXT,
  started_at   TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at  TEXT
);

-- Anything the sync could not decide on its own lands here for a human.
-- The goal is that this table is almost always empty.
CREATE TABLE IF NOT EXISTS sync_conflicts (
  id          INTEGER PRIMARY KEY,
  sync_run_id INTEGER REFERENCES sync_runs(id) ON DELETE CASCADE,
  item_id     INTEGER REFERENCES items(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  detail      TEXT,
  resolved    INTEGER NOT NULL DEFAULT 0,
  resolution  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_conflicts_open ON sync_conflicts(resolved, created_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Deliberately trivial: a shared PIN per staff member. Real build swaps this
-- for magic-link email auth. Nobody in a two-store antique mall wants to
-- manage passwords.
CREATE TABLE IF NOT EXISTS staff (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  pin         TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'staff',   -- owner | manager | staff
  location_id INTEGER REFERENCES locations(id),
  active      INTEGER NOT NULL DEFAULT 1
);
