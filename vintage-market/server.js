#!/usr/bin/env node
// East End Vintage Market — prototype server.
//
// Zero dependencies: node:http + node:sqlite. Runs with `node server.js`, or
// in the Docker image, with nothing to install.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { open, get, all, run, setting, setSetting, logEvent } from './lib/db.js';
import { seed } from './lib/seed.js';
import {
  listItems, getItem, getItemBySku, categories, locations, dealers,
  markSold, setStatus, itemHistory, sweepHolds, safeParse
} from './lib/inventory.js';
import {
  getCart, addToCart, removeFromCart, checkout, CheckoutError, newCartToken,
  getOrder, getOrderByNumber, listOrders, setOrderStatus, setLineStatus,
  pickList, openTransfers, setTransferStatus, dealerPayouts, totals
} from './lib/orders.js';
import { runSync, openConflicts, resolveConflict, recentRuns } from './lib/sync.js';
import { listAdapters, getAdapter } from './lib/adapters/index.js';
import { draftsFor, savePost, listPosts, setPostStatus, suggestions, storyCardSvg } from './lib/promo.js';
import { placeholderSvg } from './lib/placeholder.js';
import * as V from './lib/views/store.js';
import * as A from './lib/views/admin.js';
import { FAVICON } from './lib/views/shell.js';
import {
  json, html, redirect, text, readBody, HttpError, baseUrl,
  parseCookies, setCookie, clearCookie, createSession, getSession, destroySession, pinMatches
} from './lib/http.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC = join(HERE, 'public');

// A single shared PIN in front of the whole admin. The demo is on a public
// host, so an open admin panel would let anyone wipe the floor mid-pitch.
const ADMIN_PIN = process.env.ADMIN_PIN || '1712';
const SHOW_PIN_HINT = process.env.HIDE_PIN_HINT !== '1';

open();
const seeded = seed();
if (!seeded.skipped) console.log(`  seeded ${seeded.items} items across ${seeded.locations} stores`);

// --- tiny router ---------------------------------------------------------

const routes = [];
const on = (method, pattern, handler) => {
  const keys = [];
  const rx = new RegExp('^' + pattern.replace(/:([a-z_]+)/gi, (_, k) => {
    keys.push(k); return '([^/]+)';
  }).replace(/\*/g, '(.*)') + '$');
  routes.push({ method, rx, keys, handler });
};
const GET = (p, h) => on('GET', p, h);
const POST = (p, h) => on('POST', p, h);

// --- request context -----------------------------------------------------

function ctx(req, res) {
  const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
  const cookies = parseCookies(req);
  return {
    req, res, url,
    q: Object.fromEntries(url.searchParams),
    cookies,
    base: baseUrl(req),
    staff: getSession(cookies.vm_admin)
  };
}

/** Cart token lives in a cookie; minted lazily so browsing costs nothing. */
function cartToken(c, { create = false } = {}) {
  let t = c.cookies.vm_cart;
  if (!t && create) {
    t = newCartToken();
    setCookie(c.res, 'vm_cart', t, { maxAge: 60 * 60 * 24 * 7 });
    c.cookies.vm_cart = t;
  }
  return t ?? null;
}

const cartCount = c => {
  const t = c.cookies.vm_cart;
  if (!t) return 0;
  sweepHolds();
  return get(`SELECT COUNT(*) AS n FROM holds WHERE cart_token = :t AND released_at IS NULL`, { t })?.n ?? 0;
};

// Flash messages ride in the query string. Crude, stateless, and it survives a
// container restart — which matters more here than elegance.
const flashFrom = q => q.msg ? { kind: q.kind ?? 'info', message: q.msg } : null;
const withFlash = (path, kind, msg) =>
  `${path}${path.includes('?') ? '&' : '?'}kind=${kind}&msg=${encodeURIComponent(msg)}`;

const requireStaff = c => {
  if (!c.staff) { redirect(c.res, '/admin/login'); return false; }
  return true;
};

const alertCount = () => openConflicts().length;

// =========================================================================
// Storefront
// =========================================================================

GET('/', c => {
  const featured = listItems({ featured: true, limit: 4 }).items;
  const recent = listItems({ sort: 'newest', limit: 8 }).items;
  html(c.res, V.home({
    featured, recent,
    locations: locations(),
    categories: categories().slice(0, 8),
    cartCount: cartCount(c)
  }));
});

