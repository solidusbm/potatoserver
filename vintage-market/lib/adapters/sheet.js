// Spreadsheet adapter -- CSV upload, or a Google Sheet published to the web.
//
// This is the adapter that matters most for the pitch. Plenty of two-store
// antique malls run on exactly one shared spreadsheet, and the ones that use a
// POS can nearly always export a CSV from it. So this path works on day one
// regardless of what they answer in the discovery call, and it doubles as the
// fallback if an API integration ever goes down.
//
// Deliberate design choice: we accept messy headers. Real shop spreadsheets
// have columns called "Item", "item name", "Description ", "PRICE", "Booth #".
// Making the shop reformat their sheet to match our schema is how integrations
// die. We meet the sheet where it is.

import { toCents, toBool, splitList, normalizeStatus } from './util.js';

// Every alias we are willing to accept for each canonical field. Lowercased,
// punctuation-stripped comparison, so "Booth #" and "booth_no" both land.
const HEADER_ALIASES = {
  external_id: ['id', 'itemid', 'item id', 'inventory id', 'inventoryid', 'record id', 'uid'],
  sku:         ['sku', 'tag', 'tag number', 'tagno', 'item number', 'itemno', 'item #', 'lot', 'lot number', 'barcode'],
  title:       ['title', 'item', 'item name', 'name', 'product', 'description short', 'piece'],
  description: ['description', 'desc', 'details', 'notes', 'long description', 'about'],
  price:       ['price', 'asking price', 'retail', 'retail price', 'amount', 'list price', 'cost to customer'],
  sale_price:  ['sale price', 'sale', 'markdown', 'discount price', 'now'],
  category:    ['category', 'type', 'dept', 'department', 'class'],
  era:         ['era', 'period', 'age', 'decade', 'circa', 'vintage'],
  condition:   ['condition', 'cond', 'quality', 'grade'],
  dimensions:  ['dimensions', 'size', 'measurements', 'dims', 'h x w x d', 'hwd'],
  materials:   ['material', 'materials', 'made of', 'composition'],
  dealer_code: ['dealer', 'dealer code', 'vendor', 'vendor code', 'consignor', 'dealer id', 'booth owner'],
  location:    ['location', 'store', 'shop', 'site', 'which store', 'branch'],
  booth:       ['booth', 'booth #', 'booth no', 'boothnumber', 'space', 'space #', 'stall'],
  status:      ['status', 'sold', 'state', 'availability', 'available'],
  images:      ['image', 'images', 'photo', 'photos', 'picture', 'pictures', 'image url', 'image urls', 'photo link'],
  tags:        ['tags', 'keywords', 'style', 'styles'],
  ship:        ['shippable', 'can ship', 'ship', 'shipping', 'ship eligible'],
  oversized:   ['oversized', 'large', 'bulky', 'furniture', 'pickup only', 'too big to ship']
};

const key = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

/** Build header index -> canonical field. Unmatched columns are simply ignored. */
export function mapHeaders(headers) {
  const map = {};
  const unmatched = [];
  headers.forEach((h, i) => {
    const k = key(h);
    let hit = null;
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(k)) { hit = field; break; }
    }
    // Second pass: a header that *contains* an alias, e.g. "retail price usd".
    if (!hit) {
      for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
        if (aliases.some(a => k.includes(a) && a.length > 3)) { hit = field; break; }
      }
    }
    if (hit && map[hit] == null) map[hit] = i;
    else if (!hit) unmatched.push(h);
  });
  return { map, unmatched };
}

/**
 * RFC4180-ish CSV parser, deliberately lenient in the two ways that matter for
 * this client's data.
 *
 * Antique listings are full of inch marks: `26"H x 20" dia`. Depending on which
 * tool wrote the file those arrive as bare quotes mid-field, or as quotes that
 * were never doubled the way the spec demands. A strict parser mangles the row
 * and silently drops the piece. So:
 *
 *   - a `"` only opens a quoted field at the START of a field
 *   - inside a quoted field, a `"` that is not followed by another `"` or by a
 *     delimiter/newline is treated as a literal inch mark, not a terminator
 *
 * Handles CRLF and a UTF-8 BOM as well.
 */
export function parseCsv(text) {
  const src = text.replace(/^﻿/, '');
  const rows = [];
  let row = [], field = '', inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        const next = src[i + 1];
        if (next === '"') { field += '"'; i++; }
        else if (next === undefined || next === ',' || next === '\n' || next === '\r') inQuotes = false;
        else field += '"';        // inch mark inside a quoted field
      } else field += c;
    } else if (c === '"' && field === '') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = '';
    } else if (c === '\r') {
      // swallow; the \n that follows ends the row
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(c => String(c).trim() !== ''));
}

