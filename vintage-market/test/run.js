// node test/run.js
//
// Covers the logic that would actually cost the client money if it were
// wrong: double-selling, location-aware pickup, and the sync's refusal to
// overwrite staff work.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DB = join(HERE, 'test.db');
for (const suffix of ['', '-wal', '-shm']) { try { rmSync(DB + suffix); } catch {} }
process.env.VM_DB = DB;

const { open, get, all, run, setSetting } = await import('../lib/db.js');
const { seed } = await import('../lib/seed.js');
const inv = await import('../lib/inventory.js');
const ord = await import('../lib/orders.js');
const { runSync } = await import('../lib/sync.js');
const { parseCsv, parseRows, mapHeaders } = await import('../lib/adapters/sheet.js');
const promo = await import('../lib/promo.js');

open();
seed({ force: true });

const anyAvailable = () => inv.listItems({ limit: 1 }).items[0];

test('seed produces a stocked floor across both stores', () => {
  assert.equal(inv.locations().length, 2);
  assert.ok(inv.dealers().length >= 20, 'at least 20 booth dealers');
  const { total } = inv.listItems({ limit: 1 });
  assert.ok(total > 30, `expected a real floor, got ${total}`);
});

test('dealers who opted out of online selling are hidden from the storefront', () => {
  const offline = get(`SELECT d.id FROM dealers d
                        WHERE d.allow_online = 0
                          AND EXISTS (SELECT 1 FROM items i WHERE i.dealer_id = d.id) LIMIT 1`);
  assert.ok(offline, 'seed should include an in-store-only dealer with stock');
  const publicIds = inv.listItems({ limit: 500 }).items.map(i => i.dealer_id);
  assert.ok(!publicIds.includes(offline.id), 'opted-out dealer leaked onto the public site');
  const adminIds = inv.listItems({ admin: true, limit: 500 }).items.map(i => i.dealer_id);
  assert.ok(adminIds.includes(offline.id), 'admin should still see them');
});

test('a hold is exclusive: the second cart is refused', () => {
  const item = anyAvailable();
  assert.equal(inv.placeHold(item.id, 'cart-A').ok, true);
  const second = inv.placeHold(item.id, 'cart-B');
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'held_by_another');
  inv.releaseHold(item.id, 'cart-A');
  assert.equal(inv.getItem(item.id).status, 'available');
});

test('expired holds return the piece to the floor without a scheduler', () => {
  const item = anyAvailable();
  inv.placeHold(item.id, 'cart-expiring', 45);
  run(`UPDATE holds SET expires_at = datetime('now','-1 minute')
        WHERE cart_token = 'cart-expiring' AND released_at IS NULL`);
  inv.sweepHolds();
  assert.equal(inv.getItem(item.id).status, 'available');
  assert.equal(inv.placeHold(item.id, 'cart-next').ok, true);
  inv.releaseHold(item.id, 'cart-next');
});

test('a counter sale beats a live cart and reports the collision', () => {
  const item = anyAvailable();
  ord.addToCart('cart-shopper', item.id);
  ord.checkout('cart-shopper', { customer_name: 'Dana', email: 'dana@example.com' });

  // Order exists; now the same piece "sells" at the register.
  const sold = inv.markSold(item.id, 'instore', 'counter');
  assert.equal(sold.ok, false, 'already sold online — must not sell twice');
  assert.equal(sold.reason, 'sold_online');
  // Refusing is not enough: staff at the counter must be told whose it is.
  assert.ok(sold.reservedFor, 'the refusal must say who reserved it');
  assert.equal(sold.reservedFor.customer_name, 'Dana');
  assert.match(sold.reservedFor.order_number, /^EEV-/);
});

