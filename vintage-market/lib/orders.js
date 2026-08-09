// Cart, checkout and fulfillment.
//
// The location-aware part: a cart can hold a lamp in Kerrville and a table in
// Comfort, 18 miles apart. We never silently pretend they are in one place.
// The customer gets an explicit choice -- pick up at each store, or ask us to
// shuttle one piece to the other store on the next run.

import { all, get, run, tx, logEvent, setting } from './db.js';
import { getItem, placeHold, releaseHold, releaseCart, hydrate, sweepHolds } from './inventory.js';
import { randomUUID } from 'node:crypto';

export const newCartToken = () => randomUUID();

// --- cart ----------------------------------------------------------------

/**
 * Cart state is derived from live holds, not from a client-side blob. If a
 * hold expired or staff sold the piece off the floor, the cart reflects that
 * on the very next page load -- including a plain-language reason.
 */
export function getCart(cartToken) {
  sweepHolds();
  const rows = all(`
    SELECT i.*, d.name AS dealer_name, d.code AS dealer_code, d.split_pct,
           l.name AS location_name, l.slug AS location_slug, l.city AS location_city,
           h.expires_at
      FROM holds h
      JOIN items i     ON i.id = h.item_id
      LEFT JOIN dealers d ON d.id = i.dealer_id
      LEFT JOIN locations l ON l.id = i.location_id
     WHERE h.cart_token = :t AND h.released_at IS NULL
     ORDER BY h.id`, { t: cartToken });

  const lines = rows.map(hydrate);

  // Anything that was in this cart but is no longer holdable -- so the UI can
  // say "the oak dresser sold in store" instead of just quietly dropping it.
  const lost = all(`
    SELECT i.title, i.sku, h.reason, i.status
      FROM holds h JOIN items i ON i.id = h.item_id
     WHERE h.cart_token = :t
       AND h.released_at IS NOT NULL
       AND h.reason IN ('expired','sold_instore','sold_online','pulled')
     ORDER BY h.released_at DESC LIMIT 5`, { t: cartToken });

  return { token: cartToken, lines, lost, ...totals(lines) };
}

export function addToCart(cartToken, itemId) {
  const item = getItem(itemId);
  if (!item) return { ok: false, reason: 'not_found', message: 'That piece is no longer listed.' };

  const res = placeHold(itemId, cartToken);
  if (!res.ok) {
    return { ok: false, reason: res.reason, message: unavailableMessage(res.reason, item) };
  }
  return { ok: true, cart: getCart(cartToken) };
}

export function removeFromCart(cartToken, itemId) {
  releaseHold(itemId, cartToken, 'removed');
  return getCart(cartToken);
}

function unavailableMessage(reason, item) {
  switch (reason) {
    case 'held_by_another':
      return `Someone else has "${item.title}" in their cart right now. Holds expire after ${setting('hold_minutes', '45')} minutes -- check back shortly.`;
    case 'sold_instore':
      return `"${item.title}" just sold in the shop. One-of-a-kind means first come, first served.`;
    case 'sold_online':
      return `"${item.title}" has already been claimed online.`;
    case 'pulled':
      return `"${item.title}" was pulled from the floor by its dealer.`;
    default:
      return `"${item.title}" is not available right now.`;
  }
}

/**
 * Group cart lines by the store they physically sit in. This drives the whole
 * checkout UI: one pickup block per store, each with its own address and hours.
 */
export function groupByLocation(lines) {
  const map = new Map();
  for (const line of lines) {
    const key = line.location_id;
    if (!map.has(key)) {
      map.set(key, {
        location_id: key,
        location_name: line.location_name,
        location_slug: line.location_slug,
        city: line.location_city,
        lines: [],
        subtotal_cents: 0
      });
    }
    const g = map.get(key);
    g.lines.push(line);
    g.subtotal_cents += line.effective_price_cents;
  }
  return [...map.values()];
}