GET('/shop', c => {
  const filters = {
    q: c.q.q ?? '', category: c.q.category ?? '', location: c.q.location ?? '',
    dealer: c.q.dealer ?? '', sort: c.q.sort ?? '', ship: c.q.ship ?? '',
    minPrice: c.q.minPrice ?? '', maxPrice: c.q.maxPrice ?? ''
  };
  const result = listItems({
    ...filters,
    shipEligible: !!filters.ship,
    limit: 24,
    offset: Number(c.q.offset) || 0
  });
  html(c.res, V.shop({
    result, filters,
    categories: categories(), locations: locations(),
    cartCount: cartCount(c)
  }));
});

GET('/item/:id', c => {
  const item = getItem(Number(c.params.id));
  if (!item) throw new HttpError(404, 'That piece is no longer listed.');
  const related = listItems({ category: item.category, limit: 5 }).items
    .filter(i => i.id !== item.id).slice(0, 4);
  html(c.res, V.itemPage({ item, related, cartCount: cartCount(c), flash: flashFrom(c.q) }));
});

GET('/cart', c => {
  const t = cartToken(c);
  const cart = t ? getCart(t) : { lines: [], lost: [], groups: [], subtotal_cents: 0 };
  html(c.res, V.cartPage({ cart, locations: locations(), cartCount: cart.lines.length, flash: flashFrom(c.q) }));
});

POST('/cart/add', async c => {
  const body = await readBody(c.req);
  const t = cartToken(c, { create: true });
  const res = addToCart(t, Number(body.item_id));
  if (!res.ok) return redirect(c.res, withFlash(`/item/${body.item_id}`, 'bad', res.message));
  redirect(c.res, '/cart');
});

POST('/cart/remove', async c => {
  const body = await readBody(c.req);
  const t = cartToken(c);
  if (t) removeFromCart(t, Number(body.item_id));
  redirect(c.res, '/cart');
});

GET('/checkout', c => {
  const t = cartToken(c);
  if (!t) return redirect(c.res, '/cart');
  const cart = getCart(t);
  if (!cart.lines.length) return redirect(c.res, '/cart');
  html(c.res, V.checkoutPage({ cart, locations: locations(), cartCount: cart.lines.length, error: null }));
});

POST('/checkout', async c => {
  const body = await readBody(c.req);
  const t = cartToken(c);
  if (!t) return redirect(c.res, '/cart');
  try {
    const order = checkout(t, body);
    clearCookie(c.res, 'vm_cart');
    redirect(c.res, `/order/${order.order_number}?new=1`);
  } catch (err) {
    if (!(err instanceof CheckoutError)) throw err;
    const cart = getCart(t);
    if (!cart.lines.length) return redirect(c.res, withFlash('/cart', 'bad', err.message));
    html(c.res, V.checkoutPage({
      cart, locations: locations(), cartCount: cart.lines.length,
      error: { message: err.message, conflicts: err.conflicts }
    }), 409);
  }
});

GET('/order/:number', c => {
  const order = getOrderByNumber(c.params.number);
  if (!order) throw new HttpError(404, 'We could not find that order number.');
  html(c.res, V.confirmation({ order, cartCount: cartCount(c) }));
});

GET('/order-lookup', c => {
  if (c.q.n) {
    const order = getOrderByNumber(String(c.q.n).trim().toUpperCase());
    if (order) return redirect(c.res, `/order/${order.order_number}`);
    return html(c.res, V.orderLookup({ cartCount: cartCount(c), error: `No order matching “${c.q.n}”.` }));
  }
  html(c.res, V.orderLookup({ cartCount: cartCount(c), error: null }));
});

GET('/visit', c => html(c.res, V.visit({ locations: locations(), cartCount: cartCount(c) })));

GET('/dealers', c => html(c.res, V.dealersPage({
  dealers: dealers().filter(d => d.total_n > 0), cartCount: cartCount(c)
})));

// =========================================================================
// Assets
// =========================================================================

GET('/favicon.svg', c => text(c.res, FAVICON, 200, 'image/svg+xml'));

