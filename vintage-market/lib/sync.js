// Reconciliation between an upstream source and our catalogue.
//
// THE CENTRAL RULE: the two sides own different columns.
//
//   Upstream (POS / sheet) owns    price, existence, sold-or-not, dealer, booth
//   The website owns               photos, description, tags, category polish,
//                                  featured flags, ship eligibility, sort order
//
// This split is the entire reason the shop does not have to babysit the site.
// A POS record for a chair is "CHAIR OAK 145.00 D14". Nobody is going to type
// three paragraphs of romantic copy and shoot five photos into a POS field.
// They will do it once, here -- and a sync must never wipe it out. So an
// upstream pull can change a price and pull a listing, but it can never blank
// a description or drop the photos.
//
// Everything a sync could not decide alone becomes a row in sync_conflicts.
// The goal is that table stays empty; when it does not, it is a short, honest
// worklist rather than a silent wrong answer.

import { all, get, run, tx, logEvent, setting, setSetting } from './db.js';
import { getAdapter } from './adapters/index.js';
import { safeParse } from './inventory.js';

// Columns an upstream pull is allowed to overwrite.
const UPSTREAM_OWNED = ['price_cents', 'sale_price_cents', 'dealer_id', 'booth', 'location_id'];

// Columns we only ever fill if they are currently empty -- upstream may seed
// them, but staff edits win forever after.
const SEED_ONLY = ['title', 'description', 'category', 'era', 'condition', 'dimensions', 'materials'];

export async function runSync(adapterId, config = {}, { actor = 'system', dryRun = false } = {}) {
  const adapter = getAdapter(adapterId);
  if (!adapter.capabilities.pull) {
    throw new Error(`${adapter.label} has nothing to pull from.`);
  }

  const runInfo = run(
    `INSERT INTO sync_runs (adapter, direction, status) VALUES (:a, 'pull', 'running')`,
    { a: adapterId }
  );
  const runId = Number(runInfo.lastInsertRowid);

  const stats = { created: 0, updated: 0, sold: 0, skipped: 0, conflicts: 0 };
  const notes = [];

  try {
    const { rows, meta } = await adapter.pull(config);

    if (meta?.unmatched_columns?.length) {
      notes.push(`Ignored columns: ${meta.unmatched_columns.join(', ')}`);
    }
    for (const n of meta?.notes ?? []) notes.push(n);
    for (const p of meta?.problems ?? []) {
      stats.skipped++;
      addConflict(runId, null, 'unreadable_row', `Row ${p.row}: ${p.issue}${p.title ? ` (${p.title})` : ''}`);
      stats.conflicts++;
    }

    const seenKeys = new Set();

    for (const row of rows) {
      const result = dryRun
        ? { action: 'dry-run' }
        : upsertRow(adapterId, row, runId, actor);

      if (result.action === 'created') stats.created++;
      else if (result.action === 'updated') stats.updated++;
      else if (result.action === 'sold') stats.sold++;
      else if (result.action === 'conflict') stats.conflicts++;
      else stats.skipped++;

      seenKeys.add(String(row.external_id));
    }

    // Absence handling. A row vanishing from the feed is ambiguous: it might be
    // sold, or the export might just have been filtered. We never auto-delete;
    // we flag, because deleting a dealer's listing by accident is unforgivable
    // and un-deleting is free.
    if (!dryRun && setting('sync_flag_missing', '1') === '1' && rows.length > 0) {
      const missing = all(`
        SELECT id, sku, title, external_id FROM items
         WHERE external_source = :src AND status IN ('available','on_hold')`,
        { src: adapterId }
      ).filter(i => !seenKeys.has(String(i.external_id)));

      for (const m of missing) {
        addConflict(runId, m.id, 'missing_from_feed',
          `"${m.title}" (${m.sku}) is live on the site but absent from this import. Sold, or just filtered out?`);
        stats.conflicts++;
      }
    }

    run(`UPDATE sync_runs SET status = 'ok', finished_at = datetime('now'),
          created_n = :c, updated_n = :u, sold_n = :s, skipped_n = :k, conflict_n = :x, message = :m
         WHERE id = :id`,
      { id: runId, c: stats.created, u: stats.updated, s: stats.sold,
        k: stats.skipped, x: stats.conflicts, m: notes.join(' | ') || null });

    setSetting('last_sync_at', new Date().toISOString());
    setSetting('last_sync_adapter', adapterId);

    return { runId, stats, notes, meta, dryRun };
  } catch (err) {
    run(`UPDATE sync_runs SET status = 'error', finished_at = datetime('now'), message = :m WHERE id = :id`,
      { id: runId, m: String(err.message ?? err) });
    throw err;
  }
}