export function totals(lines, fulfillment = 'pickup', consolidateTo = null) {
  const subtotal_cents = lines.reduce((s, l) => s + l.effective_price_cents, 0);
  const groups = groupByLocation(lines);

  let shipping_cents = 0;
  if (fulfillment === 'ship') {
    shipping_cents = lines.reduce((s, l) => s + (l.ship_flat_cents ?? 0), 0);
  } else if (fulfillment === 'local_delivery') {
    shipping_cents = Number(setting('local_delivery_fee_cents', '4500'));
  } else if (consolidateTo) {
    // Shuttling a piece between stores is real labour. Charge for it, or set
    // this to 0 in settings and use it as a goodwill gesture.
    const moving = lines.filter(l => l.location_id !== Number(consolidateTo)).length;
    shipping_cents = moving * Number(setting('transfer_fee_cents', '0'));
  }

  const taxRate = Number(setting('tax_rate', '0.0825'));
  const tax_cents = Math.round((subtotal_cents + shipping_cents) * taxRate);

  return {
    subtotal_cents,
    shipping_cents,
    tax_cents,
    total_cents: subtotal_cents + shipping_cents + tax_cents,
    groups,
    multi_location: groups.length > 1
  };
}

// --- checkout ------------------------------------------------------------

export class CheckoutError extends Error {
  constructor(message, conflicts = []) {
    super(message);
    this.conflicts = conflicts;
  }
}

/**
 * Convert a cart into an order.
 *
 * Everything -- the availability recheck, the status flip, the order write --
 * happens inside one IMMEDIATE transaction. If a floor sale lands mid-checkout
 * the transaction sees it and we refuse that line rather than taking money for
 * a piece that is already in someone's truck.
 */
export function checkout(cartToken, payload) {
  const {
    customer_name, email, phone,
    fulfillment = 'pickup',
    ship_address = null,
    consolidate_to = null,
    notes = null
  } = payload;

  if (!customer_name?.trim()) throw new CheckoutError('Please add a name for the order.');
  if (!email?.trim()) throw new CheckoutError('Please add an email so we can confirm.');

  sweepHolds();

  return tx(() => {
    const held = all(`
      SELECT i.*, d.code AS dealer_code, d.split_pct, l.name AS location_name, l.slug AS location_slug,
             l.city AS location_city
        FROM holds h
        JOIN items i ON i.id = h.item_id
        LEFT JOIN dealers d ON d.id = i.dealer_id
        LEFT JOIN locations l ON l.id = i.location_id
       WHERE h.cart_token = :t AND h.released_at IS NULL`, { t: cartToken });

    if (!held.length) throw new CheckoutError('Your cart is empty -- holds may have expired.');

    // Layer 2: re-verify inside the transaction.
    const conflicts = [];
    const good = [];
    for (const row of held) {
      if (row.status !== 'on_hold' && row.status !== 'available') {
        conflicts.push({ sku: row.sku, title: row.title, status: row.status });
      } else if (fulfillment === 'ship' && (!row.ship_eligible || row.oversized)) {
        conflicts.push({ sku: row.sku, title: row.title, status: 'pickup_only' });
      } else {
        good.push(hydrate(row));
      }
    }
    if (conflicts.length) {
      throw new CheckoutError(
        conflicts.length === held.length
          ? 'Everything in your cart just became unavailable.'
          : 'Some pieces in your cart are no longer available.',
        conflicts
      );
    }

    const t = totals(good, fulfillment, consolidate_to);
    const order_number = nextOrderNumber();
    const payment_mode = setting('payment_mode', 'pay_at_pickup');

    const info = run(`
      INSERT INTO orders
        (order_number, customer_name, email, phone, fulfillment, ship_address,
         subtotal_cents, shipping_cents, tax_cents, total_cents,
         status, payment_mode, notes, cart_token)
      VALUES
        (:order_number, :customer_name, :email, :phone, :fulfillment, :ship_address,
         :subtotal_cents, :shipping_cents, :tax_cents, :total_cents,
         :status, :payment_mode, :notes, :cart_token)`,
      {
        order_number, customer_name: customer_name.trim(), email: email.trim(), phone,
        fulfillment, ship_address,
        subtotal_cents: t.subtotal_cents, shipping_cents: t.shipping_cents,
        tax_cents: t.tax_cents, total_cents: t.total_cents,
        status: payment_mode === 'pay_at_pickup' ? 'reserved' : 'paid',
        payment_mode, notes, cart_token: cartToken
      });

    const orderId = Number(info.lastInsertRowid);

    for (const line of good) {
      run(`
        INSERT INTO order_items
          (order_id, item_id, title_snapshot, sku_snapshot, price_cents,
           dealer_id, dealer_code, dealer_split_pct, location_id, booth)
        VALUES
          (:order_id, :item_id, :title, :sku, :price, :dealer_id, :dealer_code,
           :split, :location_id, :booth)`,
        {
          order_id: orderId, item_id: line.id, title: line.title, sku: line.sku,
          price: line.effective_price_cents, dealer_id: line.dealer_id,
          dealer_code: line.dealer_code, split: line.split_pct,
          location_id: line.location_id, booth: line.booth
        });

      run(`UPDATE items SET status = 'sold_online', updated_at = datetime('now') WHERE id = :id`, { id: line.id });
      run(`UPDATE holds SET released_at = datetime('now'), reason = 'converted'
            WHERE item_id = :id AND cart_token = :t AND released_at IS NULL`,
        { id: line.id, t: cartToken });
      logEvent(line.id, 'sold_online', `order ${order_number}`, customer_name.trim());

      // Piece is in the wrong town for the pickup store the customer chose.
      if (fulfillment === 'pickup' && consolidate_to && line.location_id !== Number(consolidate_to)) {
        run(`
          INSERT INTO transfers (item_id, order_id, from_location_id, to_location_id, requested_by, notes)
          VALUES (:item, :order, :from, :to, :by, :notes)`,
          {
            item: line.id, order: orderId, from: line.location_id, to: Number(consolidate_to),
            by: 'web order', notes: `consolidating order ${order_number}`
          });
        run(`UPDATE items SET status = 'sold_online' WHERE id = :id`, { id: line.id });
        logEvent(line.id, 'transfer_requested',
          `${line.location_name} -> location ${consolidate_to} for ${order_number}`);
      }
    }

    return getOrder(orderId);
  });
}