GET('/img/placeholder/:name', c => {
  const name = decodeURIComponent(c.params.name).replace(/\.svg$/, '');
  const svg = placeholderSvg(name, c.q.c ?? 'Decor', c.q.c ?? '');
  c.res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
  c.res.end(svg);
});

GET('/promo/card/:id', c => {
  const item = getItem(Number(String(c.params.id).replace(/\.svg$/, '')));
  if (!item) throw new HttpError(404, 'Item not found.');
  c.res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
  c.res.end(storyCardSvg(item, { baseUrl: c.base }));
});

GET('/sample-inventory.csv', async c => {
  const body = await readFile(join(HERE, 'data', 'sample-inventory.csv'), 'utf8');
  c.res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="sample-inventory.csv"'
  });
  c.res.end(body);
});

GET('/healthz', c => json(c.res, {
  ok: true,
  items: get('SELECT COUNT(*) AS n FROM items')?.n ?? 0,
  adapter: setting('inventory_adapter', 'manual'),
  uptime_s: Math.round(process.uptime())
}));

// =========================================================================
// JSON API — the same data the site runs on, so any other channel
// (a POS screen, a kiosk, a future app) can read the floor.
// =========================================================================

GET('/api/items', c => {
  const result = listItems({ ...c.q, limit: Number(c.q.limit) || 50, offset: Number(c.q.offset) || 0 });
  json(c.res, {
    total: result.total,
    items: result.items.map(publicItem(c.base))
  });
});

GET('/api/items/:id', c => {
  const item = getItem(Number(c.params.id));
  if (!item) throw new HttpError(404, 'Not found.');
  json(c.res, publicItem(c.base)(item));
});

GET('/api/locations', c => json(c.res, locations()));

const publicItem = base => i => ({
  id: i.id, sku: i.sku, title: i.title, description: i.description,
  price: i.effective_price_cents / 100, on_sale: i.on_sale,
  category: i.category, era: i.era, condition: i.condition, dimensions: i.dimensions,
  status: i.status, available: i.is_available,
  store: { name: i.location_name, city: i.location_city, slug: i.location_slug },
  booth: i.booth, dealer: i.dealer_name,
  pickup_only: i.pickup_only, ship_eligible: !!i.ship_eligible,
  images: i.images.map(u => (u.startsWith('http') ? u : new URL(u, base).toString())),
  url: new URL(`/item/${i.id}`, base).toString()
});

// =========================================================================
// Admin — auth
// =========================================================================

GET('/admin/login', c => {
  if (c.staff) return redirect(c.res, '/admin');
  html(c.res, A.login({
    error: c.q.err ? 'That PIN did not match.' : null,
    hint: SHOW_PIN_HINT ? `Demo PIN: ${ADMIN_PIN}` : null
  }));
});

POST('/admin/login', async c => {
  const body = await readBody(c.req);
  if (!pinMatches(body.pin, ADMIN_PIN)) return redirect(c.res, '/admin/login?err=1');
  const who = get(`SELECT * FROM staff WHERE pin = :p AND active = 1`, { p: String(body.pin) })
    ?? { name: 'Staff', role: 'staff' };
  setCookie(c.res, 'vm_admin', createSession(who), { maxAge: 60 * 60 * 12 });
  redirect(c.res, '/admin');
});

GET('/admin/logout', c => {
  destroySession(c.cookies.vm_admin);
  clearCookie(c.res, 'vm_admin');
  redirect(c.res, '/admin/login');
});

// =========================================================================
// Admin — dashboard
// =========================================================================

