// Square adapter.
//
// Square is the most likely real answer. It is what a small Hill Country shop
// with a card reader on the counter already has, it is free to start, and its
// Catalog + Inventory APIs are open (no partner approval), which is not true of
// most vendor-mall POS products.
//
// The mapping that makes Square work for a booth mall:
//   - Square ITEM               -> our item (one variation, quantity tracked)
//   - Square category           -> our category
//   - Square custom attributes  -> dealer code + booth number
//   - Square location           -> our store
//   - Inventory count = 0       -> sold; we pull the listing immediately
//
// The important bit is the WEBHOOK, not the poll. `inventory.count.updated`
// fires within seconds of a counter sale, which is what closes the
// double-sell window down from "next hourly sync" to "before the customer
// finishes signing".
//
// This code path is real and will run against a live token; it has not been
// exercised against East End Vintage's actual account, because we do not have
// one yet. Treat the field mapping below as the thing to confirm in discovery.

import { toCents } from './util.js';

const API = 'https://connect.squareup.com/v2';
const SQUARE_VERSION = '2025-01-23';

async function squareFetch(token, path, { method = 'GET', body = null } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Square-Version': SQUARE_VERSION,
      'Content-Type': 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = json?.errors?.[0]?.detail ?? res.statusText;
    throw new Error(`Square ${method} ${path} failed (${res.status}): ${detail}`);
  }
  return json;
}

/** Square stores dealer/booth as custom attributes; names are shop-defined. */
function customAttr(obj, ...names) {
  const values = obj?.custom_attribute_values ?? {};
  for (const v of Object.values(values)) {
    const n = String(v?.name ?? '').toLowerCase();
    if (names.some(want => n.includes(want))) {
      return v.string_value ?? v.number_value ?? v.selection_uid_values?.[0] ?? null;
    }
  }
  return null;
}

