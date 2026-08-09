// Customer-facing pages.

import { page, e, money, statusBadge, locBadge } from './shell.js';

const img = it => it.primary_image || (it.images?.[0]) || '/img/placeholder/none.svg';

export function itemCard(it) {
  const held = it.status === 'on_hold';
  return `<a class="card" href="/item/${it.id}">
    <div class="card-img">
      <img src="${e(img(it))}" alt="${e(it.title)}" loading="lazy">
      ${locBadge(it)}
      ${held ? `<span class="badge badge-hold badge-corner">In a cart</span>` : ''}
      ${it.on_sale ? `<span class="badge badge-brass badge-corner">Reduced</span>` : ''}
    </div>
    <div class="card-body">
      <span class="card-title">${e(it.title)}</span>
      <span class="card-meta">${[it.era, it.category].filter(Boolean).map(e).join(' · ')}</span>
      <span class="card-price">
        ${it.on_sale ? `<span class="was">${money(it.price_cents)}</span>` : ''}${money(it.effective_price_cents)}
      </span>
    </div>
  </a>`;
}

export function home({ featured, recent, locations, cartCount, categories }) {
  return page({
    title: 'Antiques & vintage in Kerrville and Comfort',
    cartCount,
    active: '',
    body: `
<section class="hero">
  <div class="wrap hero-grid">
    <div>
      <h1>Twenty Hill Country dealers,<br>two shops, one of everything.</h1>
      <p class="lede">Furniture, lighting, glass and oddities from across the Texas Hill Country —
      curated at our Kerrville market and our new shop on the edge of Comfort's High Street district.
      Every piece here is the only one. Claim it online and we'll set it aside at the counter.</p>
      <p style="margin-top:26px">
        <a class="btn" href="/shop">Browse everything</a>
        <a class="btn btn-ghost" href="/visit" style="margin-left:8px">Plan a visit</a>
      </p>
    </div>
    <div class="hero-stores">
      ${locations.map(l => `
      <div class="store-card">
        <h3>${e(l.name)}</h3>
        <p class="addr">${e(l.street)}, ${e(l.city)}, TX ${e(l.zip)}<br>
        ${e(l.phone ?? '')} · Tue–Sat 10–5, Sun 12–4</p>
        <p style="margin:10px 0 0"><a href="/shop?location=${e(l.slug)}">Shop what's in ${e(l.city)} →</a></p>
      </div>`).join('')}
    </div>
  </div>
</section>

${featured.length ? `
<section class="section">
  <div class="wrap">
    <div class="section-head">
      <h2>Statement pieces</h2>
      <a href="/shop?sort=price_desc">All furniture →</a>
    </div>
    <div class="grid">${featured.map(itemCard).join('')}</div>
  </div>
</section>` : ''}

<hr class="rule">

<section class="section">
  <div class="wrap">
    <div class="section-head">
      <h2>Just unpacked</h2>
      <a href="/shop?sort=newest">All new arrivals →</a>
    </div>
    <div class="grid">${recent.map(itemCard).join('')}</div>
  </div>
</section>

<section class="section" style="background:var(--paper);border-top:1px solid var(--rule)">
  <div class="wrap">
    <div class="section-head"><h2>Browse by category</h2></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px">
      ${categories.map(c => `<a class="card" href="/shop?category=${encodeURIComponent(c.name)}" style="padding:16px 18px">
        <span class="card-title">${e(c.name)}</span>
        <span class="card-meta">${c.n} piece${c.n === 1 ? '' : 's'}</span>
      </a>`).join('')}
    </div>
  </div>
</section>`
  });
}