GET('/admin', c => {
  if (!requireStaff(c)) return;
  sweepHolds();

  const count = s => get(`SELECT COUNT(*) AS n FROM items WHERE status = :s`, { s })?.n ?? 0;
  const week = get(`
    SELECT COALESCE(SUM(oi.price_cents), 0) AS n
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.status NOT IN ('cancelled') AND o.created_at >= datetime('now', '-7 days')`)?.n ?? 0;

  const pickups = all(`
    SELECT oi.id AS line_id, oi.title_snapshot, oi.sku_snapshot, oi.booth,
           o.id AS order_id, o.order_number, o.customer_name,
           l.name AS location_name, i.primary_image
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN items i ON i.id = oi.item_id
      LEFT JOIN locations l ON l.id = oi.location_id
     WHERE o.status IN ('reserved','paid','ready') AND oi.line_status = 'awaiting'
     ORDER BY o.created_at LIMIT 8`);

  const adapterId = setting('inventory_adapter', 'manual');

  html(c.res, A.dashboard({
    staff: c.staff,
    stats: {
      available: count('available'),
      on_hold: count('on_hold'),
      awaiting: get(`SELECT COUNT(*) AS n FROM order_items oi JOIN orders o ON o.id = oi.order_id
                      WHERE oi.line_status = 'awaiting' AND o.status IN ('reserved','paid','ready')`)?.n ?? 0,
      week_cents: week,
      unpromoted: suggestions(999).length
    },
    conflicts: openConflicts(),
    pickups,
    recentOrders: listOrders({ status: 'all', limit: 8 }),
    transfers: openTransfers(),
    lastSync: setting('last_sync_at'),
    adapterLabel: getAdapter(adapterId).label,
    flash: flashFrom(c.q)
  }));
});

// --- inventory -----------------------------------------------------------

GET('/admin/inventory', c => {
  if (!requireStaff(c)) return;
  const filters = {
    q: c.q.q ?? '', status: c.q.status ?? 'all',
    location: c.q.location ?? '', category: c.q.category ?? ''
  };
  const result = listItems({
    ...filters, admin: true, limit: 40, offset: Number(c.q.offset) || 0
  });
  html(c.res, A.inventory({
    staff: c.staff, result, filters,
    locations: locations(), categories: categories(),
    alerts: alertCount(), flash: flashFrom(c.q)
  }));
});

GET('/admin/inventory/new', c => {
  if (!requireStaff(c)) return;
  html(c.res, A.itemForm({
    staff: c.staff, item: null, dealers: dealers(), locations: locations(),
    alerts: alertCount(), flash: flashFrom(c.q)
  }));
});

POST('/admin/inventory/new', async c => {
  if (!requireStaff(c)) return;
  const body = await readBody(c.req);
  const id = saveItem(null, body, c.staff.name);
  redirect(c.res, withFlash(`/admin/inventory/${id}`, 'ok', 'Listed — it is live on the site now.'));
});

GET('/admin/inventory/:id', c => {
  if (!requireStaff(c)) return;
  const item = getItem(Number(c.params.id));
  if (!item) throw new HttpError(404, 'No such item.');
  html(c.res, A.itemForm({
    staff: c.staff, item, dealers: dealers(), locations: locations(),
    history: itemHistory(item.id), alerts: alertCount(), flash: flashFrom(c.q)
  }));
});

POST('/admin/inventory/:id', async c => {
  if (!requireStaff(c)) return;
  const body = await readBody(c.req);
  saveItem(Number(c.params.id), body, c.staff.name);
  redirect(c.res, withFlash(`/admin/inventory/${c.params.id}`, 'ok', 'Saved.'));
});

function saveItem(id, body, actor) {
  const cents = v => {
    const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, ''));
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  };
  const images = String(body.images ?? '').split('\n').map(s => s.trim()).filter(Boolean);
  const tags = String(body.tags ?? '').split(',').map(s => s.trim()).filter(Boolean);

  const fields = {
    title: String(body.title ?? '').trim(),
    description: body.description || null,
    price_cents: cents(body.price) ?? 0,
    sale_price_cents: body.sale_price ? cents(body.sale_price) : null,
    category: body.category || null,
    era: body.era || null,
    condition: body.condition || null,
    dimensions: body.dimensions || null,
    dealer_id: body.dealer_id ? Number(body.dealer_id) : null,
    location_id: Number(body.location_id),
    booth: body.booth || null,
    primary_image: images[0] ?? null,
    images_json: JSON.stringify(images),
    tags_json: JSON.stringify(tags),
    featured: body.featured ? 1 : 0,
    ship_eligible: body.ship_eligible ? 1 : 0,
    ship_flat_cents: body.ship_flat ? cents(body.ship_flat) : null,
    oversized: body.oversized ? 1 : 0
  };

  if (id) {
    const sets = Object.keys(fields).map(k => `${k} = :${k}`).join(', ');
    run(`UPDATE items SET ${sets}, updated_at = datetime('now') WHERE id = :id`, { ...fields, id });
    logEvent(id, 'edited', 'admin edit', actor);
    return id;
  }

  // Generated tags follow the dealer code so they match the paper tag in the booth.
  const dealerCode = fields.dealer_id
    ? get('SELECT code FROM dealers WHERE id = :id', { id: fields.dealer_id })?.code ?? 'NEW'
    : 'NEW';
  const seq = (get('SELECT COUNT(*) AS n FROM items')?.n ?? 0) + 1;
  const sku = String(body.sku ?? '').trim() || `${dealerCode}-${String(seq).padStart(4, '0')}`;

  const cols = Object.keys(fields);
  const info = run(
    `INSERT INTO items (sku, status, external_source, external_id, ${cols.join(', ')})
     VALUES (:sku, 'available', 'manual', :sku, ${cols.map(k => `:${k}`).join(', ')})`,
    { ...fields, sku }
  );
  const newId = Number(info.lastInsertRowid);
  logEvent(newId, 'created', 'listed from admin', actor);
  return newId;
}

