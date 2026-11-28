/* DOM integration checks for the localStorage storefront. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { catalogFetch } = require('./catalog-fixture.cjs');
const vm = require('node:vm');
const { randomUUID, webcrypto } = require('node:crypto');
const { JSDOM, VirtualConsole } = require(process.env.FRESHCART_JSDOM_PATH || 'jsdom');
const base = process.env.FRESHCART_TEST_URL || 'http://127.0.0.1:5051';
const failures = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (error) => failures.push(error.message));
const html = fs
  .readFileSync('index.html', 'utf8')
  .replace(/<script[^>]*src="[^"]+"[^>]*><\/script>/g, '');
const dom = new JSDOM(html, {
  url: base,
  runScripts: 'outside-only',
  pretendToBeVisual: true,
  virtualConsole,
});
const w = dom.window;
w.scrollTo = () => {};
w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute('open', '');
};
w.HTMLDialogElement.prototype.close = function () {
  this.removeAttribute('open');
  this.dispatchEvent(new w.Event('close'));
};
Object.defineProperty(w.crypto, 'randomUUID', { value: randomUUID });
Object.defineProperty(w.crypto, 'subtle', { value: webcrypto.subtle });
w.TextEncoder = TextEncoder;
w.fetch = catalogFetch;
w.localStorage.setItem('freshcart-cart', JSON.stringify({ 17: 99, 999999: 1 }));
const scripts = [
  ...fs.readFileSync('index.html', 'utf8').matchAll(/<script defer src="(\.\/js\/[^"]+)"/g),
]
  .map((match) => match[1]);
for (const path of scripts) vm.runInContext(fs.readFileSync(path, 'utf8'), dom.getInternalVMContext());
const $$ = (selector) => [...w.document.querySelectorAll(selector)].filter((element) =>
  !element.closest('[hidden], dialog:not([open])') || ['modal', 'category-dropdown'].includes(element.id),
);
const $ = (selector) => $$(selector)[0] || null;
const storeKey = 'freshcart-store-v1';
const readSavedStore = () => JSON.parse(w.localStorage.getItem(storeKey));
const summary = (container) => $$(container + ' .summary-line strong').map((item) => item.textContent);
async function waitFor(condition, label) {
  const end = Date.now() + 6000;
  while (Date.now() < end) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Timed out: ${label}\nPage text: ${$('#main').textContent.slice(0, 1000)}`);
}
const click = (selector) => {
  assert.ok($(selector), `Missing ${selector}`);
  $(selector).focus();
  $(selector).click();
};
function fill(form, values) {
  for (const [name, value] of Object.entries(values)) {
    const input = $(form).elements.namedItem(name);
    assert.ok(input, `Missing field ${name}`);
    input.value = value;
  }
}
function submit(form) {
  $(form).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
}
async function route(path, condition) {
  w.history.pushState(null, '', w.pageHref(path));
  await w.renderRoute();
  await waitFor(condition, `route ${path}`);
}
(async () => {
  await waitFor(() => !!$('.market-hero'), 'store load');
  assert.match($('.basket-notice').textContent, /quantity changed from 99/);
  assert.match($('.basket-notice').textContent, /999999.*removed/);
  click('#cart-button');
  while ($('#modal [data-action="remove"]')) click('#modal [data-action="remove"]');
  click('#modal-close');
  click('[data-action="dismiss-basket-notice"]');
  assert.equal($('.basket-notice'), null);
  const featured = $$('#featured-grid .product-card a.product-title').map((a) => a.href);
  assert.ok(
    $$('.trending-section .product-title').every((a) => !featured.includes(a.href)),
    'Home sections do not repeat products',
  );
  click('[data-action="save-product"][data-id="17"]');
  const save = $('[data-action="save-product"][data-id="17"]');
  save.focus();
  save.click();
  assert.equal(w.document.activeElement, save, 'Saving retains focus');
  await route('/shop', () => !!$('#stock-filter'));
  $('#stock-filter').checked = true;
  $('#stock-filter').dispatchEvent(new w.Event('change', { bubbles: true }));
  $('#sort-select').value = 'price-high';
  $('#sort-select').dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.match($('#active-filters').textContent, /In stock only/);
  $('#search-input').value = 'Apple';
  submit('#search-form');
  await waitFor(() => $('#result-count').textContent === '1 product', 'new search');
  assert.equal($('#stock-filter').checked, false);
  assert.equal($('#sort-select').value, 'featured');
  click('[data-action="add"][data-id="17"]');
  click('#cart-button');
  click('[data-action="checkout"]');
  click('[data-action="auth-switch"]');
  fill('#auth-form', {
    name: 'Flow Buyer',
    email: 'flow-buyer@example.com',
    password: 'FlowPass123!',
  });
  submit('#auth-form');
  await waitFor(
    () => !!$('#checkout-form') && $('#modal-title [data-dialog-title]').textContent.trim() === 'Save your recovery code',
    'register',
  );
  const recoveryCode = $('#modal input[readonly]').value;
  click('[data-action="close-modal"]');
  fill('#checkout-form', {
    name: 'Draft Name',
    phone: '-------',
    address: '123 Draft Street',
  });
  $('#checkout-form select').selectedIndex = 1;
  const slot = $('#checkout-form select').value;
  const token = $('#checkout-form').dataset.token;
  const invalidCart = w.localStorage.getItem('freshcart-cart');
  const invalidStore = w.localStorage.getItem(storeKey);
  submit('#checkout-form');
  await waitFor(() => $('#checkout-form .form-error').textContent.includes('valid phone'), 'invalid phone');
  assert.equal(w.localStorage.getItem('freshcart-cart'), invalidCart);
  assert.equal(w.localStorage.getItem(storeKey), invalidStore);
  fill('#checkout-form', { phone: '+84 (900) 123-456' });
  assert.deepEqual(summary('#checkout-form'), ['$1.99', '$3.99', '$5.98']);
  click('#cart-button');
  assert.deepEqual(summary('#modal'), summary('#checkout-form'));
  click('#modal [data-action="increment"]');
  click('#modal-close');
  await waitFor(
    () => $('#checkout-form .cart-item small').textContent.includes('Qty 2'),
    'basket edit',
  );
  assert.equal($('#checkout-form').elements.address.value, '123 Draft Street');
  assert.equal($('#checkout-form select').value, slot);
  assert.equal($('#checkout-form').dataset.token, token);
  click('#cart-button');
  click('#modal [data-action="remove"]');
  click('#modal-close');
  await waitFor(() => !$('#checkout-form'), 'removing the last basket item updates checkout');
  assert.match($('#main').textContent, /Your basket is empty/);
  assert.equal($('#cart-count').textContent, '0');
  await route('/cart', () => !!$('#main h1'));
  assert.equal($('#main [data-action="checkout"]'), null);
  await route('/shop', () => !!$('#shop-grid'));
  click('[data-action="add"][data-id="17"]');
  await route('/cart', () => !!$('#main .cart-item'));
  click('#main [data-action="remove"]');
  assert.equal($('#modal').open, false, 'Removing on the basket page keeps the dialog closed');
  assert.equal($('#main [data-action="checkout"]'), null);
  await route('/shop', () => !!$('#shop-grid'));
  click('[data-action="add"][data-id="17"]');
  click('[data-action="increment"][data-id="17"]');
  await route('/checkout', () => !!$('#checkout-form'));
  assert.equal($('#checkout-form').elements.slot_id.value, slot);
  const apple = vm.runInContext('state.catalog.find((p) => p.sourceId === 16)', dom.getInternalVMContext());
  const originalPrice = apple.price_cents;
  for (const [price, expected] of [
    [1749, ['$34.98', '$3.99', '$38.97']],
    [1750, ['$35.00', 'Free', '$35.00']],
  ]) {
    apple.price_cents = price;
    await w.reloadProducts();
    await w.renderRoute(false);
    assert.deepEqual(summary('#checkout-form'), expected);
    click('#cart-button');
    assert.deepEqual(summary('#modal'), expected);
    click('#modal-close');
  }
  apple.price_cents = originalPrice;
  await w.reloadProducts();
  await w.renderRoute(false);
  const stockBefore = w.availableProducts(w.readStore()).find((p) => p.id === 17).stock;
  const bookedBefore = (await w.api('/api/delivery-slots')).slots.find((s) => s.id === Number(slot)).booked;
  const originalApi = w.api;
  let conflict = true;
  w.api = async (path, method, data) => {
    if (path === '/api/orders' && method === 'POST' && conflict) {
      conflict = false;
      throw Object.assign(new Error('That delivery slot is unavailable. Please choose another.'), {
        status: 409,
      });
    }
    const result = await originalApi(path, method, data);
    if (path === '/api/delivery-slots' && !conflict)
      result.slots = result.slots.filter((s) => String(s.id) !== slot);
    return result;
  };
  submit('#checkout-form');
  await waitFor(
    () => $('#checkout-form .form-error').textContent.includes('refreshed'),
    'conflict recovery',
  );
  assert.equal($('#checkout-form').elements.address.value, '123 Draft Street');
  assert.equal($('#checkout-form select').value, '');
  assert.equal($('#checkout-form').dataset.token, token);
  w.api = originalApi;
  $('#checkout-form select').selectedIndex = 1;
  submit('#checkout-form');
  await waitFor(() => !!$('.order-card'), 'order placed');
  assert.equal($('#cart-count').textContent, '0');
  assert.equal(w.availableProducts(w.readStore()).find((p) => p.id === 17).stock, stockBefore - 2);
  await w.refreshCatalog();
  assert.equal(w.availableProducts(w.readStore()).find((p) => p.id === 17).stock, stockBefore - 2);
  const placedOrder = readSavedStore().orders[0];
  assert.equal(placedOrder.delivery_cents, 399);
  assert.equal((await w.api('/api/delivery-slots')).slots.find((s) => s.id === placedOrder.slot_id).booked, bookedBefore + 1);
  click('[data-action="close-modal"]');
  assert.ok($('.order-receipt').textContent.includes('Subtotal'));
  click('[data-action="edit-order"]');
  await waitFor(() => !!$('#edit-order-form'), 'edit dialog');
  fill('#edit-order-form', { address: '456 Corrected Street' });
  submit('#edit-order-form');
  await waitFor(
    () => !$('#modal').open && $('.order-card').textContent.includes('456 Corrected Street'),
    'saved delivery edit',
  );
  click('[data-action="cancel-order"]');
  click('[data-action="confirm-cancel-order"]');
  await waitFor(() => $('.status-pill').textContent === 'Cancelled', 'cancelled order');
  assert.ok(!$('.order-card [data-action="edit-order"]'));
  assert.equal(w.availableProducts(w.readStore()).find((p) => p.id === 17).stock, stockBefore);
  assert.equal((await w.api('/api/delivery-slots')).slots.find((s) => s.id === placedOrder.slot_id).booked, bookedBefore);
  await route('/shop', () => !!$('#shop-grid'));
  click('[data-action="add"][data-id="17"]');
  click('#account-button');
  click('[data-action="logout"]');
  await waitFor(() => !!$('.market-hero'), 'sign out');
  assert.equal($('#cart-count').textContent, '1', 'Signout preserves basket');
  click('#account-button');
  assert.ok(
    !$('#modal').textContent.includes('FreshCart123!'),
    'No administrator credentials exposed',
  );
  click('[data-action="recover"]');
  fill('#recover-form', {
    email: 'flow-buyer@example.com',
    code: recoveryCode,
    password: 'ChangedPass123!',
  });
  submit('#recover-form');
  await waitFor(
    () => $('#modal-title [data-dialog-title]').textContent.trim() === 'Save your recovery code',
    'recovered account',
  );
  assert.notEqual($('#modal input[readonly]').value, recoveryCode);
  click('[data-action="close-modal"]');
  await waitFor(() => !!$('.order-card'), 'recovery destination');
  const legacyStore = readSavedStore();
  legacyStore.catalogVersion = 1;
  legacyStore.products.push({
    id: 1, name: 'Organic Hass Avocados', image: './assets/images/avocado.jpg', stock: 30, active: true,
  });
  const { sourceId, ...legacyItem } = placedOrder.items[0];
  legacyStore.orders.push({
    ...placedOrder, id: 2, status: 'Placed',
    items: [{ ...legacyItem, product_id: 1, name: 'Organic Hass Avocados' }],
  });
  w.localStorage.setItem(storeKey, JSON.stringify(legacyStore));
  const legacyOrder = (await w.api('/api/orders')).orders.find((order) => order.id === 2);
  assert.equal(legacyOrder.status, 'Placed');
  assert.equal(w.availableProducts(w.readStore()).some((p) => p.id === 1), false);
  await w.api('/api/orders/2', 'PATCH', { action: 'cancel' });
  assert.equal(readSavedStore().orders.find((order) => order.id === 2).status, 'Cancelled');
  assert.equal(readSavedStore().products.find((p) => p.id === 1).stock, 30);
  assert.equal((await w.api('/api/delivery-slots')).slots.find((s) => s.id === placedOrder.slot_id).booked, bookedBefore);
  for (const badStore of ['', '{"orders":', JSON.stringify({ ...legacyStore, orders: [null] })]) {
    w.localStorage.setItem(storeKey, badStore);
    assert.throws(() => w.readStore(), /Saved store data could not be read/);
    assert.equal(w.localStorage.getItem(storeKey), badStore);
  }
  assert.deepEqual(failures, [], 'No unhandled JavaScript errors');
  console.log(
    'PASS basket and checkout, invalid form, conflict recovery, receipt, editing, cancellation, basket retention, old orders and unreadable storage',
  );
  w.close();
})().catch((error) => {
  console.error(error);
  w.close();
  process.exitCode = 1;
});