/**
 * Stable identity for a row.
 *
 * If the sheet has an id or tag column we use it, and everything is easy.
 * Plenty of shop spreadsheets have neither -- and for those, keying on row
 * NUMBER is a trap: inserting one row at the top would silently re-map every
 * item below it, rewriting prices onto the wrong pieces. So we hash the
 * fields that actually identify the object instead. Re-importing the same
 * sheet then matches correctly no matter how the rows were reordered.
 *
 * The tradeoff, which the admin warns about: renaming a piece in a sheet with
 * no ID column reads as a new piece. That is the safe direction to fail.
 */
function contentKey(title, dealer, booth, price) {
  const basis = [title, dealer, booth].map(v => key(v ?? '')).join('|');
  let h = 2166136261;
  for (let i = 0; i < basis.length; i++) { h ^= basis.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `auto-${(h >>> 0).toString(36)}`;
}

export function parseRows(text, { defaultLocation = null } = {}) {
  const rows = parseCsv(text);
  if (!rows.length) return { rows: [], unmatched: [], headers: [], problems: [] };

  const headers = rows[0].map(h => h.trim());
  const { map, unmatched } = mapHeaders(headers);
  const out = [];
  const problems = [];
  const hasStableId = map.external_id != null || map.sku != null;
  const notes = hasStableId ? [] : [
    'This sheet has no ID or tag column, so pieces are matched on title + dealer + booth. ' +
    'Adding a tag number column would make re-imports exact.'
  ];

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const at = field => (map[field] == null ? '' : (cells[map[field]] ?? '').trim());

    const title = at('title');
    const price_cents = toCents(at('price'));
    const sku = at('sku') || at('external_id');

    if (!title && !sku) continue;                 // blank spacer row
    if (!title) { problems.push({ row: r + 1, issue: 'no title', sku }); continue; }
    if (price_cents == null) { problems.push({ row: r + 1, issue: 'no readable price', sku, title }); continue; }

    const oversized = toBool(at('oversized'));
    // If the sheet says nothing about shipping, infer from size: furniture is
    // pickup-only. Better a conservative default than a shipping quote the
    // shop cannot honour.
    const shipCell = at('ship');
    const ship_eligible = shipCell === '' ? !oversized : toBool(shipCell);

    const stableKey = at('external_id') || sku || contentKey(title, at('dealer_code'), at('booth'));

    out.push({
      external_id: stableKey,
      sku: sku || stableKey.toUpperCase(),
      title,
      description: at('description') || null,
      price_cents,
      sale_price_cents: toCents(at('sale_price')),
      category: at('category') || null,
      era: at('era') || null,
      condition: at('condition') || null,
      dimensions: at('dimensions') || null,
      materials: at('materials') || null,
      dealer_code: at('dealer_code') || null,
      location_slug: normalizeLocation(at('location')) || defaultLocation,
      booth: at('booth') || null,
      status: normalizeStatus(at('status')),
      images: splitList(at('images')),
      tags: splitList(at('tags')),
      ship_eligible,
      oversized,
      rev: null,
      _row: r + 1
    });
  }

  return { rows: out, unmatched, headers, problems, notes };
}

// Staff will type "Kerrville", "east end", "EE", "Comfort", "VC". Accept all.
function normalizeLocation(raw) {
  if (!raw) return null;
  const s = key(raw);
  if (!s) return null;
  if (/kerr|east ?end|^ee$|water/.test(s)) return 'kerrville';
  if (/comfort|^vc$|seventh|7th/.test(s)) return 'comfort';
  return null;
}

export default {
  id: 'sheet',
  label: 'Spreadsheet (CSV upload or Google Sheet)',
  tagline: 'Works today, with whatever they already type into.',
  description:
    'Staff keep using the spreadsheet they already keep. Either drop the CSV into the ' +
    'admin, or publish the Google Sheet to the web once and let the site re-read it on ' +
    'a schedule. Column names are matched fuzzily, so the sheet does not have to change.',
  effort: 'Live in an afternoon.',
  capabilities: {
    pull: true,
    pushSold: false,     // a sheet cannot be written back to safely
    webhook: false,
    realtime: false,
    images: 'urls',
    incremental: false
  },
  setupFields: [
    { key: 'csv_url', label: 'Published Google Sheet CSV URL', required: false,
      help: 'File > Share > Publish to web > CSV. Leave blank to upload files by hand.' },
    { key: 'default_location', label: 'Default store for rows with no location', required: false }
  ],

  async pull({ csvText = null, csvUrl = null, defaultLocation = null } = {}) {
    let text = csvText;
    if (!text && csvUrl) {
      const res = await fetch(csvUrl, { redirect: 'follow' });
      if (!res.ok) throw new Error(`Sheet fetch failed: HTTP ${res.status}`);
      text = await res.text();
    }
    if (!text) throw new Error('No CSV content supplied.');
    const parsed = parseRows(text, { defaultLocation });
    return {
      rows: parsed.rows,
      meta: {
        headers: parsed.headers,
        unmatched_columns: parsed.unmatched,
        problems: parsed.problems,
        notes: parsed.notes
      }
    };
  }
};