test('checkout refuses a piece that sold mid-checkout instead of overselling', () => {
  const item = anyAvailable();
  ord.addToCart('cart-racer', item.id);
  // Simulate the floor sale landing between "add to cart" and "submit".
  run(`UPDATE items SET status = 'sold_instore' WHERE id = :id`, { id: item.id });

  assert.throws(
    () => ord.checkout('cart-racer', { customer_name: 'Pat', email: 'pat@example.com' }),
    err => {
      assert.ok(err instanceof ord.CheckoutError);
      assert.equal(err.conflicts.length, 1);
      return true;
    }
  );
  assert.equal(get('SELECT COUNT(*) AS n FROM orders WHERE cart_token = ?', ['cart-racer']).n, 0);
});

test('a cart spanning both stores groups pickups by store', () => {
  const kerr = inv.listItems({ location: 'kerrville', limit: 1 }).items[0];
  const comf = inv.listItems({ location: 'comfort', limit: 1 }).items[0];
  ord.addToCart('cart-split', kerr.id);
  ord.addToCart('cart-split', comf.id);

  const cart = ord.getCart('cart-split');
  assert.equal(cart.lines.length, 2);
  assert.equal(cart.multi_location, true);
  assert.equal(cart.groups.length, 2);

  const order = ord.checkout('cart-split', { customer_name: 'Rae', email: 'rae@example.com' });
  assert.equal(order.pickups.length, 2, 'confirmation should show one pickup block per store');
  assert.equal(order.transfers.length, 0, 'no transfer when collecting from each');
});

test('consolidating to one store raises a transfer and moves the item on arrival', () => {
  const kerr = inv.listItems({ location: 'kerrville', limit: 1 }).items[0];
  const comf = inv.listItems({ location: 'comfort', limit: 1 }).items[0];
  ord.addToCart('cart-consolidate', kerr.id);
  ord.addToCart('cart-consolidate', comf.id);

  const order = ord.checkout('cart-consolidate', {
    customer_name: 'Jo', email: 'jo@example.com',
    consolidate_to: kerr.location_id
  });

  assert.equal(order.transfers.length, 1, 'the Comfort piece must be scheduled to move');
  assert.equal(order.pickups.length, 1,
    'the customer chose one counter — the confirmation must not send them to two towns');
  assert.equal(order.pickups[0].location_id, kerr.location_id);
  assert.ok(order.pickups[0].lines.some(l => l.in_transit_from),
    'the piece being shuttled must be labelled as in transit');

  const t = order.transfers[0];
  assert.equal(t.from_location_id, comf.location_id);
  assert.equal(t.to_location_id, kerr.location_id);

  ord.setTransferStatus(t.id, 'arrived');
  assert.equal(inv.getItem(comf.id).location_id, kerr.location_id,
    'once it arrives the item must live at the destination store');
});

test('shipping is refused for oversized pieces rather than quoted and failed', () => {
  const big = inv.listItems({ admin: true, limit: 500 }).items
    .find(i => i.oversized && i.status === 'available');
  assert.ok(big, 'seed should include furniture');
  ord.addToCart('cart-big', big.id);
  assert.throws(
    () => ord.checkout('cart-big', { customer_name: 'Sam', email: 's@example.com', fulfillment: 'ship' }),
    err => err.conflicts?.[0]?.status === 'pickup_only'
  );
  inv.releaseCart('cart-big');
});

test('cancelling an order puts every piece back on the floor', () => {
  const item = anyAvailable();
  ord.addToCart('cart-cancel', item.id);
  const order = ord.checkout('cart-cancel', { customer_name: 'Kit', email: 'kit@example.com' });
  assert.equal(inv.getItem(item.id).status, 'sold_online');

  ord.setOrderStatus(order.id, 'cancelled');
  assert.equal(inv.getItem(item.id).status, 'available');
});

test('completing every line auto-completes the order', () => {
  const item = anyAvailable();
  ord.addToCart('cart-done', item.id);
  const order = ord.checkout('cart-done', { customer_name: 'Lee', email: 'lee@example.com' });
  for (const line of order.lines) ord.setLineStatus(line.id, 'picked_up');
  assert.equal(ord.getOrder(order.id).status, 'completed');
});