// --- one-tap status actions ---------------------------------------------

POST('/admin/sold', async c => {
  if (!requireStaff(c)) return;
  const body = await readBody(c.req);
  const sku = String(body.sku ?? '').trim();
  const item = getItemBySku(sku);
  if (!item) return redirect(c.res, withFlash('/admin', 'bad', `No piece with tag “${sku}”.`));

  const res = markSold(item.id, 'instore', c.staff.name);
  if (!res.ok) {
    const held = res.reservedFor;
    return redirect(c.res, withFlash('/admin', 'warn', held
      ? `Don't sell it — "${item.title}" is reserved for ${held.customer_name} on order ${held.order_number}${held.phone ? ` (${held.phone})` : ''}. It should be behind the counter.`
      : `${item.title} was already ${String(res.reason).replace('_', ' ')}.`));
  }

  const msg = res.collision
    ? `${item.title} pulled — but web order ${res.collision.order_number} (${res.collision.customer_name}${res.collision.phone ? `, ${res.collision.phone}` : ''}) was waiting on it. Call them.`
    : `${item.title} is off the website.`;
  redirect(c.res, withFlash('/admin', res.collision ? 'bad' : 'ok', msg));
});

POST('/admin/item/:id/:action', async c => {
  if (!requireStaff(c)) return;
  const id = Number(c.params.id);
  const back = c.req.headers.referer?.includes('/admin/inventory/') ? `/admin/inventory/${id}` : '/admin/inventory';

  if (c.params.action === 'sold') {
    const res = markSold(id, 'instore', c.staff.name);
    const msg = res.collision
      ? `Pulled — but order ${res.collision.order_number} was waiting on it. Call ${res.collision.customer_name}.`
      : 'Marked sold in store and pulled from the site.';
    return redirect(c.res, withFlash(back, res.collision ? 'bad' : 'ok', msg));
  }
  if (c.params.action === 'pulled') {
    setStatus(id, 'pulled', c.staff.name, 'dealer pulled it');
    return redirect(c.res, withFlash(back, 'ok', 'Pulled from the floor and the site.'));
  }
  if (c.params.action === 'relist') {
    setStatus(id, 'available', c.staff.name, 'relisted from admin');
    return redirect(c.res, withFlash(back, 'ok', 'Back on the site.'));
  }
  throw new HttpError(400, 'Unknown action.');
});

// --- orders --------------------------------------------------------------

GET('/admin/orders', c => {
  if (!requireStaff(c)) return;
  const filters = { status: c.q.status ?? 'open' };
  html(c.res, A.orders({
    staff: c.staff, list: listOrders({ status: filters.status, limit: 100 }),
    filters, alerts: alertCount()
  }));
});

GET('/admin/orders/:id', c => {
  if (!requireStaff(c)) return;
  const order = getOrder(Number(c.params.id));
  if (!order) throw new HttpError(404, 'No such order.');
  html(c.res, A.orderDetail({ staff: c.staff, order, alerts: alertCount(), flash: flashFrom(c.q) }));
});