export function shop({ result, filters, categories, locations, cartCount }) {
  const q = extra => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, ...extra })) {
      if (v != null && v !== '' && k !== 'offset') p.set(k, v);
    }
    return `/shop${p.toString() ? '?' + p : ''}`;
  };

  const pages = Math.ceil(result.total / result.limit);
  const current = Math.floor(result.offset / result.limit);

  return page({
    title: 'Shop',
    cartCount,
    active: 'shop',
    body: `<div class="wrap layout">
  <aside class="filters">
    <form action="/shop" method="get">
      <input type="search" name="q" placeholder="Search the floor…" value="${e(filters.q ?? '')}">
      ${filters.location ? `<input type="hidden" name="location" value="${e(filters.location)}">` : ''}
    </form>

    <h3>Store</h3>
    <ul>
      <li><a href="${q({ location: '' })}" class="${!filters.location ? 'on' : ''}">Both shops</a></li>
      ${locations.map(l => `<li><a href="${q({ location: l.slug })}" class="${filters.location === l.slug ? 'on' : ''}">${e(l.city)}</a></li>`).join('')}
    </ul>

    <h3>Category</h3>
    <ul>
      <li><a href="${q({ category: '' })}" class="${!filters.category ? 'on' : ''}">Everything</a></li>
      ${categories.map(c => `<li><a href="${q({ category: c.name })}" class="${filters.category === c.name ? 'on' : ''}">${e(c.name)}<span class="n">${c.n}</span></a></li>`).join('')}
    </ul>

    <h3>Getting it home</h3>
    <ul>
      <li><a href="${q({ ship: filters.ship ? '' : '1' })}" class="${filters.ship ? 'on' : ''}">Can be shipped</a></li>
    </ul>

    <h3>Price</h3>
    <ul>
      <li><a href="${q({ minPrice: '', maxPrice: '75' })}">Under $75</a></li>
      <li><a href="${q({ minPrice: '75', maxPrice: '250' })}">$75 – $250</a></li>
      <li><a href="${q({ minPrice: '250', maxPrice: '750' })}">$250 – $750</a></li>
      <li><a href="${q({ minPrice: '750', maxPrice: '' })}">$750 and up</a></li>
      ${(filters.minPrice || filters.maxPrice) ? `<li><a href="${q({ minPrice: '', maxPrice: '' })}">Any price</a></li>` : ''}
    </ul>
  </aside>

  <div>
    <div class="toolbar">
      <span class="count">${result.total} piece${result.total === 1 ? '' : 's'}${filters.q ? ` matching “${e(filters.q)}”` : ''}</span>
      <form method="get" action="/shop">
        ${Object.entries(filters).filter(([k, v]) => v && k !== 'sort' && k !== 'offset')
          .map(([k, v]) => `<input type="hidden" name="${e(k)}" value="${e(v)}">`).join('')}
        <select name="sort" onchange="this.form.submit()">
          <option value="">Curated order</option>
          <option value="newest" ${filters.sort === 'newest' ? 'selected' : ''}>Newest first</option>
          <option value="price_asc" ${filters.sort === 'price_asc' ? 'selected' : ''}>Price, low to high</option>
          <option value="price_desc" ${filters.sort === 'price_desc' ? 'selected' : ''}>Price, high to low</option>
          <option value="title" ${filters.sort === 'title' ? 'selected' : ''}>A – Z</option>
        </select>
      </form>
    </div>

    ${result.items.length
      ? `<div class="grid">${result.items.map(itemCard).join('')}</div>`
      : `<div class="empty"><p><strong>Nothing matches that yet.</strong></p>
         <p>Our floor turns over weekly — try a wider search, or <a href="/visit">come see us</a>.</p></div>`}

    ${pages > 1 ? `<div class="toolbar" style="margin-top:34px;justify-content:center">
      ${Array.from({ length: pages }, (_, i) =>
        i === current
          ? `<span class="btn btn-sm btn-ghost is-disabled">${i + 1}</span>`
          : `<a class="btn btn-sm btn-ghost" href="${q({})}${q({}).includes('?') ? '&' : '?'}offset=${i * result.limit}">${i + 1}</a>`
      ).join('')}
    </div>` : ''}
  </div>
</div>`
  });
}

