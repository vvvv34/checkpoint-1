// Exercises storefront navigation, filters, checkout, and admin pages in JSDOM.
/* DOM integration checks for the localStorage storefront. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { fetchGroceries, useHashNavigation } = require('./storefront-fixture.cjs');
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
w.fetch = fetchGroceries;
const scripts = [
  ...fs.readFileSync('index.html', 'utf8').matchAll(/<script defer src="(\.\/js\/[^"]+)"/g),
]
  .map((match) => match[1])
  .filter((path) => !path.endsWith('chart.umd.js'));
for (const path of scripts) vm.runInContext(fs.readFileSync(path, 'utf8'), dom.getInternalVMContext(), { filename: path });
useHashNavigation(w);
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
    'https://cdn.dummyjson.com/product-images/groceries/cucumber/1.webp',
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
  // Check the shop grid and the way search and filtering update it.
  await route('/shop', () => !!$('#shop-grid'));
  assert.equal($$('#shop-grid .product-card').length, 16);
  assert.equal(w.document.activeElement.id, 'main', 'Route navigation focuses main content');
  assert.equal($('[data-nav=shop]').getAttribute('aria-current'), 'page');
  assert.equal($('#main').hasAttribute('aria-busy'), false);
  assert.equal($('#result-count').getAttribute('role'), 'status');
  $('#search-input').value = 'apple';
  submit('#search-form');
  await waitFor(() => $$('#shop-grid .product-card').length === 1, 'search results');
  assert.match($('#shop-grid').textContent, /Apple/);
  $('#price-filter').value = '100';
  $('#price-filter').dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.match($('#shop-grid').textContent, /No groceries found/);
  assert.equal($('#price-filter').getAttribute('aria-valuetext'), '$1.00');
  click('[data-action="reset-filters"]');
  await waitFor(() => $$('#shop-grid .product-card').length === 16, 'filter reset');
  console.log('PASS search, price filters, empty state, reset');
  click('[data-action="add"][data-id="16"]');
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
    confirm_password: 'UITestPass123!',
  });
  submit('#auth-form');
  await waitFor(() => !!$('#checkout-form') && $('#modal-title').textContent === 'Save your recovery code', 'registration to checkout');
  click('[data-action="close-modal"]');
  fill('#checkout-form', {
    name: 'UI Test Buyer',
    phone: '+84900123456',
    address: '123 Demo Street, Demo City',
  });
  $('#checkout-form select[name="slot_id"]').selectedIndex = 1;
  submit('#checkout-form');
  await waitFor(() => !!$('.order-card'), 'placed order');
  assert.ok($('#modal').open, 'Order confirmation stays visible after navigation');
  assert.match($('#modal').textContent, /demo order is ready/);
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
  assert.match($('#admin-products-table').textContent, /Apple/);
  assert.equal($('[data-action="edit-product"]'), null);
  assert.equal($('[data-action="new-product"]'), null);
  // Force an outage and verify that the admin page offers a retry instead of displaying saved products.
  w.fetch = async () => { throw new Error('offline'); };
  click('[data-action="refresh-catalog"]');
  await waitFor(() => $('#main').textContent.includes('DummyJSON is unavailable'), 'source outage');
  assert.equal($('#admin-products-table'), null);
  w.fetch = fetchGroceries;
  click('#catalog-retry');
  await waitFor(() => !!$('#admin-products-table'), 'catalog retry');
  console.log('PASS admin read-only catalog, source outage, and retry');
  await route('/admin/slots', () => !!$('.slot-capacity'));
  const capacity = $('.slot-capacity');
  capacity.elements.capacity.value = '12';
  capacity.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await waitFor(
    () => $('#toast').textContent === 'Delivery capacity updated.',
    'slot capacity save',
  );
  // Check URL validation and the read-only product preview.
  await route('/admin/import', () => !!$('#import-form'));
  fill('#import-form', { identifier: 'https://example.com/16' });
  submit('#import-form');
  await waitFor(
    () => $('#import-form .form-error').textContent.includes('DummyJSON'),
    'invalid API source state',
  );
  fill('#import-form', { identifier: '16' });
  submit('#import-form');
  await waitFor(() => !!$('#import-preview img'), 'DummyJSON preview');
  assert.match($('#import-preview img').src, /cdn\.dummyjson\.com/);
  assert.match($('#import-preview h3').textContent, /Apple/);
  assert.equal($('#import-save-form'), null);
  console.log('PASS delivery capacity, API URL validation, and read-only DummyJSON preview');
  assert.deepEqual(failures, [], 'No unhandled JavaScript errors');
  console.log('All DOM integration checks passed.');
  w.close();
})().catch((error) => {
  console.error(error);
  w.close();
  process.exitCode = 1;
});
