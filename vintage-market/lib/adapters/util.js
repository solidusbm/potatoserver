// Normalisation shared by every adapter.
//
// Lives in its own module rather than in index.js so that adapters can import
// it without creating a cycle (index imports the adapters; the adapters would
// then be importing index back).

/** "$1,250.00" | 1250 | "1250" -> cents. Returns null when there is no number. */
export function toCents(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Math.round(value * 100);
  const cleaned = String(value).replace(/[^0-9.\-]/g, '');
  if (cleaned === '' || cleaned === '-' || Number.isNaN(parseFloat(cleaned))) return null;
  return Math.round(parseFloat(cleaned) * 100);
}

export function toBool(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return /^(y|yes|true|1|x)$/i.test(String(value).trim());
}

export function splitList(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean).map(String);
  return String(value).split(/[|,;\n]/).map(s => s.trim()).filter(Boolean);
}

/**
 * A shop's status vocabulary is never ours. Map generously, and when in doubt
 * assume the piece is still for sale -- wrongly hiding a dealer's stock is a
 * worse failure than briefly showing something that just sold, because the
 * second one self-corrects on the next sync and the first one never does.
 */
export function normalizeStatus(raw) {
  if (raw == null || raw === '') return 'available';
  const s = String(raw).trim().toLowerCase();
  if (/^(sold|gone|sold out|purchased|complete)/.test(s)) return 'sold';
  if (/^(pulled|removed|withdrawn|returned|inactive|archive)/.test(s)) return 'pulled';
  if (/^(hold|held|pending|reserved)/.test(s)) return 'pulled';
  return 'available';
}