export function itemPage({ item, related, cartCount, flash }) {
  const sold = ['sold_online', 'sold_instore', 'pulled'].includes(item.status);
  const held = item.status === 'on_hold';

  const spec = [
    ['Era', item.era],
    ['Condition', item.condition],
    ['Dimensions', item.dimensions],
    ['Materials', item.materials],
    ['Category', item.category],
    ['Dealer', item.dealer_name ? `${item.dealer_name}${item.booth ? `, booth ${item.booth}` : ''}` : null],
    ['Item no.', item.sku]
  ].filter(([, v]) => v);

  return page({
    title: item.title,
    cartCount,
    body: `<div class="wrap item-layout">
  <div>
    <div class="gallery-main"><img id="hero" src="${e(img(item))}" alt="${e(item.title)}"></div>
    ${item.images.length > 1 ? `<div class="gallery-thumbs">
      ${item.images.map((src, i) => `<img src="${e(src)}" alt="" class="${i === 0 ? 'on' : ''}"
        onclick="document.getElementById('hero').src=this.src;
                 document.querySelectorAll('.gallery-thumbs img').forEach(t=>t.classList.remove('on'));
                 this.classList.add('on')">`).join('')}
    </div>` : ''}
  </div>

  <div>
    <p class="tiny">${locBadge(item)} ${item.category ? e(item.category) : ''}</p>
    <h1>${e(item.title)}</h1>
    <div class="item-price">
      ${item.on_sale ? `<span class="was" style="text-decoration:line-through;color:var(--ink-soft);font-size:.7em">${money(item.price_cents)}</span> ` : ''}
      ${money(item.effective_price_cents)}
    </div>

    ${flash ? `<div class="notice notice-${flash.kind}">${e(flash.message)}</div>` : ''}

    ${sold ? `<div class="notice notice-bad">
        <strong>This one's gone.</strong> ${item.status === 'sold_instore'
          ? 'It sold in the shop. One of a kind means first come, first served.'
          : 'It has already been claimed.'}
      </div>
      <a class="btn btn-ghost btn-block" href="/shop?category=${encodeURIComponent(item.category ?? '')}">See similar pieces</a>`
      : held ? `<div class="notice notice-warn">
        <strong>Someone has this in their cart.</strong> Holds expire automatically — if it comes free it will be buyable again here.
      </div>
      <button class="btn btn-block is-disabled" disabled>Currently on hold</button>`
      : `<form method="post" action="/cart/add">
        <input type="hidden" name="item_id" value="${item.id}">
        <button class="btn btn-block" type="submit">Claim this piece</button>
      </form>
      <p class="help center" style="margin-top:9px">Holds it for 45 minutes while you check out. No charge until you collect it.</p>`}

    <div class="pickup-box">
      <h4>Where it is right now</h4>
      <p><strong>${e(item.location_name)}</strong> — ${e(item.location_city)}, TX${item.booth ? `, booth ${e(item.booth)}` : ''}.</p>
      ${item.pickup_only
        ? `<p>Pickup at this shop only — it's too large or too fragile to ship safely. We'll help you load it.</p>`
        : `<p>Collect it in ${e(item.location_city)}, or we can pack and ship it for ${money(item.ship_flat_cents ?? 0)}.</p>`}
      <p class="muted"><small>Buying from both shops? At checkout you can have everything brought to one location.</small></p>
    </div>

    ${item.description ? `<p style="font-size:1.02rem;line-height:1.7">${e(item.description)}</p>` : ''}

    <dl class="spec">
      ${spec.map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(v)}</dd>`).join('')}
    </dl>

    <p class="muted"><small>Condition notes are written by the dealer who owns the booth. Antiques are sold as found —
    if you'd like more photos or measurements before you drive out, call ${e(item.location_name)} and ask about item ${e(item.sku)}.</small></p>
  </div>
</div>

