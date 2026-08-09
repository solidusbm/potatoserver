// Promotion tooling for staff.
//
// The realistic workflow at a shop this size: somebody photographs a piece in
// the booth on their phone, and posting it to Instagram is the single highest
// ROI marketing act available to them. Right now that post is a dead end -- a
// customer sees it, has to DM, and somebody has to answer.
//
// So: every promo we generate carries a link straight to a page that can take
// the money. That is the entire pitch for this module. We are not trying to
// automate their social presence, we are trying to make the posts they already
// make convert.
//
// We generate a draft, never an auto-post. Staff voice beats generated voice in
// this category, and a shop whose feed reads like a robot loses the thing that
// makes people drive from San Antonio.

import { all, get, run, setting } from './db.js';
import { getItem } from './inventory.js';

const money = c => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// Hill Country tourism tags do real work here: Comfort and Kerrville both pull
// day-trippers out of San Antonio and Austin, and those are the people who will
// actually drive out to collect a piece.
const BASE_TAGS = [
  '#texashillcountry', '#hillcountryantiques', '#vintagetexas',
  '#antiquing', '#vintagefinds', '#shopsmall'
];

const LOCATION_TAGS = {
  kerrville: ['#kerrville', '#kerrvilletx', '#kerrvilletexas', '#downtownkerrville'],
  comfort: ['#comforttx', '#comforttexas', '#highstreetcomfort', '#comfortantiques']
};

const CATEGORY_TAGS = {
  Furniture: ['#vintagefurniture', '#antiquefurniture', '#solidwood'],
  Lighting: ['#vintagelighting', '#antiquelamp', '#brasslamp'],
  Glassware: ['#vintageglass', '#depressionglass', '#glasscollector'],
  Pottery: ['#vintagepottery', '#stoneware', '#studiopottery'],
  Textiles: ['#vintagetextiles', '#quilts', '#vintagelinens'],
  Kitchenware: ['#vintagekitchen', '#farmhousekitchen', '#pyrexlove'],
  Decor: ['#vintagedecor', '#homedecor', '#eclectichome'],
  Art: ['#originalart', '#vintageart', '#gallerywall'],
  Jewelry: ['#vintagejewelry', '#estatejewelry', '#costumejewelry'],
  Books: ['#vintagebooks', '#rarebooks', '#bookstagram']
};

/** Distinct angles so a staffer posting four things a day is not repeating themselves. */
const ANGLES = {
  story: {
    label: 'The story',
    build: (i, ctx) => [
      `${i.title}${i.era ? `, ${i.era}` : ''}.`,
      i.description ? trim(i.description, 180) : null,
      i.dimensions ? `Measures ${i.dimensions}.` : null,
      ``,
      `${money(i.effective_price_cents)} — in ${ctx.dealerLine} at ${ctx.storeName}.`,
      ctx.cta
    ]
  },
  quick: {
    label: 'Quick hit',
    build: (i, ctx) => [
      `Just in: ${i.title.toLowerCase()} — ${money(i.effective_price_cents)}.`,
      ctx.pickupLine,
      ctx.cta
    ]
  },
  styling: {
    label: 'Styling idea',
    build: (i, ctx) => [
      `Looking for ${stylingHook(i)}?`,
      ``,
      `${i.title}${i.era ? ` (${i.era})` : ''} — ${money(i.effective_price_cents)}.`,
      i.condition ? `Condition: ${i.condition}.` : null,
      ctx.pickupLine,
      ctx.cta
    ]
  },
  urgency: {
    label: 'One of one',
    build: (i, ctx) => [
      `One of a kind, and once it's gone it's gone.`,
      ``,
      `${i.title} — ${money(i.effective_price_cents)}, ${ctx.storeName}.`,
      `Claim it online and we'll set it aside at the counter for you.`,
      ctx.cta
    ]
  },
  dealer: {
    label: 'Dealer spotlight',
    build: (i, ctx) => [
      `Booth spotlight: ${i.booth ? `booth ${i.booth}` : ctx.dealerLine} at ${ctx.storeName}.`,
      ``,
      `${i.title} — ${money(i.effective_price_cents)}.`,
      i.description ? trim(i.description, 140) : null,
      ctx.cta
    ]
  }
};