POST('/admin/orders/:id/:status', c => {
  if (!requireStaff(c)) return;
  const valid = ['paid', 'ready', 'completed', 'cancelled'];
  if (!valid.includes(c.params.status)) throw new HttpError(400, 'Unknown status.');
  setOrderStatus(Number(c.params.id), c.params.status, c.staff.name);
  redirect(c.res, withFlash(`/admin/orders/${c.params.id}`, 'ok',
    c.params.status === 'cancelled' ? 'Cancelled — every piece is back on the floor.' : `Marked ${c.params.status}.`));
});

POST('/admin/line/:id/:status', c => {
  if (!requireStaff(c)) return;
  const line = setLineStatus(Number(c.params.id), c.params.status, c.staff.name);
  const back = c.q.back === 'picklist' ? '/admin/picklist'
    : line ? `/admin/orders/${line.order_id}` : '/admin/orders';
  redirect(c.res, back);
});

POST('/admin/transfer/:id/:status', c => {
  if (!requireStaff(c)) return;
  setTransferStatus(Number(c.params.id), c.params.status, c.staff.name);
  redirect(c.res, withFlash('/admin', 'ok',
    c.params.status === 'arrived' ? 'Marked arrived — the piece now shows at its new shop.' : 'Marked in transit.'));
});

GET('/admin/picklist', c => {
  if (!requireStaff(c)) return;
  const byLocation = locations().map(l => ({ ...l, lines: pickList(l.slug) }));
  html(c.res, A.picklist({ staff: c.staff, byLocation, alerts: alertCount() }));
});

// --- promo ---------------------------------------------------------------

GET('/admin/promo', c => {
  if (!requireStaff(c)) return;
  const drafts = c.q.item
    ? draftsFor(Number(c.q.item), { baseUrl: c.base, channel: c.q.channel ?? 'instagram' })
    : null;
  html(c.res, A.promo({
    staff: c.staff, drafts,
    suggestions: suggestions(10),
    saved: listPosts({ limit: 12 }),
    alerts: alertCount(), baseUrl: c.base, flash: flashFrom(c.q)
  }));
});

POST('/admin/promo/save', async c => {
  if (!requireStaff(c)) return;
  const body = await readBody(c.req);
  savePost({
    item_id: Number(body.item_id), channel: body.channel ?? 'instagram',
    caption: body.caption, hashtags: body.hashtags, share_url: body.share_url,
    status: 'ready', created_by: c.staff.name
  });
  redirect(c.res, withFlash('/admin/promo', 'ok', 'Saved to the queue.'));
});

POST('/admin/promo/:id/posted', c => {
  if (!requireStaff(c)) return;
  setPostStatus(Number(c.params.id), 'posted');
  redirect(c.res, '/admin/promo');
});

// --- sync ----------------------------------------------------------------

GET('/admin/sync', c => {
  if (!requireStaff(c)) return;
  html(c.res, A.syncPage({
    staff: c.staff,
    adapters: listAdapters(),
    current: setting('inventory_adapter', 'manual'),
    conflicts: openConflicts(),
    runs: recentRuns(),
    alerts: alertCount(), flash: flashFrom(c.q), result: null
  }));
});

POST('/admin/sync/adapter', async c => {
  if (!requireStaff(c)) return;
  const body = await readBody(c.req);
  getAdapter(body.adapter);                 // throws on unknown id
  setSetting('inventory_adapter', body.adapter);
  redirect(c.res, withFlash('/admin/sync', 'ok', `Inventory source set to ${getAdapter(body.adapter).label}.`));
});

POST('/admin/sync/upload', async c => {
  if (!requireStaff(c)) return;
  const body = await readBody(c.req);
  const csv = String(body.csv ?? '').trim();
  if (!csv) return redirect(c.res, withFlash('/admin/sync', 'bad', 'No CSV content — drop a file or paste rows.'));

  try {
    const result = await runSync('sheet',
      { csvText: csv, defaultLocation: body.default_location || 'kerrville' },
      { actor: c.staff.name, dryRun: !!body.dry_run });

    html(c.res, A.syncPage({
      staff: c.staff,
      adapters: listAdapters(),
      current: setting('inventory_adapter', 'manual'),
      conflicts: openConflicts(),
      runs: recentRuns(),
      alerts: alertCount(),
      flash: body.dry_run ? { kind: 'info', message: 'Dry run — nothing was changed.' } : null,
      result
    }));
  } catch (err) {
    redirect(c.res, withFlash('/admin/sync', 'bad', `Import failed: ${err.message}`));
  }
});