${related.length ? `<section class="section" style="background:var(--paper);border-top:1px solid var(--rule)">
  <div class="wrap">
    <div class="section-head"><h2>More like this</h2></div>
    <div class="grid">${related.map(itemCard).join('')}</div>
  </div>
</section>` : ''}`
  });
}

export function cartPage({ cart, locations, cartCount, flash }) {
  if (!cart.lines.length) {
    return page({
      title: 'Your cart', cartCount, body: `<div class="wrap-narrow section">
      <h1>Your cart is empty</h1>
      ${cart.lost.length ? `<div class="notice notice-warn">
        ${cart.lost.map(l => `<div>${e(l.title)} — ${l.reason === 'expired' ? 'your hold expired' : 'sold before you checked out'}.</div>`).join('')}
      </div>` : ''}
      <p class="muted">Pieces you claim are held for 45 minutes so nobody else can buy them while you decide.</p>
      <a class="btn" href="/shop">Browse the floor</a>
    </div>` });
  }

  const groups = cart.groups;
  return page({
    title: 'Your cart',
    cartCount,
    body: `<div class="wrap-narrow section">
  <h1>Your cart</h1>
  ${flash ? `<div class="notice notice-${flash.kind}">${e(flash.message)}</div>` : ''}
  ${cart.lost.length ? `<div class="notice notice-warn">
    ${cart.lost.map(l => `<div><strong>${e(l.title)}</strong> — ${l.reason === 'expired' ? 'hold expired and it went back on the floor' : 'sold before you checked out'}.</div>`).join('')}
  </div>` : ''}

  ${groups.length > 1 ? `<div class="notice notice-info">
    Your pieces are in <strong>two different shops</strong> — ${groups.map(g => e(g.city)).join(' and ')}, about 18 miles apart.
    You can collect from each, or ask us to bring everything to one counter. Choose at checkout.
  </div>` : ''}

  ${groups.map(g => `<div class="loc-group">
    <div class="loc-group-head">
      <h3>${e(g.location_name)}</h3>
      <span class="muted">${e(g.city)}, TX</span>
      <span class="spacer" style="margin-left:auto"></span>
      <strong>${money(g.subtotal_cents)}</strong>
    </div>
    <div class="loc-group-body">
      ${g.lines.map(l => `<div class="cart-line">
        <img src="${e(img(l))}" alt="">
        <div>
          <h4><a href="/item/${l.id}" style="text-decoration:none;color:inherit">${e(l.title)}</a></h4>
          <div class="muted"><small>${[l.era, l.category].filter(Boolean).map(e).join(' · ')}${l.booth ? ` · booth ${e(l.booth)}` : ''}</small></div>
          <div><small class="muted">${l.pickup_only ? 'Pickup only — too large to ship' : 'Can be shipped'}</small></div>
        </div>
        <div class="right">
          <div><strong>${money(l.effective_price_cents)}</strong></div>
          <form method="post" action="/cart/remove" style="margin-top:6px">
            <input type="hidden" name="item_id" value="${l.id}">
            <button class="btn btn-sm btn-ghost" type="submit">Release</button>
          </form>
        </div>
      </div>`).join('')}
    </div>
  </div>`).join('')}

  <div class="totals">
    <div class="totals-row"><span>Subtotal</span><span>${money(cart.subtotal_cents)}</span></div>
    <div class="totals-row muted"><span>Tax &amp; fulfillment</span><span>calculated at checkout</span></div>
    <div class="totals-row grand"><span>Total so far</span><span>${money(cart.subtotal_cents)}</span></div>
  </div>

  <p style="margin-top:24px">
    <a class="btn btn-block" href="/checkout">Continue to checkout</a>
  </p>
  <p class="center"><a href="/shop">Keep looking</a></p>