function upsertRow(adapterId, row, runId, actor) {
  return tx(() => {
    // Match on the upstream id first, then fall back to SKU -- shops re-key
    // their systems more often than you would hope.
    let existing = get(
      `SELECT * FROM items WHERE external_source = :src AND external_id = :eid`,
      { src: adapterId, eid: String(row.external_id) }
    );
    if (!existing && row.sku) {
      existing = get('SELECT * FROM items WHERE sku = :sku', { sku: row.sku });
    }

    const locationId = resolveLocation(row.location_slug);
    const dealerId = resolveDealer(row.dealer_code, locationId);

    if (!existing) {
      if (row.status !== 'available') return { action: 'skipped' };
      if (!locationId) {
        addConflict(runId, null, 'unknown_location',
          `"${row.title}" (${row.sku}) has no recognisable store -- set a default store for this import.`);
        return { action: 'conflict' };
      }

      const info = run(`
        INSERT INTO items
          (sku, title, description, price_cents, sale_price_cents, category, era, condition,
           dimensions, materials, dealer_id, location_id, booth, status,
           primary_image, images_json, tags_json, ship_eligible, oversized,
           external_source, external_id, external_rev, last_synced_at)
        VALUES
          (:sku, :title, :description, :price, :sale_price, :category, :era, :condition,
           :dimensions, :materials, :dealer_id, :location_id, :booth, 'available',
           :primary_image, :images, :tags, :ship, :oversized,
           :src, :eid, :rev, datetime('now'))`,
        {
          sku: row.sku, title: row.title, description: row.description,
          price: row.price_cents, sale_price: row.sale_price_cents,
          category: row.category, era: row.era, condition: row.condition,
          dimensions: row.dimensions, materials: row.materials,
          dealer_id: dealerId, location_id: locationId, booth: row.booth,
          primary_image: row.images?.[0] ?? null,
          images: JSON.stringify(row.images ?? []),
          tags: JSON.stringify(row.tags ?? []),
          ship: row.ship_eligible ?? 0, oversized: row.oversized ?? 0,
          src: adapterId, eid: String(row.external_id), rev: row.rev ?? null
        });
      logEvent(Number(info.lastInsertRowid), 'imported', `from ${adapterId}`, actor);
      return { action: 'created' };
    }

    // Upstream says gone.
    if (row.status === 'sold' || row.status === 'pulled') {
      // Check for a customer waiting on it FIRST. Getting this order wrong is
      // how somebody drives to Kerrville for a piece that is already in a
      // stranger's truck.
      const heldByOrder = get(`
        SELECT o.order_number, o.customer_name, o.phone, o.status AS order_status
          FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE oi.item_id = :id AND o.status IN ('reserved','paid','ready')
         ORDER BY o.id DESC LIMIT 1`,
        { id: existing.id });

      if (heldByOrder) {
        // Two readings, and we genuinely cannot tell them apart from a feed:
        // either staff recorded OUR web sale upstream (harmless echo), or a
        // walk-in bought the same piece off the floor (someone must be
        // phoned). Surface it once, worded so staff can settle it in seconds.
        const already = get(
          `SELECT 1 AS x FROM sync_conflicts
            WHERE item_id = :id AND kind = 'sold_both_ways' AND resolved = 0`,
          { id: existing.id });
        if (already) return { action: 'skipped' };   // already asked; do not nag every sync

        addConflict(runId, existing.id, 'sold_both_ways',
          `"${existing.title}" is marked sold in your records, and web order ${heldByOrder.order_number} ` +
          `(${heldByOrder.customer_name}${heldByOrder.phone ? `, ${heldByOrder.phone}` : ''}) is still waiting to collect it. ` +
          `If that entry is just their sale being written up, dismiss this. If someone bought it off the floor, call them.`);
        return { action: 'conflict' };
      }

      // No customer involved -- safe to act without asking.
      if (['sold_online', 'sold_instore', 'pulled'].includes(existing.status)) {
        return { action: 'skipped' };            // already knew
      }

      const newStatus = row.status === 'pulled' ? 'pulled' : 'sold_instore';
      run(`UPDATE items SET status = :s, last_synced_at = datetime('now'), updated_at = datetime('now')
            WHERE id = :id`, { s: newStatus, id: existing.id });
      run(`UPDATE holds SET released_at = datetime('now'), reason = :r
            WHERE item_id = :id AND released_at IS NULL`, { id: existing.id, r: newStatus });
      logEvent(existing.id, newStatus, `${adapterId} sync`, actor);
      return { action: 'sold' };
    }

    // Upstream says still available but we sold it online. We are ahead of the
    // POS, which is normal and self-corrects. Do not resurrect the listing.
    if (['sold_online', 'sold_instore'].includes(existing.status)) {
      return { action: 'skipped' };
    }

    // Ordinary update: upstream-owned columns only.
    const patch = {};
    if (row.price_cents != null && row.price_cents !== existing.price_cents) {
      patch.price_cents = row.price_cents;
    }
    if (row.sale_price_cents !== undefined && row.sale_price_cents !== existing.sale_price_cents) {
      patch.sale_price_cents = row.sale_price_cents;
    }
    if (dealerId && dealerId !== existing.dealer_id) patch.dealer_id = dealerId;
    if (row.booth && row.booth !== existing.booth) patch.booth = row.booth;
    if (locationId && locationId !== existing.location_id) patch.location_id = locationId;

    // Seed-only fields: fill blanks, never overwrite staff writing.
    for (const f of SEED_ONLY) {
      const incoming = row[f === 'price_cents' ? 'price' : f];
      if (incoming != null && incoming !== '' && (existing[f] == null || existing[f] === '')) {
        patch[f] = incoming;
      }
    }

    // Photos: append what upstream has, keep everything staff uploaded. Order
    // is preserved so the hero shot staff chose stays the hero shot.
    if (row.images?.length) {
      const current = safeParse(existing.images_json, []);
      const merged = [...current];
      for (const url of row.images) if (!merged.includes(url)) merged.push(url);
      if (merged.length !== current.length) {
        patch.images_json = JSON.stringify(merged);
        if (!existing.primary_image) patch.primary_image = merged[0];
      }
    }

    if (!Object.keys(patch).length) {
      run(`UPDATE items SET last_synced_at = datetime('now') WHERE id = :id`, { id: existing.id });
      return { action: 'skipped' };
    }

    const sets = Object.keys(patch).map(k => `${k} = :${k}`).join(', ');
    run(`UPDATE items SET ${sets}, external_rev = :rev, last_synced_at = datetime('now'),
          updated_at = datetime('now') WHERE id = :id`,
      { ...patch, rev: row.rev ?? existing.external_rev, id: existing.id });

    if (patch.price_cents != null) {
      logEvent(existing.id, 'price_changed',
        `${fmt(existing.price_cents)} -> ${fmt(patch.price_cents)} via ${adapterId}`, actor);
    }
    return { action: 'updated' };
  });
}