export default {
  id: 'square',
  label: 'Square POS',
  tagline: 'Near-real-time. The webhook closes the double-sell window.',
  description:
    'Square already knows every counter sale. We read the catalog for items and ' +
    'prices, and subscribe to inventory webhooks so a piece sold at the register in ' +
    'Kerrville disappears from the website within seconds. Dealer and booth ride ' +
    'along as Square custom attributes.',
  effort: 'Two to three days, mostly confirming how they tag dealers.',
  capabilities: {
    pull: true,
    pushSold: true,
    webhook: true,
    realtime: true,
    images: 'urls',
    incremental: true
  },
  setupFields: [
    { key: 'access_token', label: 'Square access token', required: true, secret: true,
      help: 'Needs ITEMS_READ, INVENTORY_READ, and INVENTORY_WRITE if we push web sales back.' },
    { key: 'location_map', label: 'Square location ID -> our store slug', required: true,
      help: 'e.g. {"LX1ABC...":"kerrville","LX2DEF...":"comfort"}' },
    { key: 'dealer_attribute', label: 'Custom attribute holding the dealer code', required: false },
    { key: 'booth_attribute', label: 'Custom attribute holding the booth number', required: false }
  ],

  async pull({ access_token, location_map = {}, cursor = null } = {}) {
    if (!access_token) throw new Error('Square access token is required.');
    const locMap = typeof location_map === 'string' ? JSON.parse(location_map) : location_map;

    // 1. Catalog: items + their images.
    const objects = [];
    const images = new Map();
    let page = cursor;
    do {
      const body = {
        object_types: ['ITEM', 'IMAGE'],
        include_related_objects: true,
        include_deleted_objects: false,
        limit: 200,
        ...(page ? { cursor: page } : {})
      };
      const json = await squareFetch(access_token, '/catalog/search', { method: 'POST', body });
      for (const o of json.objects ?? []) {
        if (o.type === 'IMAGE') images.set(o.id, o.image_data?.url);
        else objects.push(o);
      }
      for (const o of json.related_objects ?? []) {
        if (o.type === 'IMAGE') images.set(o.id, o.image_data?.url);
      }
      page = json.cursor ?? null;
    } while (page);

    // 2. Inventory counts, so we know what is actually still on the floor.
    const variationIds = objects.flatMap(o =>
      (o.item_data?.variations ?? []).map(v => v.id));
    const counts = new Map();
    for (let i = 0; i < variationIds.length; i += 250) {
      const chunk = variationIds.slice(i, i + 250);
      if (!chunk.length) break;
      const json = await squareFetch(access_token, '/inventory/counts/batch-retrieve', {
        method: 'POST',
        body: { catalog_object_ids: chunk, states: ['IN_STOCK'] }
      });
      for (const c of json.counts ?? []) {
        const prev = counts.get(c.catalog_object_id) ?? { qty: 0, location: null };
        counts.set(c.catalog_object_id, {
          qty: prev.qty + Number(c.quantity ?? 0),
          location: c.location_id ?? prev.location
        });
      }
    }

    const rows = [];
    for (const obj of objects) {
      const d = obj.item_data ?? {};
      const variation = (d.variations ?? [])[0];
      if (!variation) continue;

      const vd = variation.item_variation_data ?? {};
      const count = counts.get(variation.id) ?? { qty: 0, location: null };
      const squareLoc = count.location ?? (d.present_at_location_ids ?? [])[0];

      const imgUrls = (d.image_ids ?? []).map(id => images.get(id)).filter(Boolean);

      rows.push({
        external_id: obj.id,
        sku: vd.sku || obj.id,
        title: d.name ?? 'Untitled',
        description: d.description ?? null,
        price_cents: Number(vd.price_money?.amount ?? 0) || null,
        sale_price_cents: null,
        category: d.category_id ?? null,     // resolved to a name by a second lookup
        era: customAttr(obj, 'era', 'period', 'decade'),
        condition: customAttr(obj, 'condition'),
        dimensions: customAttr(obj, 'dimension', 'size'),
        materials: customAttr(obj, 'material'),
        dealer_code: customAttr(obj, 'dealer', 'vendor', 'consignor'),
        location_slug: locMap[squareLoc] ?? null,
        booth: customAttr(obj, 'booth', 'space'),
        // The single most important line in this file: zero on hand means gone.
        status: count.qty > 0 ? 'available' : 'sold',
        images: imgUrls,
        tags: [],
        ship_eligible: null,        // Square has no opinion; keep ours
        oversized: null,
        rev: String(obj.version ?? '')
      });
    }

    return { rows, meta: { fetched: rows.length, source: 'square-catalog' } };
  },

  /**
   * Decrement Square when the website sells something, so the counter staff
   * cannot re-sell it to a walk-in. Without this the integration is one-way
   * and the floor becomes the stale side.
   */
  async pushSold({ access_token, item, order }) {
    if (!access_token) throw new Error('Square access token is required.');
    if (!item?.external_id) return { ok: false, note: 'Item has no Square id.' };

    const catalog = await squareFetch(access_token, `/catalog/object/${item.external_id}`);
    const variation = catalog.object?.item_data?.variations?.[0];
    if (!variation) return { ok: false, note: 'No Square variation to adjust.' };

    await squareFetch(access_token, '/inventory/changes/batch-create', {
      method: 'POST',
      body: {
        idempotency_key: `web-${order.order_number}-${item.id}`,
        changes: [{
          type: 'ADJUSTMENT',
          adjustment: {
            catalog_object_id: variation.id,
            from_state: 'IN_STOCK',
            to_state: 'SOLD',
            quantity: '1',
            location_id: item.square_location_id,
            occurred_at: new Date().toISOString()
          }
        }]
      }
    });
    return { ok: true, note: `Square inventory decremented for ${item.sku}.` };
  },

  /**
   * Webhook payloads we care about. Square signs these with an HMAC-SHA256 of
   * (notification URL + raw body); verify before trusting -- the endpoint is
   * public and an unverified handler is a free way to delete someone's shop.
   */
  webhookEvents: [
    'inventory.count.updated',   // counter sale -> pull the listing
    'catalog.version.updated',   // price or description edited in Square
    'order.created'
  ]
};