</div>`
  });
}

export function checkoutPage({ cart, locations, cartCount, error }) {
  const groups = cart.groups;
  const shippable = cart.lines.every(l => !l.pickup_only);

  return page({
    title: 'Checkout',
    cartCount,
    body: `<div class="wrap-narrow section">
  <h1>Checkout</h1>
  ${error ? `<div class="notice notice-bad"><strong>${e(error.message)}</strong>
    ${error.conflicts?.length ? `<ul style="margin:8px 0 0 18px">${error.conflicts.map(c =>
      `<li>${e(c.title)} — ${c.status === 'pickup_only' ? 'cannot be shipped' : 'no longer available'}</li>`).join('')}</ul>` : ''}
  </div>` : ''}

  <form method="post" action="/checkout" class="stack" id="checkout-form">
    <div class="panel">
      <div class="panel-head"><h3>How would you like to get it?</h3></div>
      <div class="panel-body">
        <label class="choice on" id="c-pickup">
          <div class="check">
            <input type="radio" name="fulfillment" value="pickup" checked onchange="fulfil(this)">
            <div>
              <label>Pick up in store</label>
              <div class="help">Free. We hold paid or reserved pieces for 7 days.</div>
            </div>
          </div>
        </label>

        <label class="choice" id="c-ship">
          <div class="check">
            <input type="radio" name="fulfillment" value="ship" onchange="fulfil(this)" ${shippable ? '' : 'disabled'}>
            <div>
              <label>Ship to me</label>
              <div class="help">${shippable
                ? `Packed and shipped from the shop. Flat rate per item, shown below.`
                : `Not available — your cart has a piece that's too large or fragile to ship.`}</div>
            </div>
          </div>
        </label>

        <label class="choice" id="c-delivery">
          <div class="check">
            <input type="radio" name="fulfillment" value="local_delivery" onchange="fulfil(this)">
            <div>
              <label>Local delivery — Kerr &amp; Kendall counties</label>
              <div class="help">$45 flat. We'll call to arrange a day. Furniture welcome.</div>
            </div>
          </div>
        </label>
      </div>
    </div>

    <div class="panel" id="pickup-block">
      <div class="panel-head"><h3>Where you'll collect</h3></div>
      <div class="panel-body">
        ${groups.length > 1 ? `
          <p class="muted">Your pieces are split between both shops. Pick one:</p>
          <label class="choice on">
            <div class="check">
              <input type="radio" name="consolidate_to" value="" checked onchange="pick(this)">
              <div>
                <label>I'll collect from each shop</label>
                <div class="help">${groups.map(g => `${g.lines.length} piece${g.lines.length === 1 ? '' : 's'} in ${e(g.city)}`).join(', ')}. Nothing to move, ready today.</div>
              </div>
            </div>
          </label>
          ${locations.map(l => `<label class="choice">
            <div class="check">
              <input type="radio" name="consolidate_to" value="${l.id}" onchange="pick(this)">
              <div>
                <label>Bring everything to ${e(l.name)}, ${e(l.city)}</label>
                <div class="help">We shuttle between the shops a couple of times a week — allow 2–4 days, and we'll text when it lands.</div>
              </div>
            </div>
          </label>`).join('')}
        ` : `
          <p><strong>${e(groups[0].location_name)}</strong><br>
          <span class="muted">${e(groups[0].city)}, TX — ready as soon as you are.</span></p>
          <input type="hidden" name="consolidate_to" value="">
        `}
      </div>
    </div>

    <div class="panel" id="ship-block" style="display:none">
      <div class="panel-head"><h3>Shipping address</h3></div>
      <div class="panel-body">
        <div class="field"><label for="ship_address">Full address</label>
          <textarea name="ship_address" id="ship_address" placeholder="Name, street, city, state, ZIP"></textarea></div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h3>Your details</h3></div>
      <div class="panel-body">
        <div class="field-row">
          <div class="field"><label for="customer_name">Name</label>
            <input type="text" name="customer_name" id="customer_name" required></div>
          <div class="field"><label for="phone">Phone</label>
            <input type="tel" name="phone" id="phone" placeholder="So we can call about pickup"></div>
        </div>
        <div class="field"><label for="email">Email</label>
          <input type="email" name="email" id="email" required></div>
        <div class="field"><label for="notes">Anything we should know?</label>
          <textarea name="notes" id="notes" style="min-height:70px" placeholder="Collection day, gift wrap, questions about condition…"></textarea></div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h3>Total</h3></div>
      <div class="panel-body">
        ${cart.lines.map(l => `<div class="totals-row">
          <span>${e(l.title)} <small class="muted">${e(l.location_city)}</small></span>
          <span>${money(l.effective_price_cents)}</span>
        </div>`).join('')}
        <div class="totals">
          <div class="totals-row"><span>Subtotal</span><span>${money(cart.subtotal_cents)}</span></div>
          <div class="totals-row"><span>Sales tax (8.25%)</span><span>${money(Math.round(cart.subtotal_cents * 0.0825))}</span></div>
          <div class="totals-row grand"><span>Due at pickup</span><span>${money(cart.subtotal_cents + Math.round(cart.subtotal_cents * 0.0825))}</span></div>
        </div>
        <p class="help">Shipping or delivery charges are added to the final total if you chose those options.</p>
      </div>
    </div>

    <button class="btn btn-block" type="submit">Reserve these pieces</button>
    <p class="center muted"><small>No card needed now — you pay at the counter when you collect.
    This is how we keep one-of-a-kind stock honest: nothing is charged for something already sold.</small></p>
  </form>
