// Deterministic SVG stand-ins for product photography.
//
// A demo with broken image icons loses the room. A demo with obviously random
// stock photos loses credibility. So we generate a calm, styled card per item
// from a hash of its SKU: consistent across reloads, clearly a placeholder,
// and pleasant enough that the layout reads the way the real site will.
//
// Replace these by uploading real photos in the admin -- before the pitch,
// pull a dozen shots from their Instagram so the demo shows THEIR inventory.

const PALETTES = [
  ['#e8ddc8', '#c8b394', '#8a6f4e'],
  ['#dfe3dc', '#adb9a8', '#6f7d6b'],
  ['#f0e2dc', '#d3ada0', '#96695c'],
  ['#e2e4ea', '#b0b6c6', '#6f778c'],
  ['#efe6d3', '#cbb87f', '#8d7a3f'],
  ['#e6dee6', '#bcaabb', '#7d6b7c']
];

const MOTIFS = {
  Furniture:   c => `<rect x="90" y="150" width="220" height="26" fill="${c}"/><rect x="110" y="176" width="18" height="150" fill="${c}"/><rect x="272" y="176" width="18" height="150" fill="${c}"/>`,
  Lighting:    c => `<path d="M200 110 L150 190 L250 190 Z" fill="${c}"/><rect x="195" y="190" width="10" height="130" fill="${c}"/><rect x="160" y="320" width="80" height="14" rx="7" fill="${c}"/>`,
  Glassware:   c => `<path d="M160 120 h80 l-14 90 a26 26 0 0 1 -52 0 Z" fill="${c}"/><rect x="196" y="210" width="8" height="80" fill="${c}"/><rect x="166" y="290" width="68" height="12" rx="6" fill="${c}"/>`,
  Pottery:     c => `<path d="M200 120 c-60 40 -70 130 0 180 c70 -50 60 -140 0 -180 Z" fill="${c}"/><rect x="170" y="300" width="60" height="12" rx="6" fill="${c}"/>`,
  Textiles:    c => `<path d="M110 140 q45 30 90 0 q45 -30 90 0 v170 q-45 30 -90 0 q-45 -30 -90 0 Z" fill="${c}"/>`,
  Kitchenware: c => `<rect x="140" y="170" width="120" height="110" rx="10" fill="${c}"/><rect x="255" y="200" width="55" height="14" rx="7" fill="${c}"/>`,
  Decor:       c => `<circle cx="200" cy="200" r="70" fill="${c}"/><rect x="130" y="290" width="140" height="14" rx="7" fill="${c}"/>`,
  Art:         c => `<rect x="120" y="120" width="160" height="200" fill="none" stroke="${c}" stroke-width="14"/><path d="M140 280 l45 -70 l40 45 l35 -50 l20 75 Z" fill="${c}"/>`,
  Jewelry:     c => `<circle cx="200" cy="210" r="66" fill="none" stroke="${c}" stroke-width="16"/><circle cx="200" cy="132" r="18" fill="${c}"/>`,
  Books:       c => `<rect x="130" y="150" width="40" height="170" fill="${c}"/><rect x="178" y="168" width="40" height="152" fill="${c}"/><rect x="226" y="140" width="40" height="180" fill="${c}"/>`,
  Rugs:        c => `<rect x="110" y="150" width="180" height="160" rx="4" fill="none" stroke="${c}" stroke-width="12"/><rect x="146" y="186" width="108" height="88" fill="${c}"/>`,
  Hardware:    c => `<circle cx="200" cy="210" r="52" fill="none" stroke="${c}" stroke-width="18"/><rect x="192" y="120" width="16" height="60" fill="${c}"/>`
};

const hash = s => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
};

export function placeholderSvg(seed, category = 'Decor', label = '') {
  const h = hash(String(seed));
  const [bg, mid, ink] = PALETTES[h % PALETTES.length];
  const motif = (MOTIFS[category] ?? MOTIFS.Decor)(mid);
  const rotate = (h % 7) - 3;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <rect width="400" height="400" fill="${bg}"/>
  <g transform="rotate(${rotate} 200 210)">${motif}</g>
  <rect x="14" y="14" width="372" height="372" fill="none" stroke="${ink}" stroke-opacity="0.25" stroke-width="2"/>
  <text x="200" y="368" text-anchor="middle" font-family="Georgia, serif" font-size="15"
        letter-spacing="3" fill="${ink}" fill-opacity="0.65">${escapeXml(label || category)}</text>
</svg>`;
}

const escapeXml = s => String(s ?? '').replace(/[<>&"']/g, c =>
  ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c])).toUpperCase();