function stylingHook(i) {
  const map = {
    Furniture: 'a piece with actual bones',
    Lighting: 'warm light that isn\'t from a big box store',
    Glassware: 'a table that looks collected, not bought',
    Pottery: 'something handmade for the shelf',
    Textiles: 'texture that a catalogue can\'t fake',
    Kitchenware: 'a kitchen with some history in it',
    Decor: 'the thing that makes a room look like someone lives there',
    Art: 'a wall that says something',
    Jewelry: 'something nobody else will be wearing'
  };
  return map[i.category] ?? 'something you won\'t find twice';
}

/**
 * Shorten to roughly `n` characters, preferring to stop at the end of a
 * sentence. A caption that ends "…Do not…" reads like a broken machine wrote
 * it; one that ends on a full stop reads like the shop wrote it.
 */
function trim(s, n) {
  const text = String(s).trim();
  if (text.length <= n) return text;

  const window = text.slice(0, n + 40);
  const lastStop = Math.max(
    window.lastIndexOf('. '), window.lastIndexOf('! '), window.lastIndexOf('? ')
  );
  // Only honour a sentence break if it leaves a caption worth reading.
  if (lastStop >= n * 0.5) return window.slice(0, lastStop + 1);

  return text.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';
}

export function shareUrl(item, { baseUrl, channel = 'instagram', campaign = 'staff-post' }) {
  const u = new URL(`/item/${item.id}`, baseUrl);
  u.searchParams.set('utm_source', channel);
  u.searchParams.set('utm_medium', 'social');
  u.searchParams.set('utm_campaign', campaign);
  return u.toString();
}

export function hashtagsFor(item) {
  const tags = new Set(BASE_TAGS);
  for (const t of LOCATION_TAGS[item.location_slug] ?? []) tags.add(t);
  for (const t of CATEGORY_TAGS[item.category] ?? []) tags.add(t);
  for (const t of item.tags ?? []) {
    const clean = String(t).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (clean.length > 2) tags.add(`#${clean}`);
  }
  // Instagram allows 30; past ~12 it reads as spam to a human, and humans are
  // the audience for a shop this size.
  return [...tags].slice(0, 14);
}

/**
 * Build every caption variant for an item at once, so staff pick rather than
 * prompt. Choosing from five is faster than writing one.
 */
export function draftsFor(itemId, { baseUrl, channel = 'instagram' } = {}) {
  const item = getItem(itemId);
  if (!item) return null;

  const url = shareUrl(item, { baseUrl, channel });
  const storeName = item.location_name ?? 'the shop';
  const city = item.location_city ?? '';
  const dealerLine = item.dealer_name ? `${item.dealer_name}'s booth` : 'the front room';

  const pickupLine = item.pickup_only
    ? `Pickup at ${storeName}${city ? `, ${city}` : ''} — we'll help you load it.`
    : `Pickup in ${city} or we can ship it.`;

  const cta = channel === 'instagram'
    ? `Tap the link in bio to claim it — or come see it in person.`
    : `Claim it here: ${url}`;

  const ctx = { storeName, city, dealerLine, pickupLine, cta, url };
  const hashtags = hashtagsFor(item);

  const variants = Object.entries(ANGLES).map(([key, angle]) => ({
    key,
    label: angle.label,
    caption: angle.build(item, ctx).filter(l => l != null).join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    hashtags: hashtags.join(' ')
  }));

  return { item, url, hashtags, variants, channel };
}

/**
 * Shareable story card as SVG -- 1080x1920, the size Instagram/Facebook stories
 * want. SVG keeps this dependency-free; staff screenshot it or we convert
 * server-side in the real build.
 */
