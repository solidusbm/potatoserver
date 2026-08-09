// Availability engine.
//
// The whole business risk of putting a one-of-a-kind shop online is selling
// the same chair twice -- once on the floor in Kerrville, once on the website,
// ten seconds apart. Everything here exists to make that not happen, and to
// make the failure mode "customer sees it vanish" rather than "customer pays
// for something we don't have".
//
// Four layers, cheapest first:
//   1. HOLD    -- adding to cart takes an exclusive, expiring lock on the item.
//   2. RECHECK -- checkout re-reads status inside the same transaction as the
//                 order write, so a race loses cleanly instead of overselling.
//   3. SWEEP   -- expired holds are released lazily on read; no cron to babysit.
//   4. RECONCILE -- the sync marks anything the POS says is gone, and anything
//                 it cannot decide becomes a conflict for a human.

import { all, get, run, tx, logEvent, setting } from './db.js';

export const SELLABLE = 'available';
export const HOLD_MINUTES = () => Number(setting('hold_minutes', '45'));

// Statuses that mean "a customer can still buy this".
const OPEN_STATUSES = new Set(['available', 'on_hold']);

/**
 * Release every hold that has timed out. Called at the top of any read that
 * cares about availability, which keeps the system self-healing without a
 * scheduler the shop would have to keep running.
 */
export function sweepHolds() {
  const expired = all(
    `SELECT id, item_id FROM holds
      WHERE released_at IS NULL AND expires_at <= datetime('now')`
  );
  if (!expired.length) return 0;

  tx(() => {
    for (const h of expired) {
      run(`UPDATE holds SET released_at = datetime('now'), reason = 'expired' WHERE id = :id`, { id: h.id });
      // Only fall back to available if nothing else claimed it meanwhile.
      const item = get('SELECT status FROM items WHERE id = :id', { id: h.item_id });
      if (item && item.status === 'on_hold') {
        run(`UPDATE items SET status = 'available', updated_at = datetime('now') WHERE id = :id`, { id: h.item_id });
        logEvent(h.item_id, 'hold_expired', 'cart hold timed out, returned to floor');
      }
    }
  });
  return expired.length;
}

/**
 * Try to take an exclusive hold. Returns { ok, reason }.
 * The partial unique index on holds(item_id) WHERE released_at IS NULL is what
 * actually enforces exclusivity -- two simultaneous carts cannot both win.
 */
export function placeHold(itemId, cartToken, minutes = HOLD_MINUTES()) {
  sweepHolds();
  return tx(() => {
    const item = get('SELECT id, status, title FROM items WHERE id = :id', { id: itemId });
    if (!item) return { ok: false, reason: 'not_found' };

    const existing = get(
      `SELECT id, cart_token FROM holds WHERE item_id = :id AND released_at IS NULL`,
      { id: itemId }
    );
    if (existing) {
      if (existing.cart_token === cartToken) {
        run(
          `UPDATE holds SET expires_at = datetime('now', :offset) WHERE id = :id`,
          { id: existing.id, offset: `+${minutes} minutes` }
        );
        return { ok: true, reason: 'extended' };
      }
      return { ok: false, reason: 'held_by_another' };
    }

    if (item.status !== SELLABLE) return { ok: false, reason: item.status };

    run(
      `INSERT INTO holds (item_id, cart_token, expires_at)
       VALUES (:item_id, :cart_token, datetime('now', :offset))`,
      { item_id: itemId, cart_token: cartToken, offset: `+${minutes} minutes` }
    );
    run(`UPDATE items SET status = 'on_hold', updated_at = datetime('now') WHERE id = :id`, { id: itemId });
    logEvent(itemId, 'hold_placed', `cart ${cartToken.slice(0, 8)} for ${minutes}m`);
    return { ok: true, reason: 'held' };
  });
}

export function releaseHold(itemId, cartToken, reason = 'removed') {
  return tx(() => {
    const h = get(
      `SELECT id FROM holds WHERE item_id = :id AND cart_token = :t AND released_at IS NULL`,
      { id: itemId, t: cartToken }
    );
    if (!h) return false;
    run(`UPDATE holds SET released_at = datetime('now'), reason = :r WHERE id = :id`, { id: h.id, r: reason });
    const item = get('SELECT status FROM items WHERE id = :id', { id: itemId });
    if (item && item.status === 'on_hold') {
      run(`UPDATE items SET status = 'available', updated_at = datetime('now') WHERE id = :id`, { id: itemId });
    }
    logEvent(itemId, 'hold_released', reason);
    return true;
  });
}

