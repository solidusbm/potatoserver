// Vendor-mall POS adapter (SimpleConsign / Ricochet / AntiqueSoft shape).
//
// STATUS: interface stub, not a working integration.
//
// These products are built exactly for what East End Vintage is -- 20 booth
// dealers, splits, booth rent, consignor portals -- so if they already run one,
// it is almost certainly the system of record and we should not fight it.
// The catch is that their APIs are partner-gated: you request access, sign
// something, and get credentials. That is a phone call, not an afternoon.
//
// So this file exists to prove the shape is already accounted for. When the
// credentials land, only `pull` and `pushSold` need bodies -- nothing else in
// the application changes, because every adapter returns the same rows.
//
// The reason this is worth pitching even so: these systems already hold the
// dealer split and booth number, which are the two fields a generic
// e-commerce platform has nowhere to put.

import { toCents, normalizeStatus } from './util.js';

export default {
  id: 'simpleconsign',
  label: 'Vendor-mall POS (SimpleConsign / Ricochet / AntiqueSoft)',
  tagline: 'Their POS stays the boss. We are a display case.',
  description:
    'If they already run a consignment POS, it owns inventory, dealer splits and ' +
    'payouts — and it should keep owning them. The site becomes a read-mostly window ' +
    'onto it, plus the photography and copy the POS has nowhere to store. Needs ' +
    'partner API credentials from the vendor before it can be switched on.',
  effort: 'One to two weeks, gated on the vendor issuing API access.',
  implemented: false,
  capabilities: {
    pull: true,
    pushSold: true,
    webhook: false,       // most of these poll; assume a 5-15 minute cycle
    realtime: false,
    images: 'urls',
    incremental: true
  },
  setupFields: [
    { key: 'base_url', label: 'API base URL', required: true },
    { key: 'api_key', label: 'API key', required: true, secret: true },
    { key: 'store_map', label: 'POS store ID -> our store slug', required: true },
    { key: 'poll_minutes', label: 'Poll interval (minutes)', required: false, default: '10' }
  ],

  async pull({ base_url, api_key, store_map = {}, since = null } = {}) {
    if (!base_url || !api_key) {
      throw new Error(
        'Vendor-mall POS credentials not configured. This adapter is a stub until the ' +
        'POS vendor issues partner API access — use the spreadsheet adapter in the meantime.'
      );
    }

    // Shape below matches the common denominator across these products. Field
    // names WILL differ per vendor; this is the one function to edit.
    const url = new URL('/api/v1/inventory', base_url);
    if (since) url.searchParams.set('modified_since', since);

    const res = await fetch(url, { headers: { Authorization: `Bearer ${api_key}` } });
    if (!res.ok) throw new Error(`POS pull failed: HTTP ${res.status}`);
    const json = await res.json();

    const rows = (json.items ?? []).map(it => ({
      external_id: String(it.id),
      sku: it.sku ?? it.tag_number ?? String(it.id),
      title: it.description ?? it.name ?? 'Untitled',
      description: it.long_description ?? null,
      price_cents: toCents(it.price),
      sale_price_cents: toCents(it.discount_price),
      category: it.category ?? null,
      era: null,
      condition: it.condition ?? null,
      dimensions: null,
      materials: null,
      // The payoff: dealer identity and split come straight from the POS.
      dealer_code: it.consignor?.code ?? it.vendor_code ?? null,
      dealer_split_pct: it.consignor?.split ?? null,
      location_slug: store_map[it.store_id] ?? null,
      booth: it.consignor?.booth ?? it.location_code ?? null,
      status: normalizeStatus(it.status ?? (it.quantity > 0 ? 'available' : 'sold')),
      images: (it.images ?? []).map(i => i.url).filter(Boolean),
      tags: [],
      ship_eligible: null,
      oversized: null,
      rev: String(it.modified_at ?? '')
    }));

    return { rows, meta: { fetched: rows.length, source: 'vendor-mall-pos' } };
  },

  async pushSold({ base_url, api_key, item, order }) {
    if (!base_url || !api_key) return { ok: false, note: 'POS credentials not configured.' };
    const res = await fetch(new URL('/api/v1/sales', base_url), {
      method: 'POST',
      headers: { Authorization: `Bearer ${api_key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        external_reference: order.order_number,
        channel: 'web',
        items: [{ inventory_id: item.external_id, quantity: 1, price: item.price_cents / 100 }]
      })
    });
    if (!res.ok) return { ok: false, note: `POS push failed: HTTP ${res.status}` };
    // Recording the sale in the POS is what gets the dealer paid on the normal
    // settlement run -- no separate web-sales spreadsheet to reconcile.
    return { ok: true, note: `Sale recorded in POS for ${item.sku}.` };
  }
};