function nextOrderNumber() {
  const prefix = setting('order_prefix', 'EEV');
  const row = get(`SELECT COUNT(*) AS n FROM orders`);
  const seq = String((row?.n ?? 0) + 1001);
  return `${prefix}-${seq}`;
}

// --- order reads ---------------------------------------------------------

export function getOrder(id) {
  const order = get('SELECT * FROM orders WHERE id = :id', { id });
  return order ? decorate(order) : null;
}

export function getOrderByNumber(orderNumber) {
  const order = get('SELECT * FROM orders WHERE order_number = :n', { n: orderNumber });
  return order ? decorate(order) : null;
}

function decorate(order) {
  const lines = all(`
    SELECT oi.*, i.primary_image, i.status AS item_status, i.oversized,
           l.name AS location_name, l.slug AS location_slug, l.street, l.city,
           l.zip, l.phone AS location_phone, l.pickup_instructions,
           d.name AS dealer_name
      FROM order_items oi
      JOIN items i ON i.id = oi.item_id
      LEFT JOIN locations l ON l.id = oi.location_id
      LEFT JOIN dealers d ON d.id = oi.dealer_id
     WHERE oi.order_id = :id
     ORDER BY oi.location_id, oi.id`, { id: order.id });

  const transfers = all(`
    SELECT t.*, f.name AS from_name, x.name AS to_name, i.title
      FROM transfers t
      JOIN items i ON i.id = t.item_id
      JOIN locations f ON f.id = t.from_location_id
      JOIN locations x ON x.id = t.to_location_id
     WHERE t.order_id = :id`, { id: order.id });

  // Group pickups by store so the confirmation page reads like directions,
  // not like a database dump.
  //
  // A piece with a pending transfer is listed under the store the customer
  // chose to collect from, not the store it is sitting in tonight -- telling
  // someone to drive to Comfort for a piece we are shuttling to Kerrville is
  // exactly the mistake this whole feature exists to prevent.
  const pending = new Map();
  for (const t of transfers) {
    if (t.status !== 'cancelled' && t.status !== 'arrived') pending.set(t.item_id, t);
  }
  const locById = new Map(
    all(`SELECT id, name, street, city, zip, phone, pickup_instructions FROM locations`)
      .map(l => [l.id, l])
  );

  const pickups = [];
  for (const line of lines) {
    const move = pending.get(line.item_id);
    const destId = move ? move.to_location_id : line.location_id;
    const dest = locById.get(destId) ?? {
      name: line.location_name, street: line.street, city: line.city,
      zip: line.zip, phone: line.location_phone, pickup_instructions: line.pickup_instructions
    };

    let g = pickups.find(p => p.location_id === destId);
    if (!g) {
      g = {
        location_id: destId, name: dest.name, street: dest.street,
        city: dest.city, zip: dest.zip, phone: dest.phone,
        instructions: dest.pickup_instructions, lines: []
      };
      pickups.push(g);
    }
    g.lines.push(move
      ? { ...line, in_transit_from: move.from_name, transfer_status: move.status }
      : line);
  }

  return { ...order, lines, pickups, transfers };
}