POST('/admin/sync/conflict/:id/:action', c => {
  if (!requireStaff(c)) return;
  resolveConflict(Number(c.params.id), c.params.action, c.staff.name);
  redirect(c.res, withFlash('/admin/sync', 'ok', 'Sorted.'));
});

// --- dealers, settings ---------------------------------------------------

GET('/admin/dealers', c => {
  if (!requireStaff(c)) return;
  html(c.res, A.dealersAdmin({
    staff: c.staff, dealers: dealers({ includeInactive: true }),
    payouts: dealerPayouts(),
    reserved: dealerPayouts({ includeReserved: true }),
    alerts: alertCount()
  }));
});

GET('/admin/settings', c => {
  if (!requireStaff(c)) return;
  const values = Object.fromEntries(all('SELECT key, value FROM settings').map(r => [r.key, r.value]));
  html(c.res, A.settings({
    staff: c.staff, values, locations: locations(),
    alerts: alertCount(), flash: flashFrom(c.q)
  }));
});

POST('/admin/settings', async c => {
  if (!requireStaff(c)) return;
  const body = await readBody(c.req);
  for (const k of ['shop_name', 'shop_tagline', 'hold_minutes', 'tax_rate', 'order_prefix',
    'local_delivery_fee_cents', 'transfer_fee_cents', 'payment_mode']) {
    if (body[k] != null) setSetting(k, String(body[k]));
  }
  redirect(c.res, withFlash('/admin/settings', 'ok', 'Settings saved.'));
});

POST('/admin/reset', c => {
  if (!requireStaff(c)) return;
  const out = seed({ force: true });
  redirect(c.res, withFlash('/admin', 'ok', `Demo reset — ${out.items} pieces back on the floor.`));
});

// =========================================================================
// Static files + dispatch
// =========================================================================

const MIME = {
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.csv': 'text/csv; charset=utf-8', '.json': 'application/json'
};

async function serveStatic(c) {
  // normalize() collapses "..", so a request for /../../etc/passwd cannot
  // escape the public directory.
  const rel = normalize(decodeURIComponent(c.url.pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC)) return false;
  try {
    const s = await stat(file);
    if (!s.isFile()) return false;
    const body = await readFile(file);
    c.res.writeHead(200, {
      'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': 'public, max-age=3600'
    });
    c.res.end(body);
    return true;
  } catch { return false; }
}

const server = createServer(async (req, res) => {
  const c = ctx(req, res);
  try {
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = c.url.pathname.match(r.rx);
      if (!m) continue;
      c.params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      await r.handler(c);
      return;
    }
    if (req.method === 'GET' && await serveStatic(c)) return;
    throw new HttpError(404, 'Page not found.');
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error(`✖ ${req.method} ${req.url}`, err);

    if (c.url.pathname.startsWith('/api/')) {
      return json(res, { error: err.message ?? 'Server error' }, status);
    }
    if (res.headersSent) return res.end();

    html(res, V.visit ? errorPage(status, err.message) : String(err.message), status);
  }
});

const errorPage = (status, message) => `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${status}</title><link rel="stylesheet" href="/app.css"></head>
<body><div class="wrap-narrow section center" style="padding-top:90px">
<h1 style="font-size:4rem;margin-bottom:0">${status}</h1>
<p class="lede muted">${String(message ?? '').replace(/[<>&]/g, '')}</p>
<p style="margin-top:24px"><a class="btn" href="/">Back to the shop</a>
<a class="btn btn-ghost" href="/shop" style="margin-left:8px">Browse everything</a></p>
</div></body></html>`;

server.listen(PORT, HOST, () => {
  console.log(`\n  East End Vintage Market — prototype`);
  console.log(`  Storefront  http://localhost:${PORT}/`);
  console.log(`  Staff admin http://localhost:${PORT}/admin   (PIN ${SHOW_PIN_HINT ? ADMIN_PIN : '••••'})\n`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { server.close(() => process.exit(0)); });
}