test('dealer payouts split gross by the snapshot rate', () => {
  const rows = ord.dealerPayouts();
  assert.ok(rows.length > 0);
  for (const r of rows) {
    assert.equal(r.dealer_cents + r.house_cents, r.gross_cents,
      `${r.code}: dealer + house must equal gross`);
  }
});

// --- CSV ingestion -------------------------------------------------------

test('CSV parser handles quotes, embedded commas and CRLF', () => {
  const rows = parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'he said "hi"']]);
});

test('inch marks survive, quoted or bare — antique sheets are full of them', () => {
  const rows = parseCsv([
    'Item,Size,Note',
    'Bare,26"H x 20" dia,ok',            // unquoted field containing quotes
    'Quoted,"12""H x 16""W",ok',         // properly doubled inside quotes
    'Lenient,"9"H x 13"W",ok'            // undoubled inside quotes — real exports do this
  ].join('\n'));
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[1], ['Bare', '26"H x 20" dia', 'ok']);
  assert.deepEqual(rows[2], ['Quoted', '12"H x 16"W', 'ok']);
  assert.deepEqual(rows[3], ['Lenient', '9"H x 13"W', 'ok']);
});

test('the shipped sample CSV parses cleanly end to end', async () => {
  const { readFileSync } = await import('node:fs');
  const csv = readFileSync(new URL('../data/sample-inventory.csv', import.meta.url), 'utf8');
  const p = parseRows(csv, { defaultLocation: 'kerrville' });
  assert.equal(p.unmatched.length, 0, 'every column in the sample should be recognised');
  assert.equal(p.rows.length, 10);
  assert.equal(p.problems.length, 1, 'the no-price row must be reported, not dropped silently');
  assert.equal(p.rows.filter(r => r.location_slug === 'comfort').length, 4);
  assert.equal(p.rows.find(r => r.title === 'Cast Iron Door Stop').status, 'sold');
});

test('messy real-world headers are matched fuzzily', () => {
  const { map } = mapHeaders(['Item Name', 'PRICE', 'Booth #', 'Condition ', 'Sold?', 'Photo URL']);
  assert.equal(map.title, 0);
  assert.equal(map.price, 1);
  assert.equal(map.booth, 2);
  assert.equal(map.condition, 3);
  assert.equal(map.status, 4);
  assert.equal(map.images, 5);
});

test('prices survive dollar signs and thousands separators', () => {
  const { rows } = parseRows('Item,Price,Store\nBig Hutch,"$1,250.00",Comfort\n');
  assert.equal(rows[0].price_cents, 125000);
  assert.equal(rows[0].location_slug, 'comfort');
});

test('rows with no readable price are reported, not silently dropped', () => {
  const { rows, problems } = parseRows('Item,Price\nGood One,25\nBad One,ask\n');
  assert.equal(rows.length, 1);
  assert.equal(problems.length, 1);
  assert.match(problems[0].issue, /price/);
});

test('store names are recognised in whatever form staff typed them', () => {
  const { rows } = parseRows(
    'Item,Price,Store\nA,10,East End\nB,10,kerrville\nC,10,Comfort\nD,10,VC\n');
  assert.deepEqual(rows.map(r => r.location_slug), ['kerrville', 'kerrville', 'comfort', 'comfort']);
});

test('import creates items and a second import is idempotent', async () => {
  const csv = 'Item,Price,Booth #,Dealer,Store,Category\nTest Lamp,75,9,D06,Kerrville,Lighting\n';
  const first = await runSync('sheet', { csvText: csv, defaultLocation: 'kerrville' });
  assert.equal(first.stats.created, 1);

  const second = await runSync('sheet', { csvText: csv, defaultLocation: 'kerrville' });
  assert.equal(second.stats.created, 0, 're-importing must not duplicate');
});

