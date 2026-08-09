// Inventory source adapters.
//
// We do not know what East End Vintage runs today. It could be Square, a
// vendor-mall POS like SimpleConsign or Ricochet, a shared Google Sheet, or a
// clipboard. The answer must not change the rest of the application, so every
// source is reduced to the same shape before it touches the database.
//
// An adapter implements:
//
//   id            stable key stored on items.external_source
//   label         human name shown in the admin
//   capabilities  what the source can actually do, so the UI can degrade
//                 honestly instead of showing buttons that quietly no-op
//   setupFields   what we need to ask the shop for during onboarding
//   pull(ctx)     -> { rows: NormalizedItem[], meta }
//   pushSold(...) -> tell the source a web sale happened (optional)
//
// NormalizedItem:
//   {
//     external_id, sku, title, description, price_cents, sale_price_cents,
//     category, era, condition, dimensions, materials,
//     dealer_code, location_slug, booth,
//     status: 'available' | 'sold' | 'pulled',
//     images: string[], tags: string[],
//     ship_eligible, oversized, rev
//   }

export { toCents, toBool, splitList, normalizeStatus } from './util.js';

import sheet from './sheet.js';
import manual from './manual.js';
import square from './square.js';
import simpleconsign from './simpleconsign.js';

export const adapters = { sheet, manual, square, simpleconsign };

export function getAdapter(id) {
  const a = adapters[id];
  if (!a) throw new Error(`Unknown inventory adapter: ${id}`);
  return a;
}

export function listAdapters() {
  return Object.values(adapters).map(a => ({
    id: a.id,
    label: a.label,
    tagline: a.tagline,
    description: a.description,
    capabilities: a.capabilities,
    setupFields: a.setupFields ?? [],
    implemented: a.implemented !== false,
    effort: a.effort
  }));
}

// Shared normalisation lives in ./util.js and is re-exported above, so callers
// can keep importing it from here.