</div>

<script>
function fulfil(input) {
  document.querySelectorAll('#checkout-form .panel:first-of-type .choice')
    .forEach(c => c.classList.toggle('on', c.contains(input) && input.checked));
  document.getElementById('ship-block').style.display = input.value === 'ship' ? '' : 'none';
  document.getElementById('pickup-block').style.display = input.value === 'pickup' ? '' : 'none';
}
function pick(input) {
  document.querySelectorAll('#pickup-block .choice')
    .forEach(c => c.classList.toggle('on', c.contains(input)));
}
</script>`
  });
}

export function confirmation({ order, cartCount }) {
  return page({
    title: `Order ${order.order_number}`,
    cartCount,
    body: `<div class="wrap-narrow section">
  <div class="notice notice-ok"><strong>Reserved.</strong> We've taken these off the floor and set them aside for you.</div>
  <h1>Order ${e(order.order_number)}</h1>
  <p class="muted">A confirmation is on its way to ${e(order.email)}. Bring the order number — or just your name — when you come.</p>

  ${order.pickups.map(p => `<div class="loc-group">
    <div class="loc-group-head">
      <h3>Collect at ${e(p.name)}</h3>
      <span class="spacer" style="margin-left:auto"></span>
      <span class="badge badge-loc ${p.city === 'Comfort' ? 'comfort' : ''}">${e(p.city)}</span>
    </div>
    <div class="loc-group-body">
      <p><strong>${e(p.street)}</strong>, ${e(p.city)}, TX ${e(p.zip)}<br>
      ${e(p.phone ?? '')} · Tue–Sat 10–5, Sun 12–4</p>
      ${p.instructions ? `<p class="muted"><small>${e(p.instructions)}</small></p>` : ''}
      ${p.lines.map(l => `<div class="cart-line">
        <img src="${e(l.primary_image ?? '')}" alt="">
        <div>
          <h4>${e(l.title_snapshot)}</h4>
          <div class="muted"><small>${e(l.sku_snapshot)}${l.booth ? ` · booth ${e(l.booth)}` : ''}</small></div>
          ${l.in_transit_from ? `<div><span class="badge badge-brass">On its way from ${e(l.in_transit_from)}</span></div>` : ''}
        </div>
        <div class="right"><strong>${money(l.price_cents)}</strong></div>
      </div>`).join('')}
    </div>
  </div>`).join('')}

  ${order.transfers.length ? `<div class="notice notice-info">
    <strong>Moving between shops:</strong>
    ${order.transfers.map(t => `<div>${e(t.title)} — ${e(t.from_name)} → ${e(t.to_name)}. We'll text when it arrives (2–4 days).</div>`).join('')}
  </div>` : ''}

  <div class="totals">
    <div class="totals-row"><span>Subtotal</span><span>${money(order.subtotal_cents)}</span></div>
    ${order.shipping_cents ? `<div class="totals-row"><span>${order.fulfillment === 'ship' ? 'Shipping' : 'Delivery'}</span><span>${money(order.shipping_cents)}</span></div>` : ''}
    <div class="totals-row"><span>Sales tax</span><span>${money(order.tax_cents)}</span></div>
    <div class="totals-row grand"><span>${order.payment_mode === 'pay_at_pickup' ? 'Due at pickup' : 'Paid'}</span><span>${money(order.total_cents)}</span></div>
  </div>

  <p style="margin-top:28px"><a class="btn btn-ghost" href="/shop">Keep browsing</a>
  <a class="btn btn-ghost" href="/order/${e(order.order_number)}" style="margin-left:8px">View this order later</a></p>
</div>`
  });
}

