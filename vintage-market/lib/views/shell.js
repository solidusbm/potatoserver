import { escapeHtml as e } from '../http.js';

export { e };

export const money = c =>
  c == null ? '—' : `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: (c % 100 ? 2 : 0), maximumFractionDigits: 2 })}`;

export const when = ts => {
  if (!ts) return '—';
  const d = new Date(ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z');
  if (Number.isNaN(+d)) return ts;
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};

export const ago = ts => {
  if (!ts) return 'never';
  const d = new Date(ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z');
  const mins = Math.floor((Date.now() - +d) / 60000);
  if (Number.isNaN(mins)) return ts;
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
  return `${Math.floor(mins / 1440)}d ago`;
};

export const STATUS_LABEL = {
  available: ['Available', 'badge-ok'],
  on_hold: ['In a cart', 'badge-hold'],
  sold_online: ['Sold online', 'badge-sold'],
  sold_instore: ['Sold in store', 'badge-sold'],
  pulled: ['Pulled', 'badge'],
  transferring: ['In transit', 'badge-brass']
};

export const statusBadge = s => {
  const [label, cls] = STATUS_LABEL[s] ?? [s, 'badge'];
  return `<span class="badge ${cls}">${e(label)}</span>`;
};

export const locBadge = item =>
  `<span class="badge badge-loc ${item.location_slug === 'comfort' ? 'comfort' : ''}">${e(item.location_city ?? item.location_name ?? '')}</span>`;

/** Storefront chrome. */
export function page({ title, body, cartCount = 0, active = '', shopName = 'East End Vintage Market', demo = true, head = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(title)} — ${e(shopName)}</title>
<link rel="stylesheet" href="/app.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${head}
</head>
<body>
${demo ? `<div class="ribbon">Prototype built by PotatoServer for East End Vintage Market &amp; Vintage Comfort — inventory and photography are placeholders. <a href="/admin">Staff admin →</a></div>` : ''}
<header class="masthead">
  <div class="masthead-inner">
    <a class="brand" href="/">East End Vintage Market<small>Kerrville &amp; Comfort, Texas</small></a>
    <nav class="nav">
      <a href="/shop" class="${active === 'shop' ? 'on' : ''}">Shop</a>
      <a href="/shop?sort=newest" class="${active === 'new' ? 'on' : ''}">New arrivals</a>
      <a href="/visit" class="${active === 'visit' ? 'on' : ''}">Visit</a>
      <a href="/dealers" class="${active === 'dealers' ? 'on' : ''}">Our dealers</a>
      <a class="cart-pill" href="/cart">Cart${cartCount ? ` <b>${cartCount}</b>` : ''}</a>
    </nav>
  </div>
</header>
${body}
<footer class="site">
  <div class="wrap">
    <div class="footer-grid">
      <div>
        <h4>East End Vintage Market</h4>
        <p>1712 Water St<br>Kerrville, TX 78028<br>(830) 955-5882</p>
      </div>
      <div>
        <h4>Vintage Comfort</h4>
        <p>402 Seventh St<br>Comfort, TX 78013<br>(830) 995-2846</p>
      </div>
      <div>
        <h4>Hours — both stores</h4>
        <p>Tue – Sat &nbsp;10am – 5pm<br>Sunday &nbsp;12pm – 4pm<br>Closed Monday</p>
      </div>
      <div>
        <h4>Online orders</h4>
        <ul>
          <li><a href="/visit">Pickup &amp; directions</a></li>
          <li><a href="/order-lookup">Find my order</a></li>
          <li><a href="/shop?ship=1">Items we can ship</a></li>
        </ul>
      </div>
    </div>
    <p class="demo-note">Demonstration prototype. Every piece is one of a kind — when something sells on the floor it comes off the site within seconds.</p>
  </div>
</footer>
</body>
</html>`;
}

/** Admin chrome. */
export function adminPage({ title, body, active = '', staff = null, alerts = 0, head = '' }) {
  const tab = (href, key, label, badge = 0) =>
    `<a href="${href}" class="${active === key ? 'on' : ''}">${e(label)}${badge ? ` <span class="chip">${badge}</span>` : ''}</a>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(title)} — Admin</title>
<link rel="stylesheet" href="/app.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${head}
</head>
<body class="admin">
<div class="admin-bar">
  <div class="admin-bar-inner">
    <a class="brand" href="/admin">East End · Admin</a>
    ${tab('/admin', 'dash', 'Today')}
    ${tab('/admin/inventory', 'inv', 'Inventory')}
    ${tab('/admin/orders', 'orders', 'Orders')}
    ${tab('/admin/picklist', 'pick', 'Pick list')}
    ${tab('/admin/promo', 'promo', 'Promote')}
    ${tab('/admin/sync', 'sync', 'Sync', alerts)}
    ${tab('/admin/dealers', 'dealers', 'Dealers')}
    ${tab('/admin/settings', 'settings', 'Settings')}
    <span class="spacer"></span>
    <span class="who">${staff ? e(staff.name) : ''}</span>
    <a href="/" target="_blank">View site ↗</a>
    <a href="/admin/logout">Sign out</a>
  </div>
</div>
<div class="admin-wrap">
${body}
</div>
</body>
</html>`;
}

export const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="8" fill="#2b2320"/>
<text x="32" y="44" text-anchor="middle" font-family="Georgia, serif" font-size="34" fill="#e8c98a">E</text>
</svg>`;
