/* DOM integration checks for the localStorage storefront. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
w.fetch = (url, options) => fetch(url, options);
const scripts = [
  ...fs.readFileSync('index.html', 'utf8').matchAll(/<script defer src="(\.\/js\/[^"]+)"/g),
]
  .map((match) => match[1])
  .filter((path) => !path.endsWith('chart.umd.js'));
w.eval(scripts.map((path) => fs.readFileSync(path, 'utf8')).join('\n'));
const $ = (selector) => w.document.querySelector(selector);
const $$ = (selector) => [...w.document.querySelectorAll(selector)];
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
  w.location.hash = path;
  await waitFor(condition, `route ${path}`);
}
(async () => {
  await waitFor(() => $$('.product-card').length === 15, 'homepage products');
  assert.match($('h1').textContent, /What’s onyour list\?/);
  click('[data-action="home-category"][data-category="Vegetables"]');
  await waitFor(() => $$('#featured-grid .product-card').length === 4, 'homepage category tab');
  assert.equal(
    $('#featured-grid .product-card img').getAttribute('src'),
    '/static/images/tomato.jpg',
    'Use the product image returned by the API directly',
  );
  assert.equal(
    w.document.activeElement.dataset.category,
    'Vegetables',
    'Category updates retain keyboard focus',
  );
  $('#menu-button').click();
  assert.equal($('#menu-button').getAttribute('aria-expanded'), 'true');
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal($('#menu-button').getAttribute('aria-expanded'), 'false');
  $('#categories-button').dispatchEvent(
    new w.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
  );
  assert.equal($('#category-dropdown').hidden, false);
  assert.ok(w.document.activeElement.closest('#category-dropdown'));
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(w.document.activeElement.id, 'categories-button');
  console.log(
    'PASS homepage, categories, keyboard focus, mobile menu state, dropdown keys, unchanged image URLs',
  );
  await route('/shop', () => !!$('#shop-grid'));
  assert.equal($$('#shop-grid .product-card').length, 16);
  assert.equal(w.document.activeElement.id, 'main', 'Route navigation focuses main content');
  assert.equal($('[data-nav=shop]').getAttribute('aria-current'), 'page');
  assert.equal($('#main').hasAttribute('aria-busy'), false);
  assert.equal($('#result-count').getAttribute('role'), 'status');
  $('#search-input').value = 'avocado';
  submit('#search-form');
  await waitFor(() => $$('#shop-grid .product-card').length === 1, 'search results');
  assert.match($('#shop-grid').textContent, /Avocados/);
  $('#price-filter').value = '100';
  $('#price-filter').dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.match($('#shop-grid').textContent, /No groceries found/);
  assert.equal($('#price-filter').getAttribute('aria-valuetext'), '$1.00');
  click('[data-action="reset-filters"]');
  await waitFor(() => $$('#shop-grid .product-card').length === 16, 'filter reset');
  console.log('PASS search, price filters, empty state, reset');
  click('[data-action="add"][data-id="1"]');
  assert.equal($('#cart-count').textContent, '1');
  click('#cart-button');
  assert.ok($('#modal').open);
  click('#modal [data-action="increment"]');
  assert.equal($('#cart-count').textContent, '2');
  click('#modal [data-action="checkout"]');
  assert.ok($('#auth-form'));
  click('[data-action="auth-switch"]');
  fill('#auth-form', {
    name: 'UI Test Buyer',
    email: 'ui-buyer@example.com',
    password: 'UITestPass123!',
  });
  submit('#auth-form');
  await waitFor(() => !!$('#checkout-form'), 'registration to checkout');
  fill('#checkout-form', {
    name: 'UI Test Buyer',
    phone: '+84900123456',
    address: '123 Demo Street, Demo City',
  });
  $('#checkout-form select[name="slot_id"]').selectedIndex = 1;
  submit('#checkout-form');
  await waitFor(() => !!$('.order-card'), 'placed order');
  assert.ok($('#modal').open, 'Order confirmation stays visible after navigation');
  assert.match($('#modal').textContent, /is confirmed/);
  click('[data-action="close-modal"]');
  assert.equal($('#cart-count').textContent, '0');
  assert.match($('.order-card').textContent, /Placed/);
  assert.match($('.order-card').textContent, /\$10\.97/);
  console.log('PASS basket, registration, checkout, confirmation, order history');
  click('#account-button');
  click('[data-action="logout"]');
  await waitFor(() => !!$('.market-hero'), 'logout');
  click('#account-button');
  fill('#auth-form', { email: 'admin@freshcart.local', password: 'WrongPassword!' });
  submit('#auth-form');
  await waitFor(
    () => $('#auth-form .form-error').textContent.includes('incorrect'),
    'wrong password shown',
  );
  assert.equal(
    w.document.activeElement,
    $('#auth-form .form-error'),
    'Server form errors receive focus',
  );
  fill('#auth-form', { password: 'FreshCart123!' });
  submit('#auth-form');
  await waitFor(() => !!$('.metric-grid'), 'admin sign in');
  assert.match($('.metric-grid').textContent, /\$10\.97/);
  await route('/admin/orders', () => !!$('.admin-order-tools'));
  click('[data-action="advance-order"]');
  await waitFor(() => $('.status-pill')?.textContent === 'Preparing', 'order status updated');
  console.log('PASS admin dashboard and order fulfillment');
  await route('/admin/products', () => !!$('#admin-products-table'));
  click('[data-action="edit-product"][data-id="1"]');
  fill('#product-form', { name: 'Organic Hass Avocados', stock: '15', price: '3.59' });
  submit('#product-form');
  await waitFor(
    () => !$('#modal').open && $('#admin-products-table').textContent.includes('$3.59'),
    'product save',
  );
  click('[data-action="new-product"]');
  fill('#product-form', {
    name: 'UI Test Apples',
    category: 'Fresh fruits',
    unit: '1 pack',
    price: '2.50',
    stock: '5',
    image: '/static/images/apple.jpg',
    description: 'Fresh test apples',
  });
  submit('#product-form');
  await waitFor(
    () => $('#admin-products-table').textContent.includes('UI Test Apples'),
    'create product',
  );
  const row = $$('#admin-products-table tr').find((r) => r.textContent.includes('UI Test Apples'));
  row.querySelector('[data-action="archive-product"]').click();
  click('[data-action="confirm-archive"]');
  await waitFor(
    () => !$('#admin-products-table').textContent.includes('UI Test Apples'),
    'archive product',
  );
  console.log('PASS admin product edit, create, archive');
  await route('/admin/slots', () => !!$('.slot-capacity'));
  const capacity = $('.slot-capacity');
  capacity.elements.capacity.value = '12';
  capacity.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await waitFor(
    () => $('#toast').textContent === 'Delivery capacity updated.',
    'slot capacity save',
  );
  await route('/admin/import', () => !!$('#import-form'));
  fill('#import-form', { identifier: 'https://example.com/16' });
  submit('#import-form');
  await waitFor(
    () => $('#import-form .form-error').textContent.includes('DummyJSON'),
    'invalid API source state',
  );
  fill('#import-form', { identifier: '16' });
  submit('#import-form');
  await waitFor(() => !!$('#import-save-form'), 'live DummyJSON preview');
  assert.match($('#import-preview img').src, /cdn\.dummyjson\.com/);
  assert.equal($('#import-save-form').elements.name.value, 'Apple');
  fill('#import-save-form', { stock: '10', price: '2.49' });
  submit('#import-save-form');
  await waitFor(
    () => !!$('#admin-products-table') && $('#admin-products-table').textContent.includes('Apple'),
    'save API product',
  );
  await route('/admin/import', () => !!$('#import-form'));
  fill('#import-form', { identifier: '16' });
  submit('#import-form');
  await waitFor(() => !!$('#import-save-form'), 'existing API product preview');
  assert.ok($('#import-save-form').dataset.id, 'Reimport targets the existing product');
  assert.equal(
    $('#import-save-form').elements.price.value,
    '2.49',
    'Reimport preserves the store price',
  );
  submit('#import-save-form');
  await waitFor(() => !!$('#admin-products-table'), 'update existing API product');
  const catalog = await w.api('/api/products');
  assert.equal(catalog.products.filter((p) => p.source_id === 'dummyjson:16').length, 1);
  console.log(
    'PASS delivery capacity, API URL validation, live DummyJSON preview, API photo, and save',
  );
  assert.deepEqual(failures, [], 'No unhandled JavaScript errors');
  console.log('All DOM integration checks passed.');
  w.close();
})().catch((error) => {
  console.error(error);
  w.close();
  process.exitCode = 1;
});
