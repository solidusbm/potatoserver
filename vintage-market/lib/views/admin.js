// Staff admin.
//
// Designed around what actually happens in a booth mall on a Tuesday:
// somebody is standing on the floor with a phone. So the two highest-frequency
// actions -- "this just sold at the counter" and "list this thing I'm holding"
// -- are one tap from the front page and work on a small screen. Everything
// else is a table.

import { adminPage, e, money, when, ago, statusBadge } from './shell.js';

const img = it => it.primary_image || '/img/placeholder/none.svg';

export function login({ error, hint }) {
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Staff sign in</title><link rel="stylesheet" href="/app.css"><link rel="icon" href="/favicon.svg">
</head><body class="admin"><div class="login-shell"><div class="login-card">
  <h1 style="font-size:1.5rem">Staff sign in</h1>
  <p class="muted"><small>East End Vintage Market &amp; Vintage Comfort</small></p>
  ${error ? `<div class="notice notice-bad">${e(error)}</div>` : ''}
  <form method="post" action="/admin/login" class="stack">
    <div class="field"><label for="pin">Counter PIN</label>
      <input type="password" name="pin" id="pin" inputmode="numeric" autocomplete="off" autofocus required></div>
    <button class="btn btn-block" type="submit">Sign in</button>
  </form>
  ${hint ? `<p class="help center" style="margin-top:16px">${e(hint)}</p>` : ''}
</div></div></body></html>`;
}

export function dashboard({ staff, stats, conflicts, pickups, recentOrders, transfers, lastSync, adapterLabel, flash }) {
  return adminPage({
    title: 'Today', active: 'dash', staff, alerts: conflicts.length,
    body: `
${flash ? `<div class="notice notice-${flash.kind}">${e(flash.message)}</div>` : ''}
${conflicts.length ? `<div class="notice notice-bad">
  <strong>${conflicts.length} thing${conflicts.length === 1 ? '' : 's'} need${conflicts.length === 1 ? 's' : ''} a decision.</strong>
  The last import found something it couldn't resolve on its own. <a href="/admin/sync">Review →</a>
</div>` : ''}

<div class="stats">
  <div class="stat"><div class="n">${stats.available}</div><div class="k">On the floor, listed</div></div>
  <div class="stat ${stats.awaiting ? 'good' : ''}"><div class="n">${stats.awaiting}</div><div class="k">Waiting to be pulled</div></div>
  <div class="stat"><div class="n">${stats.on_hold}</div><div class="k">In customer carts</div></div>
  <div class="stat"><div class="n">${money(stats.week_cents)}</div><div class="k">Online, last 7 days</div></div>
  <div class="stat ${conflicts.length ? 'alert' : ''}"><div class="n">${conflicts.length}</div><div class="k">Sync conflicts</div></div>
</div>

<div class="panel">
  <div class="panel-head">
    <h2>Something just sold at the counter</h2>
    <span class="spacer"></span>
    <a class="btn btn-sm btn-brass" href="/admin/inventory/new">List a new piece</a>
  </div>
  <div class="panel-body">
    <p class="muted">Scan or type the tag number. This pulls it off the website immediately —
    before the next customer can add it to a cart.</p>
    <form method="post" action="/admin/sold" style="display:flex;gap:10px;flex-wrap:wrap">
      <input type="text" name="sku" placeholder="Tag number, e.g. D01-0001" required
             autocomplete="off" style="flex:1;min-width:220px;font-size:1.1rem">
      <button class="btn" type="submit">Mark sold in store</button>
    </form>
  </div>
</div>

<div class="admin-grid">
  <div>
    <div class="panel">
      <div class="panel-head"><h2>Orders to pull</h2><span class="spacer"></span>
        <a class="btn btn-sm btn-ghost" href="/admin/picklist">Full pick list →</a></div>
      <div class="panel-body flush">
        ${pickups.length ? `<div class="table-scroll"><table>
          <thead><tr><th></th><th>Piece</th><th>Booth</th><th>Store</th><th>Order</th><th></th></tr></thead>
          <tbody>${pickups.map(p => `<tr>
            <td class="thumb"><img src="${e(p.primary_image ?? '')}" alt=""></td>
            <td><strong>${e(p.title_snapshot)}</strong><br><small class="muted mono">${e(p.sku_snapshot)}</small></td>
            <td><strong>${e(p.booth ?? '—')}</strong></td>
            <td>${e(p.location_name ?? '')}</td>
            <td><a href="/admin/orders/${p.order_id}">${e(p.order_number)}</a><br><small class="muted">${e(p.customer_name)}</small></td>
            <td class="actions">
              <form method="post" action="/admin/line/${p.line_id}/staged"><button class="btn btn-sm btn-ghost">Pulled</button></form>
            </td>
          </tr>`).join('')}</tbody></table></div>`
          : `<div class="empty"><p>Nothing waiting. Everything ordered online has been pulled.</p></div>`}
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>Recent orders</h2><span class="spacer"></span>
        <a class="btn btn-sm btn-ghost" href="/admin/orders">All orders →</a></div>
      <div class="panel-body flush">
        ${recentOrders.length ? `<div class="table-scroll"><table>
          <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Store</th><th>Total</th><th>Status</th><th>Placed</th></tr></thead>
          <tbody>${recentOrders.map(o => `<tr>
            <td><a href="/admin/orders/${o.id}" class="mono">${e(o.order_number)}</a></td>
            <td>${e(o.customer_name)}<br><small class="muted">${e(o.phone ?? o.email)}</small></td>
            <td>${o.n_items}</td>
            <td><small>${e(o.location_names ?? '')}</small></td>
            <td>${money(o.total_cents)}</td>
            <td><span class="badge ${o.status === 'completed' ? 'badge-ok' : o.status === 'cancelled' ? 'badge-sold' : 'badge-hold'}">${e(o.status)}</span></td>
            <td><small class="muted">${ago(o.created_at)}</small></td>
          </tr>`).join('')}</tbody></table></div>`
          : `<div class="empty"><p>No online orders yet.</p></div>`}
      </div>
    </div>
  </div>

  <div>
    <div class="panel">
      <div class="panel-head"><h3>Inventory source</h3></div>
      <div class="panel-body">
        <p><strong>${e(adapterLabel)}</strong></p>
        <p class="muted"><small>Last import ${lastSync ? ago(lastSync) : 'never run'}.</small></p>
        <a class="btn btn-sm btn-ghost btn-block" href="/admin/sync">Import &amp; reconcile</a>
      </div>
    </div>

    ${transfers.length ? `<div class="panel">
      <div class="panel-head"><h3>Moving between shops</h3></div>
      <div class="panel-body flush">
        ${transfers.map(t => `<div style="padding:14px 20px;border-bottom:1px solid var(--rule)">
          <strong>${e(t.title)}</strong><br>
          <small class="muted">${e(t.from_name)} → ${e(t.to_name)}${t.order_number ? ` · ${e(t.order_number)}` : ''}</small>
          <div class="actions" style="margin-top:8px">
            ${t.status === 'requested'
              ? `<form method="post" action="/admin/transfer/${t.id}/in_transit"><button class="btn btn-sm btn-ghost">Loaded in the van</button></form>`
              : `<form method="post" action="/admin/transfer/${t.id}/arrived"><button class="btn btn-sm">Arrived</button></form>`}
          </div>
        </div>`).join('')}
      </div>
    </div>` : ''}

    <div class="panel">
      <div class="panel-head"><h3>Promote something</h3></div>
      <div class="panel-body">
        <p class="muted"><small>${stats.unpromoted} listed piece${stats.unpromoted === 1 ? ' has' : 's have'} never been posted to social.</small></p>
        <a class="btn btn-sm btn-brass btn-block" href="/admin/promo">Write today's posts</a>
      </div>
    </div>
  </div>
</div>`
  });
}

export function inventory({ staff, result, filters, locations, categories, alerts, flash }) {
  const q = extra => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, ...extra })) if (v) p.set(k, v);
    return `/admin/inventory${p.toString() ? '?' + p : ''}`;
  };

  return adminPage({
    title: 'Inventory', active: 'inv', staff, alerts,
    body: `
${flash ? `<div class="notice notice-${flash.kind}">${e(flash.message)}</div>` : ''}
<div class="panel">
  <div class="panel-head">
    <h2>Inventory</h2>
    <span class="spacer"></span>
    <a class="btn btn-sm btn-brass" href="/admin/inventory/new">List a new piece</a>
    <a class="btn btn-sm btn-ghost" href="/admin/sync">Import from a file</a>
  </div>
  <div class="panel-body">
    <form method="get" action="/admin/inventory" class="toolbar">
      <input type="search" name="q" placeholder="Search title, tag, dealer…" value="${e(filters.q ?? '')}" style="min-width:220px">
      <select name="status">
        ${['all', 'available', 'on_hold', 'sold_online', 'sold_instore', 'pulled'].map(s =>
          `<option value="${s}" ${filters.status === s ? 'selected' : ''}>${s === 'all' ? 'Any status' : e(s.replace('_', ' '))}</option>`).join('')}
      </select>
      <select name="location">
        <option value="">Both stores</option>
        ${locations.map(l => `<option value="${e(l.slug)}" ${filters.location === l.slug ? 'selected' : ''}>${e(l.name)}</option>`).join('')}
      </select>
      <select name="category">
        <option value="">All categories</option>
        ${categories.map(c => `<option value="${e(c.name)}" ${filters.category === c.name ? 'selected' : ''}>${e(c.name)}</option>`).join('')}
      </select>
      <button class="btn btn-sm" type="submit">Filter</button>
      <span class="count">${result.total} piece${result.total === 1 ? '' : 's'}</span>
    </form>
  </div>
  <div class="panel-body flush">
    <div class="table-scroll"><table>
      <thead><tr><th></th><th>Piece</th><th>Tag</th><th>Dealer / booth</th><th>Store</th><th>Price</th><th>Status</th><th>Source</th><th></th></tr></thead>
      <tbody>
      ${result.items.map(it => `<tr>
        <td class="thumb"><img src="${e(img(it))}" alt=""></td>
        <td><a href="/admin/inventory/${it.id}"><strong>${e(it.title)}</strong></a>
            ${it.featured ? ' <span class="badge badge-brass">Featured</span>' : ''}
            <br><small class="muted">${[it.era, it.category].filter(Boolean).map(e).join(' · ')}</small></td>
        <td class="mono">${e(it.sku)}</td>
        <td>${e(it.dealer_name ?? '—')}<br><small class="muted">${it.booth ? `booth ${e(it.booth)}` : ''}</small></td>
        <td><small>${e(it.location_city ?? '')}</small></td>
        <td>${money(it.effective_price_cents)}</td>
        <td>${statusBadge(it.status)}</td>
        <td><small class="muted">${e(it.external_source ?? 'manual')}</small></td>
        <td class="actions">
          ${it.status === 'available' || it.status === 'on_hold'
            ? `<form method="post" action="/admin/item/${it.id}/sold"><button class="btn btn-sm btn-ghost" title="Pull it off the site right now">Sold in store</button></form>`
            : it.status === 'sold_instore' || it.status === 'pulled'
              ? `<form method="post" action="/admin/item/${it.id}/relist"><button class="btn btn-sm btn-ghost">Relist</button></form>` : ''}
          <a class="btn btn-sm btn-ghost" href="/admin/promo?item=${it.id}">Promote</a>
        </td>
      </tr>`).join('')}
      </tbody>
    </table></div>
    ${result.items.length === 0 ? `<div class="empty"><p>Nothing matches those filters.</p></div>` : ''}
  </div>
</div>

${result.total > result.limit ? `<div class="toolbar" style="justify-content:center">
  ${Array.from({ length: Math.ceil(result.total / result.limit) }, (_, i) => {
    const on = Math.floor(result.offset / result.limit) === i;
    return on ? `<span class="btn btn-sm btn-ghost is-disabled">${i + 1}</span>`
      : `<a class="btn btn-sm btn-ghost" href="${q({ offset: i * result.limit })}">${i + 1}</a>`;
  }).join('')}
</div>` : ''}`
  });
}

export function itemForm({ staff, item, dealers, locations, alerts, history = [], flash }) {
  const isNew = !item;
  const v = (k, d = '') => e(item?.[k] ?? d);

  return adminPage({
    title: isNew ? 'New piece' : item.title, active: 'inv', staff, alerts,
    body: `
${flash ? `<div class="notice notice-${flash.kind}">${e(flash.message)}</div>` : ''}
<div class="split">
  <div>
    <div class="panel">
      <div class="panel-head"><h2>${isNew ? 'List a new piece' : 'Edit piece'}</h2>
        ${!isNew ? `<span class="spacer"></span>${statusBadge(item.status)}
        <a class="btn btn-sm btn-ghost" href="/item/${item.id}" target="_blank">View on site ↗</a>` : ''}</div>
      <div class="panel-body">
        <form method="post" action="${isNew ? '/admin/inventory/new' : `/admin/inventory/${item.id}`}" class="stack">
          <div class="field"><label for="title">What is it?</label>
            <input type="text" name="title" id="title" value="${v('title')}" required autofocus
                   placeholder="Walnut Eastlake side table"></div>

          <div class="field-row">
            <div class="field"><label for="price">Price ($)</label>
              <input type="number" name="price" id="price" step="0.01" min="0" required
                     value="${item ? (item.price_cents / 100).toFixed(2) : ''}"></div>
            <div class="field"><label for="sale_price">Reduced to ($, optional)</label>
              <input type="number" name="sale_price" id="sale_price" step="0.01" min="0"
                     value="${item?.sale_price_cents ? (item.sale_price_cents / 100).toFixed(2) : ''}"></div>
          </div>

          <div class="field-row">
            <div class="field"><label for="dealer_id">Dealer</label>
              <select name="dealer_id" id="dealer_id">
                <option value="">— none —</option>
                ${dealers.map(d => `<option value="${d.id}" ${item?.dealer_id === d.id ? 'selected' : ''}>${e(d.code)} · ${e(d.name)}${d.booth ? ` (booth ${e(d.booth)})` : ''}</option>`).join('')}
              </select></div>
            <div class="field"><label for="location_id">Which shop is it in?</label>
              <select name="location_id" id="location_id" required>
                ${locations.map(l => `<option value="${l.id}" ${item?.location_id === l.id ? 'selected' : ''}>${e(l.name)} — ${e(l.city)}</option>`).join('')}
              </select></div>
          </div>

          <div class="field-row">
            <div class="field"><label for="booth">Booth</label>
              <input type="text" name="booth" id="booth" value="${v('booth')}" placeholder="14"></div>
            <div class="field"><label for="sku">Tag number</label>
              <input type="text" name="sku" id="sku" value="${v('sku')}" placeholder="left blank = generated"></div>
          </div>

          <div class="field"><label for="description">Description</label>
            <textarea name="description" id="description"
              placeholder="What it is, what condition it's really in, anything a buyer would want to know before driving out.">${v('description')}</textarea>
            <div class="help">Honest condition notes sell antiques. Mention the chip.</div></div>

          <div class="field-row">
            <div class="field"><label for="category">Category</label>
              <input type="text" name="category" id="category" value="${v('category')}" list="cats" placeholder="Furniture">
              <datalist id="cats">${['Furniture', 'Lighting', 'Glassware', 'Pottery', 'Textiles', 'Kitchenware', 'Decor', 'Art', 'Jewelry', 'Books', 'Rugs', 'Hardware'].map(c => `<option value="${c}">`).join('')}</datalist></div>
            <div class="field"><label for="era">Era</label>
              <input type="text" name="era" id="era" value="${v('era')}" placeholder="1930s"></div>
          </div>

          <div class="field-row">
            <div class="field"><label for="condition">Condition</label>
              <input type="text" name="condition" id="condition" value="${v('condition')}" placeholder="Very good — one repaired joint"></div>
            <div class="field"><label for="dimensions">Dimensions</label>
              <input type="text" name="dimensions" id="dimensions" value="${v('dimensions')}" placeholder='28"H × 22"W × 22"D'></div>
          </div>

          <div class="field"><label for="tags">Tags (comma separated)</label>
            <input type="text" name="tags" id="tags" value="${e((item?.tags ?? []).join(', '))}" placeholder="eastlake, victorian, side table"></div>

          <div class="field"><label for="images">Photo URLs (one per line)</label>
            <textarea name="images" id="images" style="min-height:80px">${e((item?.images ?? []).join('\n'))}</textarea>
            <div class="help">Paste image links, or drop files into <span class="mono">public/uploads/</span> and reference them as <span class="mono">/uploads/name.jpg</span>.</div></div>

          <div class="panel" style="margin:0">
            <div class="panel-head"><h3>Getting it to the customer</h3></div>
            <div class="panel-body">
              <div class="check"><input type="checkbox" name="oversized" id="oversized" value="1" ${item?.oversized ? 'checked' : ''}>
                <label for="oversized">Too big or fragile to ship — pickup and local delivery only</label></div>
              <div class="check" style="margin-top:10px"><input type="checkbox" name="ship_eligible" id="ship_eligible" value="1" ${item?.ship_eligible ? 'checked' : ''}>
                <label for="ship_eligible">We can pack and ship this</label></div>
              <div class="field" style="margin-top:12px"><label for="ship_flat">Flat shipping charge ($)</label>
                <input type="number" name="ship_flat" id="ship_flat" step="0.01" min="0" style="max-width:180px"
                       value="${item?.ship_flat_cents ? (item.ship_flat_cents / 100).toFixed(2) : ''}"></div>
              <div class="check" style="margin-top:12px"><input type="checkbox" name="featured" id="featured" value="1" ${item?.featured ? 'checked' : ''}>
                <label for="featured">Feature on the home page</label></div>
            </div>
          </div>

          <button class="btn btn-block" type="submit">${isNew ? 'List it' : 'Save changes'}</button>
        </form>
      </div>
    </div>
  </div>

  <div>
    ${!isNew ? `
    <div class="panel">
      <div class="panel-head"><h3>Photo</h3></div>
      <div class="panel-body">
        <img src="${e(img(item))}" alt="" style="width:100%;border:1px solid var(--rule)">
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h3>Quick actions</h3></div>
      <div class="panel-body actions">
        ${['available', 'on_hold'].includes(item.status)
          ? `<form method="post" action="/admin/item/${item.id}/sold"><button class="btn btn-sm">Sold in store</button></form>
             <form method="post" action="/admin/item/${item.id}/pulled"><button class="btn btn-sm btn-ghost">Dealer pulled it</button></form>`
          : `<form method="post" action="/admin/item/${item.id}/relist"><button class="btn btn-sm">Put back on the floor</button></form>`}
        <a class="btn btn-sm btn-ghost" href="/admin/promo?item=${item.id}">Write a post</a>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h3>History</h3></div>
      <div class="panel-body flush">
        ${history.length ? history.map(h => `<div style="padding:9px 20px;border-bottom:1px solid var(--rule);font-size:.87rem">
          <strong>${e(h.event.replace(/_/g, ' '))}</strong>
          <span class="muted"> — ${e(h.actor)}, ${ago(h.created_at)}</span>
          ${h.detail ? `<br><small class="muted">${e(h.detail)}</small>` : ''}
        </div>`).join('') : `<div class="empty"><p>No history yet.</p></div>`}
      </div>
    </div>` : `
    <div class="panel">
      <div class="panel-head"><h3>Listing from the floor</h3></div>
      <div class="panel-body">
        <p class="muted">This form works on a phone. The fastest useful listing is:
        title, price, shop, booth, one photo. Everything else can be filled in later —
        the piece is live and sellable the moment you save.</p>
      </div>
    </div>`}
  </div>
</div>`
  });
}

export function orders({ staff, list, filters, alerts }) {
  return adminPage({
    title: 'Orders', active: 'orders', staff, alerts,
    body: `<div class="panel">
  <div class="panel-head"><h2>Orders</h2><span class="spacer"></span>
    <form method="get" action="/admin/orders" class="toolbar" style="margin:0">
      <select name="status" onchange="this.form.submit()">
        ${['open', 'all', 'reserved', 'paid', 'ready', 'completed', 'cancelled'].map(s =>
          `<option value="${s}" ${filters.status === s ? 'selected' : ''}>${s === 'open' ? 'Open orders' : s === 'all' ? 'Everything' : e(s)}</option>`).join('')}
      </select>
    </form>
  </div>
  <div class="panel-body flush">
    ${list.length ? `<div class="table-scroll"><table>
      <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Store(s)</th><th>Fulfillment</th><th>Total</th><th>Status</th><th>Placed</th></tr></thead>
      <tbody>${list.map(o => `<tr>
        <td><a href="/admin/orders/${o.id}" class="mono">${e(o.order_number)}</a></td>
        <td>${e(o.customer_name)}<br><small class="muted">${e(o.phone ?? o.email)}</small></td>
        <td>${o.n_items}</td>
        <td><small>${e(o.location_names ?? '')}</small></td>
        <td><small>${e(o.fulfillment.replace('_', ' '))}</small></td>
        <td>${money(o.total_cents)}</td>
        <td><span class="badge ${o.status === 'completed' ? 'badge-ok' : o.status === 'cancelled' ? 'badge-sold' : 'badge-hold'}">${e(o.status)}</span></td>
        <td><small class="muted">${when(o.created_at)}</small></td>
      </tr>`).join('')}</tbody></table></div>`
      : `<div class="empty"><p>No orders here yet.</p></div>`}
  </div>
</div>`
  });
}

export function orderDetail({ staff, order, alerts, flash }) {
  return adminPage({
    title: order.order_number, active: 'orders', staff, alerts,
    body: `
${flash ? `<div class="notice notice-${flash.kind}">${e(flash.message)}</div>` : ''}
<div class="split">
  <div>
    ${order.pickups.map(p => `<div class="panel">
      <div class="panel-head"><h3>${e(p.name)}</h3><span class="spacer"></span>
        <span class="badge badge-loc ${p.city === 'Comfort' ? 'comfort' : ''}">${e(p.city)}</span></div>
      <div class="panel-body flush">
        ${p.lines.map(l => `<div class="picklist-item" style="padding:14px 20px">
          <img src="${e(l.primary_image ?? '')}" alt="">
          <div>
            <strong>${e(l.title_snapshot)}</strong>
            <div class="muted"><small class="mono">${e(l.sku_snapshot)}</small>
              ${l.booth ? ` · <span class="badge">booth ${e(l.booth)}</span>` : ''}
              ${l.dealer_name ? ` · <small>${e(l.dealer_name)}</small>` : ''}</div>
            <div><small class="muted">${e(l.line_status)}</small></div>
          </div>
          <div class="right">
            <div><strong>${money(l.price_cents)}</strong></div>
            <div class="actions" style="margin-top:6px;justify-content:flex-end">
              ${l.line_status === 'awaiting' ? `<form method="post" action="/admin/line/${l.id}/staged"><button class="btn btn-sm btn-ghost">Pulled &amp; staged</button></form>` : ''}
              ${l.line_status !== 'picked_up' && l.line_status !== 'cancelled'
                ? `<form method="post" action="/admin/line/${l.id}/picked_up"><button class="btn btn-sm">Collected</button></form>` : ''}
            </div>
          </div>
        </div>`).join('')}
      </div>
    </div>`).join('')}

    ${order.transfers.length ? `<div class="panel">
      <div class="panel-head"><h3>Transfers for this order</h3></div>
      <div class="panel-body flush">
        ${order.transfers.map(t => `<div style="padding:12px 20px;border-bottom:1px solid var(--rule)">
          <strong>${e(t.title)}</strong> — ${e(t.from_name)} → ${e(t.to_name)}
          <span class="badge">${e(t.status)}</span>
        </div>`).join('')}
      </div>
    </div>` : ''}
  </div>

  <div>
    <div class="panel">
      <div class="panel-head"><h2>${e(order.order_number)}</h2><span class="spacer"></span>
        <span class="badge badge-hold">${e(order.status)}</span></div>
      <div class="panel-body">
        <p><strong>${e(order.customer_name)}</strong><br>
        <a href="mailto:${e(order.email)}">${e(order.email)}</a><br>
        ${order.phone ? `<a href="tel:${e(order.phone)}">${e(order.phone)}</a>` : ''}</p>
        <p class="muted"><small>Placed ${when(order.created_at)} · ${e(order.fulfillment.replace('_', ' '))}</small></p>
        ${order.ship_address ? `<p><small class="muted">Ship to:</small><br>${e(order.ship_address)}</p>` : ''}
        ${order.notes ? `<div class="notice notice-info"><strong>Customer note:</strong> ${e(order.notes)}</div>` : ''}

        <div class="totals">
          <div class="totals-row"><span>Subtotal</span><span>${money(order.subtotal_cents)}</span></div>
          ${order.shipping_cents ? `<div class="totals-row"><span>Shipping / delivery</span><span>${money(order.shipping_cents)}</span></div>` : ''}
          <div class="totals-row"><span>Tax</span><span>${money(order.tax_cents)}</span></div>
          <div class="totals-row grand"><span>Total</span><span>${money(order.total_cents)}</span></div>
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h3>Move it along</h3></div>
      <div class="panel-body actions">
        ${order.status === 'reserved' ? `<form method="post" action="/admin/orders/${order.id}/paid"><button class="btn btn-sm">Mark paid</button></form>` : ''}
        ${['reserved', 'paid'].includes(order.status) ? `<form method="post" action="/admin/orders/${order.id}/ready"><button class="btn btn-sm btn-ghost">Ready for pickup</button></form>` : ''}
        ${order.status !== 'completed' && order.status !== 'cancelled'
          ? `<form method="post" action="/admin/orders/${order.id}/completed"><button class="btn btn-sm btn-ghost">Complete</button></form>
             <form method="post" action="/admin/orders/${order.id}/cancelled"
                   onsubmit="return confirm('Cancel this order and put every piece back on the floor?')">
               <button class="btn btn-sm btn-danger">Cancel &amp; relist</button></form>` : ''}
      </div>
    </div>
  </div>
</div>`
  });
}

export function picklist({ staff, byLocation, alerts }) {
  return adminPage({
    title: 'Pick list', active: 'pick', staff, alerts,
    body: `
<div class="panel no-print">
  <div class="panel-head"><h2>Pick list</h2><span class="spacer"></span>
    <button class="btn btn-sm btn-ghost" onclick="window.print()">Print</button></div>
  <div class="panel-body">
    <p class="muted">Ordered by booth so you walk the floor once. Tick things off as you pull them —
    when the last line of an order is collected the order closes itself.</p>
  </div>
</div>

${byLocation.map(loc => `<div class="panel">
  <div class="panel-head"><h2>${e(loc.name)}</h2><span class="spacer"></span>
    <span class="muted">${loc.lines.length} piece${loc.lines.length === 1 ? '' : 's'} to pull</span></div>
  <div class="panel-body">
    ${loc.lines.length ? loc.lines.map(l => `<div class="picklist-item">
      <div class="booth center">${e(l.booth ?? '—')}</div>
      <div>
        <strong>${e(l.title_snapshot)}</strong>
        <div class="muted"><small class="mono">${e(l.sku_snapshot)}</small>
          ${l.dealer_name ? ` · ${e(l.dealer_name)}` : ''}</div>
        <div><small class="muted">${e(l.order_number)} · ${e(l.customer_name)}${l.phone ? ` · ${e(l.phone)}` : ''}
          ${l.line_status === 'staged' ? ' · <span class="badge badge-ok">staged</span>' : ''}</small></div>
      </div>
      <div class="actions no-print">
        ${l.line_status === 'awaiting'
          ? `<form method="post" action="/admin/line/${l.line_id}/staged?back=picklist"><button class="btn btn-sm btn-ghost">Pulled</button></form>`
          : `<form method="post" action="/admin/line/${l.line_id}/picked_up?back=picklist"><button class="btn btn-sm">Collected</button></form>`}
      </div>
    </div>`).join('')
    : `<div class="empty"><p>Nothing to pull at this shop.</p></div>`}
  </div>
</div>`).join('')}`
  });
}

export function promo({ staff, drafts, suggestions, saved, alerts, baseUrl, flash }) {
  return adminPage({
    title: 'Promote', active: 'promo', staff, alerts,
    body: `
${flash ? `<div class="notice notice-${flash.kind}">${e(flash.message)}</div>` : ''}
<div class="split">
  <div>
    ${drafts ? `
    <div class="panel">
      <div class="panel-head">
        <h2>${e(drafts.item.title)}</h2>
        <span class="spacer"></span>
        <a class="btn btn-sm btn-ghost" href="/promo/card/${drafts.item.id}.svg" target="_blank">Story card ↗</a>
      </div>
      <div class="panel-body">
        <div style="display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start;margin-bottom:18px">
          <img src="${e(img(drafts.item))}" alt="" style="width:130px;height:130px;object-fit:cover;border:1px solid var(--rule)">
          <div>
            <p style="margin:0"><strong>${money(drafts.item.effective_price_cents)}</strong> ·
            ${e(drafts.item.location_name)}${drafts.item.booth ? `, booth ${e(drafts.item.booth)}` : ''}</p>
            <p class="muted" style="margin:6px 0 0"><small>Every caption links straight to a page that can take the order:</small><br>
            <span class="mono" style="word-break:break-all">${e(drafts.url)}</span></p>
            <p style="margin:10px 0 0"><button class="btn btn-sm btn-ghost" onclick="navigator.clipboard.writeText('${e(drafts.url)}')">Copy link</button></p>
          </div>
        </div>

        <p class="muted"><small>Pick an angle, edit it to sound like you, then copy. We never auto-post —
        your voice is the reason people drive out here.</small></p>

        ${drafts.variants.map(v => `<div class="variant">
          <div class="variant-head">
            <strong>${e(v.label)}</strong>
            <span class="spacer"></span>
            <button class="btn btn-sm btn-ghost" onclick="copyVariant(this)">Copy</button>
            <form method="post" action="/admin/promo/save" style="display:inline">
              <input type="hidden" name="item_id" value="${drafts.item.id}">
              <input type="hidden" name="channel" value="${e(drafts.channel)}">
              <input type="hidden" name="caption" value="${e(v.caption)}">
              <input type="hidden" name="hashtags" value="${e(v.hashtags)}">
              <input type="hidden" name="share_url" value="${e(drafts.url)}">
              <button class="btn btn-sm btn-ghost">Save to queue</button>
            </form>
          </div>
          <pre data-copy="${e(v.caption + '\n\n' + v.hashtags)}">${e(v.caption)}</pre>
          <div class="tags">${e(v.hashtags)}</div>
        </div>`).join('')}
      </div>
    </div>` : ''}

    <div class="panel">
      <div class="panel-head"><h2>Worth posting</h2><span class="spacer"></span>
        <span class="muted"><small>Listed, photographed, never promoted</small></span></div>
      <div class="panel-body flush">
        ${suggestions.length ? `<div class="table-scroll"><table>
          <thead><tr><th></th><th>Piece</th><th>Price</th><th>Store</th><th></th></tr></thead>
          <tbody>${suggestions.map(s => `<tr>
            <td class="thumb"><img src="${e(s.primary_image ?? '')}" alt=""></td>
            <td><strong>${e(s.title)}</strong><br><small class="muted">${[s.era, s.category].filter(Boolean).map(e).join(' · ')}</small></td>
            <td>${money(s.sale_price_cents ?? s.price_cents)}</td>
            <td><small>${e(s.location_name ?? '')}</small></td>
            <td><a class="btn btn-sm btn-ghost" href="/admin/promo?item=${s.id}">Write a post</a></td>
          </tr>`).join('')}</tbody></table></div>`
          : `<div class="empty"><p>Everything listed has been promoted at least once. Good.</p></div>`}
      </div>
    </div>
  </div>

  <div>
    <div class="panel">
      <div class="panel-head"><h3>Post queue</h3></div>
      <div class="panel-body flush">
        ${saved.length ? saved.map(p => `<div style="padding:13px 20px;border-bottom:1px solid var(--rule)">
          <div style="display:flex;gap:10px;align-items:flex-start">
            ${p.primary_image ? `<img src="${e(p.primary_image)}" alt="" style="width:42px;height:42px;object-fit:cover;border:1px solid var(--rule)">` : ''}
            <div style="flex:1;min-width:0">
              <strong style="font-size:.92rem">${e(p.item_title ?? 'Item removed')}</strong>
              <span class="badge ${p.status === 'posted' ? 'badge-ok' : 'badge-hold'}">${e(p.status)}</span>
              <div class="muted"><small>${e(p.channel)} · ${ago(p.created_at)}</small></div>
              ${p.item_status && p.item_status !== 'available'
                ? `<div><small class="badge badge-sold">piece is ${e(p.item_status.replace('_', ' '))} — pull the post</small></div>` : ''}
            </div>
          </div>
          <div class="actions" style="margin-top:8px">
            <button class="btn btn-sm btn-ghost" onclick="navigator.clipboard.writeText(this.dataset.c)"
              data-c="${e(p.caption + '\n\n' + (p.hashtags ?? ''))}">Copy</button>
            ${p.status !== 'posted' ? `<form method="post" action="/admin/promo/${p.id}/posted"><button class="btn btn-sm btn-ghost">Mark posted</button></form>` : ''}
          </div>
        </div>`).join('') : `<div class="empty"><p>Nothing queued.</p></div>`}
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h3>Why this works</h3></div>
      <div class="panel-body">
        <p class="muted"><small>A photo on Instagram with no link is a dead end — someone has to DM,
        somebody has to answer, and the piece sells to whoever walked in first anyway.</small></p>
        <p class="muted"><small>Every caption here carries a link to a page that can take the order and
        hold the piece. Same post, same effort, but it converts while the shop is closed.</small></p>
      </div>
    </div>
  </div>
</div>

<script>
function copyVariant(btn) {
  const pre = btn.closest('.variant').querySelector('pre');
  navigator.clipboard.writeText(pre.dataset.copy);
  const was = btn.textContent; btn.textContent = 'Copied';
  setTimeout(() => btn.textContent = was, 1400);
}
</script>`
  });
}

export function syncPage({ staff, adapters, current, conflicts, runs, alerts, flash, result }) {
  return adminPage({
    title: 'Sync', active: 'sync', staff, alerts,
    body: `
${flash ? `<div class="notice notice-${flash.kind}">${e(flash.message)}</div>` : ''}

${result ? `<div class="notice notice-ok">
  <strong>Import finished.</strong>
  ${result.stats.created} added, ${result.stats.updated} updated, ${result.stats.sold} marked sold,
  ${result.stats.skipped} skipped, ${result.stats.conflicts} need a look.
  ${result.notes?.length ? `<br><small>${e(result.notes.join(' · '))}</small>` : ''}
</div>` : ''}

${conflicts.length ? `<div class="panel">
  <div class="panel-head"><h2>Needs a decision</h2><span class="spacer"></span>
    <span class="muted"><small>The import wouldn't guess about these</small></span></div>
  <div class="panel-body flush">
    ${conflicts.map(c => `<div style="padding:16px 20px;border-bottom:1px solid var(--rule)">
      <div style="display:flex;gap:12px;align-items:flex-start">
        ${c.primary_image ? `<img src="${e(c.primary_image)}" alt="" style="width:56px;height:56px;object-fit:cover;border:1px solid var(--rule)">` : ''}
        <div style="flex:1">
          <span class="badge">${e(c.kind.replace(/_/g, ' '))}</span>
          <p style="margin:6px 0 0">${e(c.detail)}</p>
          <div class="actions" style="margin-top:10px">
            ${c.item_id ? `
              <form method="post" action="/admin/sync/conflict/${c.id}/mark_sold"><button class="btn btn-sm">It sold — pull it</button></form>
              <form method="post" action="/admin/sync/conflict/${c.id}/keep_listed"><button class="btn btn-sm btn-ghost">Still here — keep it listed</button></form>` : ''}
            <form method="post" action="/admin/sync/conflict/${c.id}/dismiss"><button class="btn btn-sm btn-ghost">Dismiss</button></form>
          </div>
        </div>
      </div>
    </div>`).join('')}
  </div>
</div>` : ''}

<div class="panel">
  <div class="panel-head"><h2>Where inventory comes from</h2></div>
  <div class="panel-body">
    <p class="muted">One of these is the boss. Everything else in the site adapts to it —
    the choice can change later without re-keying a single piece.</p>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px">
      ${adapters.map(a => `<div class="adapter-card ${a.id === current ? 'on' : ''}">
        <h3>${e(a.label)}</h3>
        <p class="muted"><small><strong>${e(a.tagline)}</strong></small></p>
        <p style="font-size:.9rem">${e(a.description)}</p>
        <div class="caps">
          ${a.capabilities.realtime ? '<span class="badge badge-ok">near real-time</span>' : '<span class="badge">scheduled</span>'}
          ${a.capabilities.webhook ? '<span class="badge badge-ok">webhooks</span>' : ''}
          ${a.capabilities.pushSold ? '<span class="badge badge-brass">two-way</span>' : '<span class="badge">read-only</span>'}
          ${a.implemented ? '' : '<span class="badge badge-sold">needs vendor API access</span>'}
        </div>
        <p class="muted" style="margin-top:10px"><small>${e(a.effort ?? '')}</small></p>
        ${a.id === current
          ? `<p style="margin:12px 0 0"><span class="badge badge-brass">Currently in use</span></p>`
          : `<form method="post" action="/admin/sync/adapter" style="margin-top:12px">
               <input type="hidden" name="adapter" value="${e(a.id)}">
               <button class="btn btn-sm btn-ghost">Use this</button></form>`}
      </div>`).join('')}
    </div>
  </div>
</div>

<div class="split">
  <div class="panel">
    <div class="panel-head"><h2>Import a spreadsheet</h2></div>
    <div class="panel-body">
      <p class="muted">Drop in a CSV exported from anything — a POS, Excel, Google Sheets.
      Column names are matched loosely, so <span class="mono">Item</span>, <span class="mono">Booth #</span>
      and <span class="mono">PRICE</span> all land where they should.</p>

      <form method="post" action="/admin/sync/upload" enctype="text/plain" class="stack" id="csv-form">
        <div class="dropzone" id="drop">
          <p><strong>Drop a CSV here</strong></p>
          <p class="muted"><small>or click to choose a file</small></p>
          <input type="file" id="file" accept=".csv,text/csv" hidden>
        </div>
        <div class="field"><label for="csv">…or paste rows</label>
          <textarea name="csv" id="csv" style="min-height:130px;font-family:var(--mono);font-size:.82rem"
            placeholder="Item,Price,Booth #,Store,Category&#10;Oak side table,385,14,Kerrville,Furniture"></textarea></div>
        <div class="field"><label for="default_location">Default store for rows that don't say</label>
          <select name="default_location" id="default_location">
            <option value="kerrville">East End Vintage Market — Kerrville</option>
            <option value="comfort">Vintage Comfort — Comfort</option>
          </select></div>
        <div class="check"><input type="checkbox" name="dry_run" id="dry_run" value="1">
          <label for="dry_run">Dry run — tell me what would happen, change nothing</label></div>
        <button class="btn" type="submit">Import</button>
      </form>

      <p class="help" style="margin-top:14px">
        <a href="/sample-inventory.csv" download>Download a sample CSV</a> to see the shape it expects.
      </p>
    </div>
  </div>

  <div class="panel">
    <div class="panel-head"><h2>Import history</h2></div>
    <div class="panel-body flush">
      ${runs.length ? `<div class="table-scroll"><table>
        <thead><tr><th>When</th><th>Source</th><th>Added</th><th>Updated</th><th>Sold</th><th>Flagged</th><th></th></tr></thead>
        <tbody>${runs.map(r => `<tr>
          <td><small>${when(r.started_at)}</small></td>
          <td><small>${e(r.adapter)}</small></td>
          <td>${r.created_n}</td><td>${r.updated_n}</td><td>${r.sold_n}</td><td>${r.conflict_n}</td>
          <td><span class="badge ${r.status === 'ok' ? 'badge-ok' : r.status === 'error' ? 'badge-sold' : 'badge-hold'}">${e(r.status)}</span>
            ${r.message ? `<br><small class="muted">${e(r.message.slice(0, 90))}</small>` : ''}</td>
        </tr>`).join('')}</tbody></table></div>`
        : `<div class="empty"><p>No imports yet.</p></div>`}
    </div>
  </div>
</div>

<script>
const drop = document.getElementById('drop');
const file = document.getElementById('file');
const csv  = document.getElementById('csv');
drop.addEventListener('click', () => file.click());
file.addEventListener('change', () => file.files[0] && read(file.files[0]));
['dragenter','dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave','drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) read(f); });
function read(f) {
  const r = new FileReader();
  r.onload = () => { csv.value = r.result; drop.querySelector('strong').textContent = f.name + ' loaded — press Import'; };
  r.readAsText(f);
}
document.getElementById('csv-form').setAttribute('enctype', 'application/x-www-form-urlencoded');
</script>`
  });
}

export function dealersAdmin({ staff, dealers, payouts, reserved, alerts }) {
  const total = payouts.reduce((s, p) => s + (p.gross_cents ?? 0), 0);
  const pending = reserved.reduce((s, p) => s + (p.gross_cents ?? 0), 0);
  return adminPage({
    title: 'Dealers', active: 'dealers', staff, alerts,
    body: `
<div class="panel">
  <div class="panel-head"><h2>Booth dealers</h2><span class="spacer"></span>
    <span class="muted"><small>${dealers.length} across both shops</small></span></div>
  <div class="panel-body flush">
    <div class="table-scroll"><table>
      <thead><tr><th>Code</th><th>Dealer</th><th>Shop</th><th>Booth</th><th>Split</th><th>On the floor</th><th>Online</th></tr></thead>
      <tbody>${dealers.map(d => `<tr>
        <td class="mono">${e(d.code)}</td>
        <td><strong>${e(d.name)}</strong>${d.notes ? `<br><small class="muted">${e(d.notes)}</small>` : ''}</td>
        <td><small>${e(d.location_name ?? '—')}</small></td>
        <td>${e(d.booth ?? '—')}</td>
        <td>${d.split_pct}%</td>
        <td>${d.available_n} <small class="muted">of ${d.total_n}</small></td>
        <td>${d.allow_online ? '<span class="badge badge-ok">yes</span>' : '<span class="badge">in-store only</span>'}</td>
      </tr>`).join('')}</tbody>
    </table></div>
  </div>
</div>

<div class="panel">
  <div class="panel-head"><h2>Online sales by dealer</h2><span class="spacer"></span>
    <span class="muted"><small>${money(total)} collected${pending ? ` · ${money(pending)} reserved, not yet paid` : ''}</small></span></div>
  <div class="panel-body flush">
    ${payouts.length ? `<div class="table-scroll"><table>
      <thead><tr><th>Code</th><th>Dealer</th><th>Shop</th><th>Sold</th><th>Gross</th><th>Split</th><th>Dealer gets</th><th>House keeps</th></tr></thead>
      <tbody>${payouts.map(p => `<tr>
        <td class="mono">${e(p.code ?? '—')}</td>
        <td>${e(p.name ?? 'Unassigned')}</td>
        <td><small>${e(p.location_name ?? '')}</small></td>
        <td>${p.items_sold}</td>
        <td>${money(p.gross_cents)}</td>
        <td>${p.split_pct}%</td>
        <td><strong>${money(p.dealer_cents)}</strong></td>
        <td>${money(p.house_cents)}</td>
      </tr>`).join('')}</tbody>
    </table></div>`
      : `<div class="empty"><p>Nothing collected yet.</p>
         <p><small>When there is, this is the sheet you settle from — it lines up with how you already pay booth rent.</small></p></div>`}
  </div>
</div>

${reserved.length ? `<div class="panel">
  <div class="panel-head"><h2>Reserved, awaiting collection</h2><span class="spacer"></span>
    <span class="muted"><small>${money(pending)} — do not settle these until the customer has paid</small></span></div>
  <div class="panel-body flush">
    <div class="table-scroll"><table>
      <thead><tr><th>Code</th><th>Dealer</th><th>Shop</th><th>Held</th><th>Value</th><th>Dealer's share when paid</th></tr></thead>
      <tbody>${reserved.map(p => `<tr>
        <td class="mono">${e(p.code ?? '—')}</td>
        <td>${e(p.name ?? 'Unassigned')}</td>
        <td><small>${e(p.location_name ?? '')}</small></td>
        <td>${p.items_sold}</td>
        <td>${money(p.gross_cents)}</td>
        <td class="muted">${money(p.dealer_cents)}</td>
      </tr>`).join('')}</tbody>
    </table></div>
  </div>
</div>` : ''}`
  });
}

export function settings({ staff, values, locations, alerts, flash }) {
  const f = (k, label, help = '', type = 'text') => `<div class="field">
    <label for="${k}">${e(label)}</label>
    <input type="${type}" name="${k}" id="${k}" value="${e(values[k] ?? '')}">
    ${help ? `<div class="help">${e(help)}</div>` : ''}</div>`;

  return adminPage({
    title: 'Settings', active: 'settings', staff, alerts,
    body: `
${flash ? `<div class="notice notice-${flash.kind}">${e(flash.message)}</div>` : ''}
<div class="split">
  <div class="panel">
    <div class="panel-head"><h2>Shop settings</h2></div>
    <div class="panel-body">
      <form method="post" action="/admin/settings" class="stack">
        ${f('shop_name', 'Shop name')}
        ${f('shop_tagline', 'Tagline')}
        ${f('hold_minutes', 'How long a cart holds a piece (minutes)',
            'Long enough to finish checking out, short enough that a browser does not lock a piece all afternoon.', 'number')}
        ${f('tax_rate', 'Sales tax rate', 'Kerrville and Comfort are both 8.25% — enter as 0.0825.')}
        ${f('order_prefix', 'Order number prefix')}
        ${f('local_delivery_fee_cents', 'Local delivery fee (cents)', 'Kerr and Kendall counties.', 'number')}
        ${f('transfer_fee_cents', 'Store-to-store transfer fee (cents)',
            'Charge for shuttling a piece to the other shop. Zero makes it a goodwill gesture.', 'number')}
        <div class="field">
          <label for="payment_mode">How customers pay</label>
          <select name="payment_mode" id="payment_mode">
            <option value="pay_at_pickup" ${values.payment_mode === 'pay_at_pickup' ? 'selected' : ''}>Reserve online, pay at the counter</option>
            <option value="card_online" ${values.payment_mode === 'card_online' ? 'selected' : ''}>Card online (needs Stripe or Square keys)</option>
          </select>
          <div class="help">Reserve-and-pay-at-pickup is the safer default for one-of-a-kind stock — there is nothing to refund when a piece sells twice.</div>
        </div>
        <button class="btn" type="submit">Save settings</button>
      </form>
    </div>
  </div>

  <div>
    <div class="panel">
      <div class="panel-head"><h2>Stores</h2></div>
      <div class="panel-body flush">
        ${locations.map(l => `<div style="padding:16px 20px;border-bottom:1px solid var(--rule)">
          <strong>${e(l.name)}</strong><br>
          <small class="muted">${e(l.street)}, ${e(l.city)}, TX ${e(l.zip)} · ${e(l.phone ?? '')}</small>
          <div><small class="muted">${Object.entries(l.hours).filter(([, h]) => h !== 'Closed').length} open days · tax ${(l.tax_rate * 100).toFixed(2)}%</small></div>
        </div>`).join('')}
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>Reset the demo</h2></div>
      <div class="panel-body">
        <p class="muted"><small>Wipes orders, listings and imports and reloads the sample floor.
        Useful right before a meeting.</small></p>
        <form method="post" action="/admin/reset"
              onsubmit="return confirm('Wipe everything and reload the sample inventory?')">
          <button class="btn btn-sm btn-danger">Reset demo data</button>
        </form>
      </div>
    </div>
  </div>
</div>`
  });
}
