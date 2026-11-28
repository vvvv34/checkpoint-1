// Bind data to the elements already declared in index.html.
const listPages = new WeakMap();

function fillSlots(slots, items, fill) {
  slots.forEach((slot, index) => {
    const item = items[index];
    slot.hidden = item === undefined;
    if (item !== undefined) fill(slot, item);
  });
}

function fillList(root, slots, items, fill, reset = false) {
  const pager = $(':scope > [data-pager]', root);
  const total = Math.max(1, Math.ceil(items.length / slots.length));
  const current = Math.min(reset ? 0 : listPages.get(root)?.current ?? 0, total - 1);
  listPages.set(root, { current, total, slots, items, fill });
  fillSlots(slots, items.slice(current * slots.length, (current + 1) * slots.length), fill);
  pager.hidden = total === 1;
  setText(pager, '[data-page-label]', `Page ${current + 1} of ${total}`);
  $('[data-action="previous-page"]', pager).disabled = current === 0;
  $('[data-action="next-page"]', pager).disabled = current === total - 1;
}

function moveListPage(button, delta) {
  const root = button.closest('[data-list]');
  if (!root || button.disabled) return;
  const page = listPages.get(root);
  if (!page) return;
  page.current += delta;
  fillList(root, page.slots, page.items, page.fill);
  if (button.disabled) $('button:not(:disabled)', button.closest('[data-pager]'))?.focus();
}

function fillImage(image, product) {
  image.src = product.image;
  image.alt = product.name;
}

function refreshQuantity(root, product, quantity) {
  setText(root, '[data-quantity]', quantity);
  const decrement = $('[data-action="decrement"]', root);
  const increment = $('[data-action="increment"]', root);
  decrement.dataset.id = product.id;
  decrement.setAttribute('aria-label', 'Remove one ' + product.name);
  increment.dataset.id = product.id;
  increment.setAttribute('aria-label', 'Add one ' + product.name);
  increment.disabled = quantity >= Math.min(product.stock, 99);
}

function fillAddControl(root, product) {
  const quantity = state.cart[product.id] || 0;
  root.dataset.add = product.id;
  const buy = $('[data-action="add"]', root);
  buy.dataset.id = product.id;
  buy.hidden = quantity > 0 || product.stock === 0;
  $('[data-sold-out]', root).hidden = quantity > 0 || product.stock > 0;
  $('.qty-control', root).hidden = !quantity;
  refreshQuantity(root, product, quantity);
}

function refreshAddControls() {
  for (const root of $$('[data-add]:not([data-add=""])')) {
    if (root.closest('[hidden]')) continue;
    const product = state.products.find((item) => item.id === Number(root.dataset.add));
    if (product) fillAddControl(root, product);
  }
}

function fillSaveButton(button, product) {
  const saved = savedProducts.includes(product.id);
  button.dataset.id = product.id;
  button.classList.toggle('is-saved', saved);
  button.setAttribute('aria-pressed', String(saved));
  button.setAttribute('aria-label', (saved ? 'Unsave ' : 'Save ') + product.name);
}

function toggleSaved(id) {
  const product = state.products.find((item) => item.id === id);
  if (!product) return;
  const wasSaved = savedProducts.includes(id);
  savedProducts = wasSaved ? savedProducts.filter((item) => item !== id) : [...savedProducts, id];
  try {
    localStorage.setItem('freshcart-saved', JSON.stringify(savedProducts));
  } catch {}
  $$('[data-action="save-product"][data-id="' + id + '"]').forEach((button) => fillSaveButton(button, product));
  updateHeader();
  if (currentRoute().path === '/saved') {
    const active = document.activeElement;
    fillSavedPage();
    if (active.closest('[hidden]')) $('#main').focus();
  }
  toast(wasSaved ? 'Product removed from your saved list.' : 'Saved for your next grocery run.');
}

function fillPrices(root, product) {
  const discounted = product.old_price_cents > product.price_cents;
  setText(root, '.price', money(product.price_cents));
  setText(root, '.old-price', money(product.old_price_cents)).hidden = !discounted;
  const badge = $('.discount-badge', root);
  if (badge) {
    badge.hidden = !discounted;
    if (discounted) badge.textContent = '−' + Math.round(100 * (1 - product.price_cents / product.old_price_cents)) + '%';
  }
}