test('a sync updates price but never wipes staff photography or copy', async () => {
  const csv = 'Item,Price,Booth #,Dealer,Store\nCopy Test Chair,100,9,D06,Kerrville\n';
  await runSync('sheet', { csvText: csv, defaultLocation: 'kerrville' });

  const created = inv.getItemBySku(
    get(`SELECT sku FROM items WHERE title = 'Copy Test Chair'`).sku);

  // Staff then do the work the POS has nowhere to store.
  run(`UPDATE items SET description = :d, images_json = :i, primary_image = :p, featured = 1
        WHERE id = :id`, {
    d: 'Three paragraphs of lovely copy.',
    i: JSON.stringify(['/uploads/real-photo.jpg']),
    p: '/uploads/real-photo.jpg',
    id: created.id
  });

  // Price changes upstream.
  await runSync('sheet', {
    csvText: 'Item,Price,Booth #,Dealer,Store\nCopy Test Chair,145,9,D06,Kerrville\n',
    defaultLocation: 'kerrville'
  });

  const after = inv.getItem(created.id);
  assert.equal(after.price_cents, 14500, 'upstream owns price');
  assert.equal(after.description, 'Three paragraphs of lovely copy.', 'sync must not wipe copy');
  assert.ok(after.images.includes('/uploads/real-photo.jpg'), 'sync must not drop staff photos');
  assert.equal(after.featured, 1, 'curation survives a sync');
});

test('upstream marking an item sold pulls it, and a live order becomes a conflict', async () => {
  await runSync('sheet', {
    csvText: 'Item,Price,Booth #,Dealer,Store\nVanishing Vase,60,9,D06,Kerrville\n',
    defaultLocation: 'kerrville'
  });
  const vase = inv.getItemBySku(get(`SELECT sku FROM items WHERE title = 'Vanishing Vase'`).sku);

  // Nobody is holding it -> silently pulled.
  await runSync('sheet', {
    csvText: 'Item,Price,Booth #,Dealer,Store,Sold?\nVanishing Vase,60,9,D06,Kerrville,SOLD\n',
    defaultLocation: 'kerrville'
  });
  assert.equal(inv.getItem(vase.id).status, 'sold_instore');

  // Now the case that must NOT be silent: a customer is waiting on it.
  await runSync('sheet', {
    csvText: 'Item,Price,Booth #,Dealer,Store\nContested Clock,220,9,D06,Kerrville\n',
    defaultLocation: 'kerrville'
  });
  const clock = inv.getItemBySku(get(`SELECT sku FROM items WHERE title = 'Contested Clock'`).sku);
  ord.addToCart('cart-contested', clock.id);
  ord.checkout('cart-contested', { customer_name: 'Robin', email: 'robin@example.com', phone: '555-0134' });

  const before = all(`SELECT * FROM sync_conflicts WHERE resolved = 0`).length;
  await runSync('sheet', {
    csvText: 'Item,Price,Booth #,Dealer,Store,Sold?\nContested Clock,220,9,D06,Kerrville,SOLD\n',
    defaultLocation: 'kerrville'
  });
  const conflicts = all(`SELECT * FROM sync_conflicts WHERE resolved = 0`);
  assert.ok(conflicts.length > before, 'a sold-both-ways clash must surface for a human');

  const clash = conflicts.find(c => c.kind === 'sold_both_ways' && c.item_id === clock.id);
  assert.ok(clash, 'the clash must be raised as sold_both_ways, not lumped in with missing rows');
  assert.match(clash.detail, /Robin/, 'the conflict must name the customer to call');
  assert.match(clash.detail, /555-0134/, 'and give staff the phone number');
  assert.equal(inv.getItem(clock.id).status, 'sold_online',
    'the piece stays sold to the web customer until a human decides otherwise');
});