export function storyCardSvg(item, { baseUrl } = {}) {
  const price = money(item.effective_price_cents);
  const img = item.primary_image
    ? (item.primary_image.startsWith('http') ? item.primary_image : new URL(item.primary_image, baseUrl).toString())
    : null;
  const title = wrap(item.title, 20, 3);
  const store = (item.location_name ?? '').toUpperCase();

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs>
    <clipPath id="frame"><rect x="90" y="300" width="900" height="900" rx="8"/></clipPath>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2b2320" stop-opacity="0"/>
      <stop offset="1" stop-color="#2b2320" stop-opacity="0.55"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1920" fill="#f3ece1"/>
  <rect width="1080" height="1920" fill="url(#fade)"/>
  <text x="540" y="180" text-anchor="middle" font-family="Georgia, serif" font-size="40"
        letter-spacing="14" fill="#6b5844">${esc(store)}</text>
  <line x1="420" y1="220" x2="660" y2="220" stroke="#b08d57" stroke-width="3"/>
  ${img
    ? `<image href="${esc(img)}" x="90" y="300" width="900" height="900"
              preserveAspectRatio="xMidYMid slice" clip-path="url(#frame)"/>`
    : `<rect x="90" y="300" width="900" height="900" rx="8" fill="#e0d5c4"/>`}
  <rect x="90" y="300" width="900" height="900" rx="8" fill="none" stroke="#b08d57" stroke-width="4"/>
  ${title.map((line, i) =>
    `<text x="540" y="${1360 + i * 78}" text-anchor="middle" font-family="Georgia, serif"
           font-size="68" fill="#2b2320">${esc(line)}</text>`).join('\n  ')}
  <text x="540" y="${1380 + title.length * 78 + 40}" text-anchor="middle"
        font-family="Georgia, serif" font-size="88" fill="#7a3b2e">${esc(price)}</text>
  <text x="540" y="1740" text-anchor="middle" font-family="Helvetica, Arial, sans-serif"
        font-size="34" letter-spacing="4" fill="#6b5844">${esc(item.pickup_only ? 'PICKUP IN ' + (item.location_city ?? '').toUpperCase() : 'PICKUP OR SHIPPING')}</text>
  <text x="540" y="1810" text-anchor="middle" font-family="Helvetica, Arial, sans-serif"
        font-size="30" fill="#8a7562">Claim it online — link in bio</text>
</svg>`;
}

function wrap(text, perLine, maxLines) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > perLine && cur) { lines.push(cur); cur = w; }
    else cur = (cur + ' ' + w).trim();
    if (lines.length === maxLines) break;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s+\S*$/, '') + '…';
  }
  return lines;
}

const esc = s => String(s ?? '').replace(/[<>&"']/g, c =>
  ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

// --- saved posts ---------------------------------------------------------

export function savePost({ item_id, channel, caption, hashtags, share_url, status = 'draft', scheduled_for = null, created_by = 'staff' }) {
  const info = run(`
    INSERT INTO promo_posts (item_id, channel, caption, hashtags, share_url, status, scheduled_for, created_by)
    VALUES (:item_id, :channel, :caption, :hashtags, :share_url, :status, :scheduled_for, :created_by)`,
    { item_id, channel, caption, hashtags, share_url, status, scheduled_for, created_by });
  return get('SELECT * FROM promo_posts WHERE id = :id', { id: Number(info.lastInsertRowid) });
}

export function listPosts({ status = null, limit = 50 } = {}) {
  const where = status && status !== 'all' ? 'WHERE p.status = :status' : '';
  return all(`
    SELECT p.*, i.title AS item_title, i.primary_image, i.status AS item_status,
           l.name AS location_name
      FROM promo_posts p
      LEFT JOIN items i ON i.id = p.item_id
      LEFT JOIN locations l ON l.id = i.location_id
      ${where}
     ORDER BY p.created_at DESC LIMIT :limit`, status && status !== 'all' ? { status, limit } : { limit });
}

export function setPostStatus(id, status) {
  const stamp = status === 'posted' ? `, posted_at = datetime('now')` : '';
  run(`UPDATE promo_posts SET status = :s ${stamp} WHERE id = :id`, { s: status, id });
  return get('SELECT * FROM promo_posts WHERE id = :id', { id });
}

/**
 * What is worth posting right now. Staff should never face a blank box, so the
 * admin opens on a ranked queue: good pieces nobody has promoted yet.
 */
export function suggestions(limit = 12) {
  return all(`
    SELECT i.id, i.title, i.primary_image, i.price_cents, i.sale_price_cents,
           i.category, i.era, i.created_at, i.booth,
           l.name AS location_name, d.name AS dealer_name,
           (SELECT COUNT(*) FROM promo_posts p WHERE p.item_id = i.id) AS post_count
      FROM items i
      LEFT JOIN locations l ON l.id = i.location_id
      LEFT JOIN dealers d ON d.id = i.dealer_id
     WHERE i.status = 'available'
       AND i.primary_image IS NOT NULL
       AND (SELECT COUNT(*) FROM promo_posts p WHERE p.item_id = i.id) = 0
     ORDER BY i.featured DESC, i.price_cents DESC, i.created_at DESC
     LIMIT :limit`, { limit });
}