export function visit({ locations, cartCount }) {
  return page({
    title: 'Visit us', cartCount, active: 'visit',
    body: `<div class="wrap section">
  <h1>Two shops, eighteen miles apart</h1>
  <p class="lede muted" style="max-width:56ch">Both are worth the drive, and they carry different things.
  Kerrville is the bigger floor with more furniture. Comfort sits two blocks off High Street,
  so you can make a day of the whole antique district.</p>

  <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr));margin-top:34px">
    ${locations.map(l => `<div class="card" style="padding:26px 28px">
      <h2 style="margin-bottom:4px">${e(l.name)}</h2>
      <p class="muted">${e(l.street)}<br>${e(l.city)}, TX ${e(l.zip)}<br>${e(l.phone ?? '')}</p>
      <h4 class="tiny" style="margin-top:18px">Hours</h4>
      <table style="font-size:.88rem">
        ${Object.entries(l.hours).map(([d, h]) =>
          `<tr><td style="padding:3px 12px 3px 0;border:0">${e(d)}</td><td style="padding:3px 0;border:0" class="muted">${e(h)}</td></tr>`).join('')}
      </table>
      ${l.pickup_instructions ? `<h4 class="tiny" style="margin-top:18px">Picking up an online order</h4>
      <p style="font-size:.92rem">${e(l.pickup_instructions)}</p>` : ''}
      <p style="margin-top:16px">
        <a class="btn btn-ghost btn-sm" href="https://maps.google.com/?q=${encodeURIComponent(`${l.street}, ${l.city}, TX ${l.zip}`)}" target="_blank" rel="noopener">Directions ↗</a>
        <a class="btn btn-ghost btn-sm" href="/shop?location=${e(l.slug)}" style="margin-left:6px">Shop this store</a>
      </p>
    </div>`).join('')}
  </div>

  <div class="panel" style="margin-top:40px">
    <div class="panel-head"><h3>Getting big pieces home</h3></div>
    <div class="panel-body">
      <p>Furniture is pickup or local delivery only — we'd rather you got it in one piece than fast.
      We'll help you load at either shop, and we deliver across Kerr and Kendall counties for a flat $45.</p>
      <p>Smaller pieces — glass, jewellery, textiles, books — we pack and ship anywhere in the US.
      Look for “can be shipped” when you're browsing.</p>
      <p class="muted"><small>Buying from both shops in one order? Tell us at checkout and we'll bring everything
      to whichever counter suits you. We run between Kerrville and Comfort a couple of times a week.</small></p>
    </div>
  </div>
</div>`
  });
}

export function dealersPage({ dealers, cartCount }) {
  const byLoc = {};
  for (const d of dealers) (byLoc[d.location_name ?? 'Other'] ??= []).push(d);

  return page({
    title: 'Our dealers', cartCount, active: 'dealers',
    body: `<div class="wrap section">
  <h1>The dealers</h1>
  <p class="lede muted" style="max-width:56ch">Everything on our floor belongs to an independent dealer who
  buys, restores and prices their own booth. That's why the two shops feel different from one room to the next —
  and why the good stuff moves.</p>

  ${Object.entries(byLoc).map(([loc, ds]) => `
    <h2 style="margin-top:38px">${e(loc)}</h2>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr))">
      ${ds.map(d => `<div class="card" style="padding:18px 20px">
        <span class="card-title">${e(d.name)}</span>
        <span class="card-meta">Booth ${e(d.booth ?? '—')} · ${d.available_n} piece${d.available_n === 1 ? '' : 's'} on the floor</span>
        ${d.allow_online
          ? `<p style="margin:10px 0 0"><a href="/shop?dealer=${e(d.code)}">Shop this booth →</a></p>`
          : `<p class="muted" style="margin:10px 0 0"><small>In-store only</small></p>`}
      </div>`).join('')}
    </div>`).join('')}
</div>`
  });
}

export function orderLookup({ cartCount, error }) {
  return page({
    title: 'Find my order', cartCount,
    body: `<div class="wrap-narrow section">
  <h1>Find your order</h1>
  ${error ? `<div class="notice notice-bad">${e(error)}</div>` : ''}
  <form method="get" action="/order-lookup" class="stack">
    <div class="field"><label for="n">Order number</label>
      <input type="text" name="n" id="n" placeholder="EEV-1001" required></div>
    <button class="btn" type="submit">Look it up</button>
  </form>
</div>`
  });
}