test('an item missing from the feed is flagged, never auto-deleted', async () => {
  const openBefore = all(`SELECT * FROM sync_conflicts WHERE kind = 'missing_from_feed' AND resolved = 0`).length;
  await runSync('sheet', {
    csvText: 'Item,Price,Booth #,Dealer,Store\nSolitary Row,15,9,D06,Kerrville\n',
    defaultLocation: 'kerrville'
  });
  const openAfter = all(`SELECT * FROM sync_conflicts WHERE kind = 'missing_from_feed' AND resolved = 0`).length;
  assert.ok(openAfter > openBefore, 'previously-live items absent from the feed must be flagged');

  const stillListed = get(`SELECT COUNT(*) AS n FROM items WHERE status = 'available'`).n;
  assert.ok(stillListed > 1, 'a partial feed must never wipe the floor');
});

test('unknown dealer codes auto-create a dealer rather than blocking the import', async () => {
  await runSync('sheet', {
    csvText: 'Item,Price,Dealer,Store\nNew Booth Bowl,30,Z99,Kerrville\n',
    defaultLocation: 'kerrville'
  });
  const d = get(`SELECT * FROM dealers WHERE code = 'Z99'`);
  assert.ok(d, 'new dealer should be created');
  assert.match(d.notes, /confirm/i, 'and flagged for a human to confirm the split');
});

// --- promo ---------------------------------------------------------------

test('promo drafts carry a working share link and location-aware hashtags', () => {
  const item = inv.listItems({ location: 'comfort', limit: 1 }).items[0];
  const d = promo.draftsFor(item.id, { baseUrl: 'https://vintage.sastx.net' });
  assert.equal(d.variants.length, 5);
  assert.match(d.url, /^https:\/\/vintage\.sastx\.net\/item\/\d+\?/);
  assert.match(d.url, /utm_source=instagram/);
  assert.ok(d.hashtags.includes('#comforttx'), 'hashtags should reflect which town it is in');
  for (const v of d.variants) {
    assert.ok(v.caption.length > 20, `${v.key} produced an empty caption`);
    assert.ok(!/undefined|null|NaN/.test(v.caption), `${v.key} leaked a placeholder: ${v.caption}`);
  }
});

test('captions end on a sentence, not mid-word', () => {
  const item = inv.listItems({ limit: 60 }).items
    .find(i => (i.description ?? '').length > 260);
  assert.ok(item, 'seed should include a long description to truncate');
  const d = promo.draftsFor(item.id, { baseUrl: 'https://example.test' });
  const story = d.variants.find(v => v.key === 'story').caption;
  // Either it was short enough to keep whole, or it stops cleanly.
  const body = story.split('\n').filter(Boolean)[1] ?? '';
  assert.ok(/[.!?…]$/.test(body.trim()), `caption body ended badly: ${JSON.stringify(body.slice(-40))}`);
});

test('multi-store orders list both store names readably', () => {
  const kerr = inv.listItems({ location: 'kerrville', limit: 1 }).items[0];
  const comf = inv.listItems({ location: 'comfort', limit: 1 }).items[0];
  ord.addToCart('cart-names', kerr.id);
  ord.addToCart('cart-names', comf.id);
  const o = ord.checkout('cart-names', { customer_name: 'Nia', email: 'nia@example.com' });
  const row = ord.listOrders({ status: 'all', limit: 100 }).find(r => r.id === o.id);
  assert.match(row.location_names, /, /, 'store names must be comma-space separated, not run together');
  assert.equal(row.location_names.split(', ').length, 2);
});

test('story card renders valid SVG with the price on it', () => {
  const item = anyAvailable();
  const svg = promo.storyCardSvg(item, { baseUrl: 'https://vintage.sastx.net' });
  assert.match(svg, /^<svg/);
  assert.match(svg, /1080/);
  assert.ok(svg.includes('$'), 'price should be on the card');
});

test('promo suggestions only offer pieces that are actually still for sale', () => {
  for (const s of promo.suggestions(50)) {
    assert.equal(get('SELECT status FROM items WHERE id = ?', [s.id]).status, 'available');
  }
});