export function releaseCart(cartToken, reason = 'cart_cleared') {
  const held = all(
    `SELECT item_id FROM holds WHERE cart_token = :t AND released_at IS NULL`,
    { t: cartToken }
  );
  for (const h of held) releaseHold(h.item_id, cartToken, reason);
  return held.length;
}

/**
 * Mark an item gone. `channel` is 'instore' or 'online'.
 *
 * The in-store path is the one that matters operationally: a staff member on
 * the floor taps "Sold in store" on their phone and the listing disappears
 * before the customer has walked to the register. If an online cart was
 * holding it, we say so loudly so staff can call that customer.
 */
export function markSold(itemId, channel, actor = 'staff', detail = null) {
  return tx(() => {
    const item = get('SELECT id, status, title FROM items WHERE id = :id', { id: itemId });
    if (!item) return { ok: false, reason: 'not_found' };

    if (!OPEN_STATUSES.has(item.status)) {
      // Refusing is not enough. A walk-in is standing at the counter holding
      // this piece, so staff need to know who it belongs to and where it goes
      // -- otherwise they either sell it twice or spend five minutes digging.
      const reservedFor = item.status === 'sold_online'
        ? get(`SELECT o.order_number, o.customer_name, o.phone, o.status AS order_status
                 FROM order_items oi JOIN orders o ON o.id = oi.order_id
                WHERE oi.item_id = :id AND o.status IN ('reserved','paid','ready')
                ORDER BY o.id DESC LIMIT 1`, { id: itemId })
        : null;
      return { ok: false, reason: item.status, item, reservedFor };
    }

    const openHold = get(
      `SELECT h.id, h.cart_token, o.order_number, o.customer_name, o.phone
         FROM holds h
         LEFT JOIN orders o ON o.cart_token = h.cart_token AND o.status NOT IN ('cancelled')
        WHERE h.item_id = :id AND h.released_at IS NULL`,
      { id: itemId }
    );

    const status = channel === 'instore' ? 'sold_instore' : 'sold_online';
    run(`UPDATE items SET status = :s, updated_at = datetime('now') WHERE id = :id`, { s: status, id: itemId });
    if (openHold) {
      run(`UPDATE holds SET released_at = datetime('now'), reason = 'sold_' || :c WHERE id = :h`,
        { h: openHold.id, c: channel });
    }
    logEvent(itemId, status, detail ?? `sold via ${channel}`, actor);

    // A live web order was holding this. That is a real conflict, not a race.
    const collision = openHold && openHold.order_number ? {
      order_number: openHold.order_number,
      customer_name: openHold.customer_name,
      phone: openHold.phone
    } : null;

    return { ok: true, item, collision };
  });
}

export function setStatus(itemId, status, actor = 'staff', detail = null) {
  run(`UPDATE items SET status = :s, updated_at = datetime('now') WHERE id = :id`, { s: status, id: itemId });
  logEvent(itemId, `status_${status}`, detail, actor);
  return get('SELECT * FROM items WHERE id = :id', { id: itemId });
}

// --- reads ---------------------------------------------------------------

const ITEM_SELECT = `
  SELECT i.*,
         d.name  AS dealer_name,
         d.code  AS dealer_code,
         d.split_pct,
         l.name  AS location_name,
         l.slug  AS location_slug,
         l.city  AS location_city
    FROM items i
    LEFT JOIN dealers   d ON d.id = i.dealer_id
    LEFT JOIN locations l ON l.id = i.location_id
`;

export function getItem(id) {
  sweepHolds();
  const item = get(`${ITEM_SELECT} WHERE i.id = :id`, { id });
  return item ? hydrate(item) : null;
}

export function getItemBySku(sku) {
  const item = get(`${ITEM_SELECT} WHERE i.sku = :sku`, { sku });
  return item ? hydrate(item) : null;
}

/**
 * Storefront + admin listing. `opts.admin` widens the status filter; the
 * public site only ever sees available/on_hold items from opted-in dealers.
 */