const fmt = c => `$${(c / 100).toFixed(2)}`;

function resolveLocation(slug) {
  if (!slug) return null;
  return get('SELECT id FROM locations WHERE slug = :s', { s: slug })?.id ?? null;
}

/** Auto-create dealers we have not seen. A new booth should not block an import. */
function resolveDealer(code, locationId) {
  if (!code) return null;
  const trimmed = String(code).trim();
  const found = get('SELECT id FROM dealers WHERE code = :c COLLATE NOCASE', { c: trimmed });
  if (found) return found.id;
  const info = run(
    `INSERT INTO dealers (code, name, location_id, notes)
     VALUES (:c, :n, :loc, 'auto-created by import -- confirm split and contact details')`,
    { c: trimmed, n: `Dealer ${trimmed}`, loc: locationId }
  );
  return Number(info.lastInsertRowid);
}

function addConflict(runId, itemId, kind, detail) {
  run(`INSERT INTO sync_conflicts (sync_run_id, item_id, kind, detail) VALUES (:r, :i, :k, :d)`,
    { r: runId, i: itemId, k: kind, d: detail });
}

// --- conflict queue ------------------------------------------------------

export function openConflicts() {
  return all(`
    SELECT c.*, i.title, i.sku, i.status AS item_status, i.primary_image, s.adapter
      FROM sync_conflicts c
      LEFT JOIN items i ON i.id = c.item_id
      LEFT JOIN sync_runs s ON s.id = c.sync_run_id
     WHERE c.resolved = 0
     ORDER BY c.created_at DESC`);
}

/** action: 'keep_listed' | 'mark_sold' | 'pull' | 'dismiss' */
export function resolveConflict(id, action, actor = 'staff') {
  const c = get('SELECT * FROM sync_conflicts WHERE id = :id', { id });
  if (!c) return null;

  if (c.item_id) {
    if (action === 'mark_sold') {
      run(`UPDATE items SET status = 'sold_instore', updated_at = datetime('now') WHERE id = :id`, { id: c.item_id });
      logEvent(c.item_id, 'sold_instore', 'resolved sync conflict', actor);
    } else if (action === 'pull') {
      run(`UPDATE items SET status = 'pulled', updated_at = datetime('now') WHERE id = :id`, { id: c.item_id });
      logEvent(c.item_id, 'pulled', 'resolved sync conflict', actor);
    } else if (action === 'keep_listed') {
      run(`UPDATE items SET status = 'available', updated_at = datetime('now') WHERE id = :id`, { id: c.item_id });
      logEvent(c.item_id, 'kept_listed', 'resolved sync conflict', actor);
    }
  }

  run(`UPDATE sync_conflicts SET resolved = 1, resolution = :a WHERE id = :id`, { id, a: `${action} by ${actor}` });
  return get('SELECT * FROM sync_conflicts WHERE id = :id', { id });
}

export function recentRuns(limit = 15) {
  return all('SELECT * FROM sync_runs ORDER BY id DESC LIMIT :l', { l: limit });
}
