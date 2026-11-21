// pages/admin.js — FreshCart
function adminShell(section, content) {
  const links = [
    ['overview', 'Overview', 'chart', '/admin'],
    ['products', 'Products', 'box', '/admin/products'],
    ['orders', 'Orders', 'bag', '/admin/orders'],
    ['slots', 'Delivery slots', 'calendar', '/admin/slots'],
    ['import', 'Import products', 'import', '/admin/import'],
  ];
  return renderHTML(`<div class="shell"><div class="admin-layout"><aside class="admin-sidebar"><h2>Store management</h2>{{0}}</aside><section class="admin-content">{{1}}</section></div></div>`,
    links
      .map(([id, label, symbol, path]) =>
        renderHTML(`<a href="#{{0}}" class="{{1}}">{{2}}{{3}}</a>`,
          path,
          id === section ? 'active' : '',
          icon(symbol),
          label,
        ),
      )
      .join(''),
    content,
  );
}
function adminOverview(data) {
  return adminShell(
    'overview',
    renderHTML(`<div class="page-heading"><div><h1>Store overview</h1><p>Here’s what’s happening at FreshCart.</p></div><a href="#/admin/products" class="primary-button">Manage products {{0}}</a></div><div class="metric-grid">{{1}}</div><div class="dashboard-grid"><section class="panel"><h2>Sales activity</h2>{{2}}</section><section class="panel"><h2>Products ordered most</h2>{{3}}</section></div><section class="section-space"><div class="section-heading"><h2>Time for a restock?</h2><a class="text-link" href="#/admin/products">Manage stock {{4}}</a></div>{{5}}</section>`,
      icon('arrow-right'),
      [
        [
          money(data.revenue_cents),
          'Order value',
          'All placed orders, including delivery',
          'chart',
        ],
        [data.orders, 'Total orders', 'Across your store', 'bag'],
        [data.pending, 'In progress', 'Orders still to be delivered', 'clock'],
        [data.low_stock, 'Low stock', 'Products with fewer than 10 left', 'box'],
      ]
        .map(([value, label, note, symbol]) =>
          renderHTML(`<div class="metric-card"><div class="metric-label">{{0}}{{1}}</div><strong>{{2}}</strong><small>{{3}}</small></div>`, label, icon(symbol), value, note),
        )
        .join(''),
      data.daily.length
        ? renderHTML(`<div class="chart-wrap"><canvas id="sales-chart" aria-label="Order value by day" role="img"></canvas></div><div id="chart-fallback" class="bestseller-row" hidden></div>`)
        : renderHTML(`<div class="admin-empty">Your first order will bring this chart to life.</div>`),
      data.bestsellers.length
        ? data.bestsellers
            .map((p, i) =>
              renderHTML(`<div class="bestseller-row"><span><strong>{{0}}. {{1}}</strong><small>{{2}}units sold</small></span><strong>{{3}}</strong></div>`,
                i + 1,
                escapeHTML(p.name),
                p.quantity,
                money(p.revenue_cents),
              ),
            )
            .join('')
        : renderHTML(`<div class="admin-empty">Bestsellers appear after your first sale.</div>`),
      icon('arrow-right'),
      adminProductTable(state.products.filter((p) => p.stock < 10)),
    ),
  );
}
function drawChart(data) {
  if (!$('#sales-chart')) return;
  if (!window.Chart) {
    $('#sales-chart').hidden = true;
    $('#chart-fallback').hidden = false;
    $('#chart-fallback').innerHTML = data.daily
      .map((d) => renderHTML(`<span>{{0}}: {{1}}</span>`, escapeHTML(d.date), money(d.revenue_cents)))
      .join('');
    return;
  }
  state.chart = new Chart($('#sales-chart'), {
    type: 'bar',
    data: {
      labels: data.daily.map((d) => formatDelivery(d.date)),
      datasets: [
        {
          label: 'Order value ($)',
          data: data.daily.map((d) => d.revenue_cents / 100),
          backgroundColor: '#8b6cae',
          borderRadius: 5,
          maxBarThickness: 40,
        },
      ],
    },
    options: {
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: false,
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (v) => '$' + v,
            font: {
              size: 10,
            },
          },
          grid: {
            color: '#f0edf4',
          },
          border: {
            display: false,
          },
        },
        x: {
          grid: {
            display: false,
          },
          ticks: {
            font: {
              size: 10,
            },
          },
          border: {
            display: false,
          },
        },
      },
    },
  });
}
function adminProductTable(products) {
  if (!products.length) return renderHTML(`<div class="panel admin-empty">Everything is stocked up. Looking fresh!</div>`);
  return renderHTML(`<div class="table-wrap"><table class="data-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Actions</th></tr></thead><tbody>{{0}}</tbody></table></div>`,
    products
      .map((p) =>
        renderHTML(`<tr><td><div class="table-product">{{0}}<span><strong>{{1}}</strong><small>{{2}}{{3}}</small></span></div></td><td>{{4}}</td><td>{{5}}</td><td>{{6}}{{7}}</td><td><button class="table-action" data-action="edit-product" data-id="{{8}}">Edit</button><button class="table-action danger" data-action="archive-product" data-id="{{9}}">Archive</button></td></tr>`,
          imageTag(p.image, p.name),
          escapeHTML(p.name),
          escapeHTML(p.unit),
          p.source_id ? ' · Imported' : '',
          escapeHTML(p.category),
          money(p.price_cents),
          p.stock < 10 ? renderHTML(`<span class="low-stock">{{0}} left</span>`, p.stock) : p.stock,
          '\n',
          p.id,
          p.id,
        ),
      )
      .join(''),
  );
}
function adminProductsPage() {
  return adminShell(
    'products',
    renderHTML(`<div class="page-heading"><div><h1>Manage products</h1><p>{{0}} products · {{1}} grocery categories</p></div><button class="primary-button" data-action="new-product">{{2}} Add product</button></div><div class="admin-tools"><input id="admin-product-search" type="search" aria-label="Search admin products" placeholder="Search by product name or category…"><a href="#/admin/import" class="secondary-button">{{3}} Import</a></div><div id="admin-products-table">{{4}}</div>`,
      state.products.length,
      state.categories.length,
      icon('plus'),
      icon('import'),
      adminProductTable(state.products),
    ),
  );
}
function productFields(product = {}) {
  const p = product;
  return renderHTML(`<label class="form-field">Product name<input name="name" value="{{0}}" required maxlength="180"></label><div class="form-row"><label class="form-field">Category<select name="category">{{1}}</select></label><label class="form-field">Package / unit<input name="unit" value="{{2}}" required maxlength="50" placeholder="e.g. 500 g"></label></div><div class="form-row"><label class="form-field">Selling price (USD)<input name="price" type="number" min="0.01" max="100000" step="0.01" required value="{{3}}"></label><label class="form-field">Original price (optional)<input name="old_price" type="number" min="0" max="100000" step="0.01" value="{{4}}"></label></div><label class="form-field">Stock quantity<input name="stock" type="number" min="0" max="100000" step="1" required value="{{5}}"></label><label class="form-field">Image URL<input name="image" type="text" required maxlength="2000" value="{{6}}"><small>An HTTPS URL or an existing ./assets/images/ path.</small></label><label class="form-field">Description<textarea name="description" maxlength="10000">{{7}}</textarea></label>`,
    escapeHTML(p.name || ''),
    state.categories
      .map((c) =>
        renderHTML(`<option {{0}}>{{1}}</option>`, p.category === c ? 'selected' : '', escapeHTML(c)),
      )
      .join(''),
    escapeHTML(p.unit || '1 pack'),
    p.price_cents !== undefined ? (p.price_cents / 100).toFixed(2) : '',
    p.old_price_cents ? (p.old_price_cents / 100).toFixed(2) : '',
    p.stock ?? 0,
    escapeHTML(p.image || './assets/images/placeholder.svg'),
    escapeHTML(p.description || ''),
  );
}
function productDialog(id) {
  const p = id ? state.products.find((p) => p.id === Number(id)) : null;
  state.importDraft = null;
  openModal(
    p ? 'Edit product' : 'Something fresh for the shelves.',
    renderHTML(`<form id="product-form" class="form-stack" data-id="{{0}}">{{1}}<p class="form-error" role="alert"></p><button class="primary-button" type="submit">{{2}} {{3}}</button></form>`,
      p?.id || '',
      productFields(p || {}),
      p ? 'Save changes' : 'Add product',
      icon('check'),
    ),
    'product',
  );
}
function adminOrdersPage(orders) {
  return adminShell(
    'orders',
    renderHTML(`<div class="page-heading"><div><h1>Manage orders</h1><p>{{0}} customer orders · keep every delivery moving.</p></div><button class="secondary-button" data-action="refresh">Refresh</button></div>{{1}}`,
      orders.length,
      orders.length
        ? orders.map((o) => orderCard(o, true)).join('')
        : emptyState(
            'A fresh start.',
            'Customer orders will appear here once they check out.',
            '',
            '',
            'bag',
          ),
    ),
  );
}
function adminSlotsPage(slots) {
  const days = [...new Set(slots.map((slot) => slot.date))].sort();
  const booked = slots.reduce((sum, slot) => sum + slot.booked, 0);
  const capacity = slots.reduce((sum, slot) => sum + slot.capacity, 0);
  const available = slots.reduce((sum, slot) => sum + Math.max(0, slot.capacity - slot.booked), 0);
  const datePart = (date, options) =>
    new Intl.DateTimeFormat('en-US', {
      ...options,
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(new Date(date + 'T12:00:00+07:00'));
  const cards = days
    .map((date) => {
      const windows = slots
        .filter((slot) => slot.date === date)
        .sort((a, b) => a.time.localeCompare(b.time));
      const dayBooked = windows.reduce((sum, slot) => sum + slot.booked, 0);
      const dayCapacity = windows.reduce((sum, slot) => sum + slot.capacity, 0);
      return renderHTML(`<section class="delivery-day" aria-label="{{0}}"><header class="delivery-day-heading"><div class="delivery-date"><strong>{{1}}</strong><span>{{2}}</span></div><div><h2>{{3}}</h2><p>{{4}} booked · {{5}} available</p></div></header><div class="delivery-windows">{{6}}</div></section>`,
        escapeHTML(formatDelivery(date)),
        datePart(date, { day: '2-digit' }),
        datePart(date, { month: 'short' }),
        datePart(date, { weekday: 'long' }),
        dayBooked,
        Math.max(0, dayCapacity - dayBooked),
        windows
          .map((slot) => {
            const remaining = Math.max(0, slot.capacity - slot.booked);
            const status = slot.capacity === 0 ? 'Closed' : remaining === 0 ? 'Full' : 'Available';
            const percent = slot.capacity
              ? Math.min(100, Math.round((slot.booked / slot.capacity) * 100))
              : 0;
            const name = escapeHTML(formatDelivery(date) + ' ' + slot.time);
            return renderHTML(`<div class="delivery-window {{0}}"><div class="delivery-window-heading"><h3>{{1}}{{2}}</h3><span class="delivery-status">{{3}}</span></div><div class="delivery-load"><span>{{4}}of {{5}}booked</span><strong>{{6}}left</strong></div><meter class="delivery-meter" min="0" max="{{7}}" value="{{8}}" aria-label="Bookings for {{9}}">{{10}}% booked</meter><form class="slot-capacity delivery-capacity" data-id="{{11}}"><label for="capacity-{{12}}">Capacity</label><input id="capacity-{{13}}" aria-label="Capacity for {{14}}" name="capacity" type="number" min="{{15}}" max="100" required value="{{16}}"><button class="table-action" type="submit" aria-label="Save capacity for {{17}}">Save</button></form></div>`,
              status.toLowerCase(),
              icon('clock'),
              escapeHTML(slot.time),
              status,
              slot.booked,
              slot.capacity,
              remaining,
              Math.max(1, slot.capacity),
              slot.booked,
              name,
              percent,
              slot.id,
              slot.id,
              slot.id,
              name,
              slot.booked,
              slot.capacity,
              name,
            );
          })
          .join(''),
      );
    })
    .join('');
  return adminShell(
    'slots',
    renderHTML(`<div class="page-heading"><div><span class="eyebrow">DELIVERY PLANNER</span><h1>Delivery schedule</h1><p>Your next 7 days, at a glance. All delivery times are UTC+7.</p></div><span class="delivery-timezone">{{0}} Weekly schedule</span></div><div class="delivery-overview"><div class="delivery-overview-intro">{{1}}<div><h2>Weekly delivery capacity</h2><p>Bookings and available spaces for the next 7 days.</p></div></div><div><strong>{{2}}</strong><span>Booked deliveries</span></div><div><strong>{{3}}</strong><span>Spaces available</span></div><div><strong>{{4}}%</strong><span>Weekly capacity used</span></div></div><div class="delivery-planner-heading"><h2>This week’s delivery windows</h2><p>Set capacity to 0 to close an unbooked window.</p></div>{{5}}`,
      icon('calendar'),
      icon('truck'),
      booked,
      available,
      capacity ? Math.round((booked / capacity) * 100) : 0,
      days.length
        ? renderHTML(`<div class="delivery-planner">{{0}}</div>`, cards)
        : renderHTML(`<div class="admin-empty">No delivery windows available. Refresh the page to check again.</div>`),
    ),
  );
}
function adminImportPage() {
  return adminShell(
    'import',
    renderHTML(`<div class="page-heading"><div><h1>Fresh groceries, straight from the API.</h1><p>Powered by DummyJSON. No key or subscription required.</p></div></div><section class="panel import-panel"><h2>Load the grocery catalog</h2><p>Import grocery names, photos, descriptions, and initial prices from DummyJSON. Product images are displayed directly from the API URLs.</p><div class="notice">DummyJSON provides demonstration products for your school project. Refreshing keeps existing shop prices, inventory, and order history.</div><button type="button" class="primary-button" data-action="sync-catalog">{{0}} Load / refresh groceries</button></section><section class="panel import-panel"><h2>Preview one grocery product</h2><p>Use a DummyJSON grocery product ID or product API URL. Review the details before saving.</p><form id="import-form" class="form-stack"><label class="form-field">Product ID or DummyJSON URL<input name="identifier" required maxlength="2000" placeholder="16 or https://dummyjson.com/products/16"></label><p class="form-error" role="alert"></p><button type="submit" class="primary-button">{{1}} Fetch product preview</button></form><div id="import-preview"></div></section>`, icon('import'), icon('import')),
  );
}
function showImportPreview(product) {
  state.importDraft = product;
  const existing = state.products.find((p) => p.source_id === product.source_id);
  const reviewed = existing
    ? {
        ...product,
        price_cents: existing.price_cents,
        old_price_cents: existing.old_price_cents,
        stock: existing.stock,
        unit: existing.unit,
      }
    : product;
  $('#import-preview').innerHTML = renderHTML(`<div class="import-preview"><div class="import-preview-head">{{0}}<div><h3>{{1}}</h3><p>Source price: {{2}} {{3}}<br>Set FreshCart’s price and stock below.</p></div></div><form id="import-save-form" class="form-stack" data-id="{{4}}">{{5}}<p class="form-error" role="alert"></p><button type="submit" class="primary-button">{{6}} {{7}}</button></form></div>`,
    imageTag(product.image, product.name),
    escapeHTML(product.name),
    escapeHTML(product.source_currency),
    escapeHTML(product.source_price ?? 'Unavailable'),
    existing?.id || '',
    productFields(reviewed),
    existing ? 'Update existing product' : 'Save to FreshCart',
    icon('check'),
  );
  $('#import-preview').scrollIntoView({
    behavior: 'smooth',
    block: 'nearest',
  });
}