export function listItems(opts = {}) {
  sweepHolds();
  const where = [];
  const params = {};

  if (!opts.admin) {
    where.push(`i.status IN ('available','on_hold')`);
    where.push(`(d.allow_online IS NULL OR d.allow_online = 1)`);
    where.push(`i.price_cents > 0`);
  } else if (opts.status && opts.status !== 'all') {
    where.push('i.status = :status');
    params.status = opts.status;
  }

  if (opts.location) {
    where.push('l.slug = :location');
    params.location = opts.location;
  }
  if (opts.category) {
    where.push('i.category = :category');
    params.category = opts.category;
  }
  if (opts.dealer) {
    where.push('d.code = :dealer');
    params.dealer = opts.dealer;
  }
  if (opts.featured) where.push('i.featured = 1');
  if (opts.q) {
    where.push(`(i.title LIKE :q OR i.description LIKE :q OR i.sku LIKE :q
                 OR i.category LIKE :q OR i.era LIKE :q OR i.tags_json LIKE :q)`);
    params.q = `%${opts.q}%`;
  }
  if (opts.maxPrice) {
    where.push('COALESCE(i.sale_price_cents, i.price_cents) <= :maxPrice');
    params.maxPrice = Number(opts.maxPrice) * 100;
  }
  if (opts.minPrice) {
    where.push('COALESCE(i.sale_price_cents, i.price_cents) >= :minPrice');
    params.minPrice = Number(opts.minPrice) * 100;
  }
  if (opts.shipEligible) where.push('i.ship_eligible = 1');

  const order = {
    newest: 'i.created_at DESC, i.id DESC',
    price_asc: 'COALESCE(i.sale_price_cents, i.price_cents) ASC',
    price_desc: 'COALESCE(i.sale_price_cents, i.price_cents) DESC',
    title: 'i.title ASC'
  }[opts.sort] || 'i.featured DESC, i.sort_weight DESC, i.created_at DESC, i.id DESC';

  const sql = `${ITEM_SELECT}
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${order}
    LIMIT :limit OFFSET :offset`;

  params.limit = Math.min(Number(opts.limit) || 60, 200);
  params.offset = Number(opts.offset) || 0;

  const rows = all(sql, params).map(hydrate);

  const countSql = `SELECT COUNT(*) AS n FROM items i
      LEFT JOIN dealers d ON d.id = i.dealer_id
      LEFT JOIN locations l ON l.id = i.location_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
  const { limit, offset, ...countParams } = params;
  const total = get(countSql, countParams)?.n ?? 0;

  return { items: rows, total, limit: params.limit, offset: params.offset };
}

export function hydrate(row) {
  const images = safeParse(row.images_json, []);
  return {
    ...row,
    images: images.length ? images : (row.primary_image ? [row.primary_image] : []),
    tags: safeParse(row.tags_json, []),
    effective_price_cents: row.sale_price_cents ?? row.price_cents,
    on_sale: row.sale_price_cents != null && row.sale_price_cents < row.price_cents,
    is_available: row.status === 'available',
    // Furniture is the bulk of an antique mall's value and the bulk of what
    // cannot go in a box. Surface that as a first-class fact, not a footnote.
    pickup_only: !!row.oversized || !row.ship_eligible
  };
}

export function safeParse(raw, fallback) {
  if (raw == null) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

export function categories() {
  return all(
    `SELECT category AS name, COUNT(*) AS n
       FROM items i LEFT JOIN dealers d ON d.id = i.dealer_id
      WHERE i.status IN ('available','on_hold') AND i.category IS NOT NULL
        AND (d.allow_online IS NULL OR d.allow_online = 1)
      GROUP BY category ORDER BY n DESC`
  );
}

export function locations() {
  return all('SELECT * FROM locations WHERE active = 1 ORDER BY id')
    .map(l => ({ ...l, hours: safeParse(l.hours_json, {}) }));
}

export function dealers(opts = {}) {
  const where = opts.includeInactive ? '' : 'WHERE d.active = 1';
  return all(`
    SELECT d.*, l.name AS location_name, l.slug AS location_slug,
           (SELECT COUNT(*) FROM items i WHERE i.dealer_id = d.id AND i.status = 'available') AS available_n,
           (SELECT COUNT(*) FROM items i WHERE i.dealer_id = d.id) AS total_n
      FROM dealers d LEFT JOIN locations l ON l.id = d.location_id
      ${where}
     ORDER BY d.code`);
}

export function itemHistory(itemId, limit = 30) {
  return all(
    `SELECT * FROM item_events WHERE item_id = :id ORDER BY id DESC LIMIT :limit`,
    { id: itemId, limit }
  );
}