export function listOrders({ status = 'open', location = null, limit = 50 } = {}) {
  const where = [];
  const params = { limit };
  if (status === 'open') where.push(`o.status IN ('reserved','paid','ready')`);
  else if (status && status !== 'all') { where.push('o.status = :status'); params.status = status; }
  if (location) {
    where.push(`EXISTS (SELECT 1 FROM order_items oi JOIN locations l ON l.id = oi.location_id
                         WHERE oi.order_id = o.id AND l.slug = :loc)`);
    params.loc = location;
  }
  return all(`
    SELECT o.*,
           (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS n_items,
           -- SQLite will not take a custom separator alongside DISTINCT, so
           -- the de-duplication happens in an inner subquery.
           (SELECT GROUP_CONCAT(name, ', ') FROM (
              SELECT DISTINCT l.name AS name
                FROM order_items oi JOIN locations l ON l.id = oi.location_id
               WHERE oi.order_id = o.id)) AS location_names
      FROM orders o
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY o.created_at DESC LIMIT :limit`, params);
}

export function setOrderStatus(orderId, status, actor = 'staff') {
  const stamps = {
    paid: `, paid_at = datetime('now')`,
    completed: `, completed_at = datetime('now')`
  }[status] || '';
  run(`UPDATE orders SET status = :s, updated_at = datetime('now') ${stamps} WHERE id = :id`,
    { s: status, id: orderId });

  if (status === 'cancelled') {
    // Put every piece back on the floor -- the single most common support
    // action in a reserve-online shop, so it must be one click.
    const lines = all('SELECT item_id FROM order_items WHERE order_id = :id', { id: orderId });
    for (const l of lines) {
      run(`UPDATE items SET status = 'available', updated_at = datetime('now')
            WHERE id = :id AND status = 'sold_online'`, { id: l.item_id });
      logEvent(l.item_id, 'relisted', `order cancelled`, actor);
    }
    run(`UPDATE order_items SET line_status = 'cancelled' WHERE order_id = :id`, { id: orderId });
    run(`UPDATE transfers SET status = 'cancelled' WHERE order_id = :id AND status = 'requested'`, { id: orderId });
  }
  return getOrder(orderId);
}

export function setLineStatus(lineId, lineStatus, actor = 'staff') {
  const stamp = lineStatus === 'staged' ? `, staged_at = datetime('now')` : '';
  run(`UPDATE order_items SET line_status = :s ${stamp} WHERE id = :id`, { s: lineStatus, id: lineId });

  const line = get('SELECT * FROM order_items WHERE id = :id', { id: lineId });
  if (line) logEvent(line.item_id, `line_${lineStatus}`, `order line ${lineId}`, actor);

  // When every line is done the order closes itself; staff never has to
  // remember a second click.
  if (line) {
    const open = get(`SELECT COUNT(*) AS n FROM order_items
                       WHERE order_id = :id AND line_status NOT IN ('picked_up','shipped','cancelled')`,
      { id: line.order_id });
    if ((open?.n ?? 0) === 0) setOrderStatus(line.order_id, 'completed', actor);
  }
  return line;
}