function fillProductCard(card, product) {
  const href = pageHref('/product/' + product.id);
  $('.product-image-button', card).href = href;
  setText(card, '.product-title', product.name).href = href;
  fillImage($('img', card), product);
  setText(card, '[data-category]', product.category);
  setText(card, '[data-unit]', product.unit);
  setText(card, '.availability', product.stock ? 'In stock' : 'Currently unavailable')
    .classList.toggle('out', product.stock === 0);
  fillPrices(card, product);
  fillSaveButton($('[data-action="save-product"]', card), product);
  fillAddControl($('[data-add]', card), product);
}

function fillHomePage() {
  const root = $('[data-view="/"]');
  const products = state.products;
  $('[data-home-content]', root).hidden = !products.length;
  $('[data-home-empty]', root).hidden = Boolean(products.length);
  if (!products.length) return;
  const hero = products.find((item) => item.stock && item.category === 'Fresh fruits') ||
    products.find((item) => item.stock) || products[0];
  const imageLink = $('.market-feature-image', root);
  const href = pageHref('/product/' + hero.id);
  imageLink.href = href;
  fillImage($('img', imageLink), hero);
  setText(root, '[data-hero-title]', hero.name).href = href;
  setText(root, '[data-hero-category]', hero.category);
  setText(root, '[data-hero-price]', money(hero.price_cents));
  setText(root, '[data-hero-stock]', hero.unit + ' · ' + (hero.stock ? hero.stock + ' available' : 'Out of stock'));
  setText(root, '[data-stock-count]', products.filter((item) => item.stock > 0).length);
  fillDepartments($('.category-strip', root));
  for (const button of $$('[data-action="home-category"]', root)) {
    const category = button.dataset.category;
    const active = category === state.homeCategory;
    button.hidden = category !== 'All' && !state.categories.includes(category);
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const featured = products.filter((item) => state.homeCategory === 'All' || item.category === state.homeCategory).slice(0, 5);
  const featuredIds = new Set(featured.map((item) => item.id));
  const more = products.filter((item) => !featuredIds.has(item.id));
  fillSlots($$('#featured-grid [data-slot]'), featured, fillProductCard);
  fillSlots($$('#trending-grid [data-slot]'), more, fillProductCard);
  $('.trending-section', root).hidden = !more.length;
}

function fillShopPage(params, offers, reset = false) {
  const root = $('[data-view="/shop"]');
  $('[data-shop-title]', root).hidden = offers;
  $('[data-offers-title]', root).hidden = !offers;
  setText(root, '[data-shop-breadcrumb]', offers ? 'Price reductions' : 'Shop groceries');
  const query = params.get('q') || '';
  const category = params.get('category') || '';
  $('[data-shop-intro]', root).hidden = Boolean(query);
  $('[data-search-label]', root).hidden = !query;
  setText(root, '[data-search-query]', query);
  fillDepartments($('.filter-categories', root), category, query, offers ? '/offers' : '/shop');
  const ceiling = state.products.reduce((max, product) => Math.max(max, Math.ceil(product.price_cents / 100) * 100), 10000);
  const range = $('#price-filter');
  range.max = ceiling;
  range.value = state.maxPrice ?? ceiling;
  range.setAttribute('aria-valuetext', money(range.value));
  setText(root, '#price-limit', money(range.value));
  $('#stock-filter').checked = state.inStock;
  $('#sort-select').value = state.sort;
  updateShopGrid(reset);
}

function updateShopGrid(reset = true) {
  const { path, params } = currentRoute();
  if (!['/shop', '/offers'].includes(path)) return;
  const root = $('[data-view="/shop"]');
  const query = params.get('q') || '';
  const needle = query.toLowerCase();
  const category = params.get('category') || '';
  const products = state.products.filter((item) =>
    (!category || item.category === category) &&
    (!needle || `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(needle)) &&
    (state.maxPrice === null || item.price_cents <= state.maxPrice) &&
    (!state.inStock || item.stock > 0) &&
    (path !== '/offers' || item.old_price_cents > item.price_cents),
  );
  if (state.sort === 'price-low') products.sort((a, b) => a.price_cents - b.price_cents);
  if (state.sort === 'price-high') products.sort((a, b) => b.price_cents - a.price_cents);
  if (state.sort === 'name') products.sort((a, b) => a.name.localeCompare(b.name));
  const filters = { query, category, price: state.maxPrice === null ? '' : money(state.maxPrice),
    stock: state.inStock, sort: state.sort === 'featured' ? '' : $('#sort-select').selectedOptions[0].textContent };
  Object.entries(filters).forEach(([name, value]) => {
    const element = $('[data-filter="' + name + '"]', root);
    element.hidden = !value;
    const label = $('b', element);
    if (label) label.textContent = value;
  });
  $('#active-filters').hidden = !Object.values(filters).some(Boolean);
  $('#result-count').textContent = products.length + (products.length === 1 ? ' product' : ' products');
  $('[data-shop-empty]', root).hidden = Boolean(products.length);
  fillList($('#shop-grid').parentElement, $$('#shop-grid [data-slot]'), products, fillProductCard, reset);
}

function fillSavedPage(reset = false) {
  const root = $('[data-view="/saved"]');
  const products = state.products.filter((product) => savedProducts.includes(product.id));
  $('[data-saved-empty]', root).hidden = Boolean(products.length);
  fillList($('#saved-grid').parentElement, $$('#saved-grid [data-slot]'), products, fillProductCard, reset);
}

function fillProductPage(product, sourceError) {
  const root = $('[data-view="/product"]');
  const detail = $('.product-detail', root);
  detail.hidden = !product;
  $('[data-missing-product]', root).hidden = Boolean(product);
  const related = $('[data-related]', root);
  related.hidden = true;
  if (!product) return;
  setText(root, '[data-product-breadcrumb]', product.name);
  setText(detail, '[data-product-name]', product.name);
  setText(detail, '[data-category]', product.category).href = shopLink(product.category);
  setText(detail, '[data-unit]', product.unit);
  setText(detail, '.description', product.description);
  setText(detail, '.availability', product.stock ? `In stock · ${product.stock} available` : 'Currently out of stock')
    .classList.toggle('out', product.stock === 0);
  $('[data-source-link]', detail).href = GROCERY_API.baseURL + '/' + product.sourceId;
  const warning = $('[data-product-error]', detail);
  warning.hidden = !sourceError;
  setText(warning, '[data-message]', sourceError);
  fillImage($('img', detail), product);
  fillPrices(detail, product);
  fillAddControl($('[data-add]', detail), product);
  const others = state.products.filter((item) => item.category === product.category && item.id !== product.id);
  related.hidden = !others.length;
  fillSlots($$('#related-grid [data-slot]'), others, fillProductCard);
}

function fillCartRow(row, { product, quantity }) {
  fillImage($('img', row), product);
  setText(row, '[data-item-name]', product.name);
  const remove = $('[data-action="remove"]', row);
  setText(row, '[data-item-unit]', product.unit + (remove ? '' : ' · Qty ' + quantity));
  setText(row, '[data-item-price]', money(product.price_cents * quantity));
  if (remove) {
    remove.dataset.id = product.id;
    refreshQuantity(row, product, quantity);
  }
}

function fillCartSummary(root) {
  const subtotal = cartSubtotal();
  const delivery = deliveryFee();
  setText(root, '[data-subtotal]', money(subtotal));
  setText(root, '[data-delivery]', delivery ? money(delivery) : 'Free');
  setText(root, '[data-total]', money(subtotal + delivery));
}

function fillCartArea(root, reset = false) {
  const lines = cartLines();
  $('[data-cart-loading]', root).hidden = Boolean(state.catalog);
  $('[data-cart-empty]', root).hidden = !state.catalog || Boolean(lines.length);
  $('[data-cart-filled]', root).hidden = !lines.length;
  const list = $('[data-list]', root);
  fillList(list, $$(':scope > [data-slot]', list), lines, fillCartRow, reset);
  fillCartSummary(root);
  const free = cartSubtotal() >= FREE_DELIVERY_CENTS;
  $('[data-free-delivery]', root).hidden = !free;
  $('[data-paid-delivery]', root).hidden = free;
  setText(root, '[data-delivery-difference]', money(Math.max(0, FREE_DELIVERY_CENTS - cartSubtotal())));
}

function renderCart() {
  fillCartArea($('[data-cart-area="dialog"]'), state.modalMode !== 'cart');
  openModal('cart', true);
}

function captureCheckoutDraft() {
  const form = $('#checkout-form');
  if (!form.closest('[hidden]') && state.user && cartLines().length)
    state.checkoutDraft = { ...formObject(form), userId: state.user.id, token: form.dataset.token };
}

function fillCheckoutPage(slots, reset = false) {
  const root = $('[data-view="/checkout"]');
  const form = $('#checkout-form');
  const lines = cartLines();
  $('[data-checkout-empty]', root).hidden = Boolean(lines.length);
  $('[data-checkout-signin]', root).hidden = !lines.length || Boolean(state.user);
  form.hidden = !lines.length || !state.user;
  if (form.hidden) return;
  let address;
  try { address = JSON.parse(localStorage.getItem(`freshcart-address-${state.user.id}`)); } catch {}
  const draft = state.checkoutDraft?.userId === state.user.id ? state.checkoutDraft : {};
  const fields = { name: state.user.name, ...address, ...draft };
  for (const field of ['name', 'phone', 'address']) form.elements[field].value = fields[field] || '';
  form.dataset.token = draft.token || crypto.randomUUID();
  const select = form.elements.slot_id;
  const options = slots.filter((slot) => slot.booked < slot.capacity);
  const slotElements = $$('[data-slot]', select);
  fillSlots(slotElements, options, (option, slot) => {
    option.value = slot.id;
    option.textContent = `${formatDelivery(slot.date)} · ${slot.time} (${slot.capacity - slot.booked} available)`;
  });
  slotElements.forEach((option) => { option.disabled = option.hidden; });
  select.value = options.some((slot) => String(slot.id) === draft.slot_id) ? draft.slot_id : '';
  $('[data-no-slots]', form).hidden = Boolean(options.length);
  $('button[type="submit"]', form).disabled = !options.length;
  $('.form-error', form).textContent = '';
  const list = $('[data-list]', form);
  fillList(list, $$(':scope > [data-slot]', list), lines, fillCartRow, reset);
  fillCartSummary(form);
}

function fillOrderCard(card, order) {
  const receipt = $('.order-receipt', card);
  const changed = card.dataset.orderId !== String(order.id);
  if (changed) receipt.open = false;
  card.dataset.orderId = order.id;
  setText(card, '[data-order-number]', String(order.id).padStart(4, '0'));
  setText(card, '[data-order-date]', formatDate(order.created_at));
  setText(card, '[data-order-count]', order.items.reduce((sum, item) => sum + item.quantity, 0));
  setText(card, '.status-pill', order.status).classList.toggle('delivered', order.status === 'Delivered');
  const cancelled = order.status === 'Cancelled';
  const step = orderStatuses.indexOf(order.status);
  $$('[data-step]', card).forEach((element, index) => {
    element.hidden = cancelled;
    element.classList.toggle('done', index <= step);
  });
  $('[data-order-cancelled]', card).hidden = !cancelled;
  $('[data-payment-due]', card).hidden = cancelled;
  $('[data-no-payment]', card).hidden = !cancelled;
  setText(card, '[data-delivery-date]', formatDelivery(order.delivery_date));
  setText(card, '[data-delivery-time]', order.delivery_time);
  setText(card, '[data-order-name]', order.name);
  setText(card, '[data-order-phone]', order.phone);
  setText(card, '[data-order-address]', order.address);
  setText(card, '[data-subtotal]', money(order.subtotal_cents));
  setText(card, '[data-delivery]', money(order.delivery_cents));
  setText(card, '[data-total]', money(order.total_cents));
  $('.order-actions', card).hidden = order.status !== 'Placed';
  $$('.order-actions button', card).forEach((button) => { button.dataset.id = order.id; });
  fillSlots($$('[data-order-thumb]', card), order.items, (thumb, item) => {
    fillImage($('img', thumb), item);
    setText(thumb, '[data-thumb-label]', `${item.quantity}× ${item.name}`);
  });
  const list = $('[data-list]', receipt);
  fillList(list, $$(':scope > [data-slot]', list), order.items, (row, item) => {
    setText(row, '[data-receipt-product]', `${item.quantity}× ${item.name}`);
    setText(row, '[data-receipt-cost]', money(item.price_cents * item.quantity));
  }, changed);
}

function fillOrdersPage(orders, reset = false) {
  const root = $('[data-view="/orders"]');
  $('[data-orders-signin]', root).hidden = Boolean(state.user);
  $('[data-orders-empty]', root).hidden = !state.user || Boolean(orders.length);
  const list = $('[data-orders-list]', root);
  list.hidden = !orders.length;
  fillList(list, $$(':scope > [data-slot]', list), orders, fillOrderCard, reset);
}