/**
 * The pull sheet: what staff at ONE store actually need to go grab today,
 * ordered by booth so they walk the floor once.
 */
export function pickList(locationSlug) {
  return all(`
    SELECT oi.id AS line_id, oi.title_snapshot, oi.sku_snapshot, oi.booth, oi.line_status,
           oi.price_cents, o.order_number, o.customer_name, o.phone, o.fulfillment,
           o.status AS order_status, o.created_at, d.name AS dealer_name,
           i.primary_image
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN locations l ON l.id = oi.location_id
      JOIN items i ON i.id = oi.item_id
      LEFT JOIN dealers d ON d.id = oi.dealer_id
     WHERE l.slug = :slug
       AND o.status IN ('reserved','paid','ready')
       AND oi.line_status IN ('awaiting','staged')
     ORDER BY oi.line_status, oi.booth, o.created_at`, { slug: locationSlug });
}

export function openTransfers() {
  return all(`
    SELECT t.*, i.title, i.sku, i.primary_image,
           f.name AS from_name, x.name AS to_name, o.order_number, o.customer_name
      FROM transfers t
      JOIN items i ON i.id = t.item_id
      JOIN locations f ON f.id = t.from_location_id
      JOIN locations x ON x.id = t.to_location_id
      LEFT JOIN orders o ON o.id = t.order_id
     WHERE t.status IN ('requested','in_transit')
     ORDER BY t.created_at`);
}

export function setTransferStatus(id, status, actor = 'staff') {
  const stamp = (status === 'arrived' || status === 'cancelled') ? `, completed_at = datetime('now')` : '';
  run(`UPDATE transfers SET status = :s ${stamp} WHERE id = :id`, { s: status, id });
  const t = get('SELECT * FROM transfers WHERE id = :id', { id });
  if (t) {
    if (status === 'arrived') {
      // The piece now physically lives at the other store. Move the record too,
      // otherwise the next pull sheet sends someone to the wrong town.
      run(`UPDATE items SET location_id = :loc, updated_at = datetime('now') WHERE id = :item`,
        { loc: t.to_location_id, item: t.item_id });
      run(`UPDATE order_items SET location_id = :loc WHERE item_id = :item AND order_id = :order`,
        { loc: t.to_location_id, item: t.item_id, order: t.order_id });
    }
    logEvent(t.item_id, `transfer_${status}`, null, actor);
  }
  return t;
}

/**
 * Dealer payout report. Antique malls settle with 20 booth vendors on a fixed
 * day; getting this wrong is how a shop loses dealers.
 */
/**
 * @param includeReserved  In the pay-at-pickup model a reserved order is a
 *   committed sale that has not been paid for yet, so it must NOT be settled
 *   with the dealer. But it also must not be invisible -- staff need to see
 *   what is coming. Callers ask for one column or the other explicitly.
 */
export function dealerPayouts({ from = null, to = null, includeReserved = false } = {}) {
  const where = [includeReserved
    ? `o.status IN ('reserved')`
    : `o.status IN ('paid','ready','completed')`];
  const params = {};
  if (from) { where.push('o.created_at >= :from'); params.from = from; }
  if (to) { where.push('o.created_at <= :to'); params.to = to; }

  return all(`
    SELECT d.code, d.name, d.split_pct, l.name AS location_name,
           COUNT(*) AS items_sold,
           SUM(oi.price_cents) AS gross_cents,
           CAST(ROUND(SUM(oi.price_cents * COALESCE(oi.dealer_split_pct, d.split_pct) / 100.0)) AS INTEGER) AS dealer_cents,
           CAST(ROUND(SUM(oi.price_cents * (100 - COALESCE(oi.dealer_split_pct, d.split_pct)) / 100.0)) AS INTEGER) AS house_cents
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      LEFT JOIN dealers d ON d.id = oi.dealer_id
      LEFT JOIN locations l ON l.id = oi.location_id
     WHERE ${where.join(' AND ')}
     GROUP BY d.id ORDER BY gross_cents DESC`, params);
}
