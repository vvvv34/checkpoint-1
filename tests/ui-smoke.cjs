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
const scripts = [
  ...fs.readFileSync('index.html', 'utf8').matchAll(/<script defer src="(\.\/js\/[^"]+)"/g),
]
  .map((match) => match[1]);
for (const path of scripts) vm.runInContext(fs.readFileSync(path, 'utf8'), dom.getInternalVMContext());
const $$ = (selector) => [...w.document.querySelectorAll(selector)].filter((element) =>
  !element.closest('[hidden], dialog:not([open])') || ['modal', 'category-dropdown'].includes(element.id),
);
const $ = (selector) => $$(selector)[0] || null;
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
  await waitFor(() => $$('.product-card').length === 6, 'homepage products');
  assert.match($('h1').textContent, /What’s on\s*your list\?/);
  click('[data-action="home-category"][data-category="Vegetables"]');
  await waitFor(() => $('#featured-grid .product-title')?.textContent === 'Cucumber', 'homepage category tab');
  assert.equal(
    $('#featured-grid .product-card img').getAttribute('src'),
    'https://cdn.dummyjson.com/product-images/groceries/cucumber/1.webp',
    'Use the image stored in the current grocery catalog',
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
  assert.equal($$('#shop-grid .product-card').length, 6);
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
  assert.match($('[data-shop-empty]').textContent, /No groceries found/);
  assert.equal($('#price-filter').getAttribute('aria-valuetext'), '$1.00');
  click('[data-action="reset-filters"]');
  await waitFor(() => $$('#shop-grid .product-card').length === 6, 'filter reset');
  console.log('PASS search, price filters, empty state, reset');
  click('[data-action="add"][data-id="17"]');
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
  click('#modal [data-action="close-modal"]');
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
  assert.match($('.order-card').textContent, /\$7\.97/);
  console.log('PASS basket, registration, checkout, confirmation, order history');
  click('#account-button');
  click('[data-action="logout"]');
  await waitFor(() => !!$('.market-hero'), 'logout');
  assert.equal($('a[href*="admin"]'), null);
  await route('/admin', () => !!$('[data-view="/not-found"]'));
  await assert.rejects(w.api('/api/admin/products'), (error) => error.status === 404);
  await route('/offers', () => !!$('#shop-grid'));
  assert.deepEqual($$('#shop-grid .product-title').map((item) => item.textContent), ['Protein Powder']);
  assert.match($('#shop-grid .price').textContent, /\$8\.00/);
  console.log('PASS removed management routes and API-based discounts');
  const originalSlots = [...w.document.querySelectorAll('#shop-grid [data-slot]')];
  vm.runInContext(`{
    const sample = state.catalog[0];
    for (let n = 1; n <= 20; n++) state.catalog.push({ ...sample, sourceId: 500 + n, name: 'API grocery ' + n });
    reloadProducts();
  }`, dom.getInternalVMContext());
  await route('/shop', () => $('#result-count').textContent === '26 products');
  assert.equal($$('#shop-grid .product-card').length, 12);
  assert.equal($('[data-page-label]').textContent, 'Page 1 of 3');
  click('[data-action="next-page"]');
  assert.equal($('[data-page-label]').textContent, 'Page 2 of 3');
  click('[data-action="next-page"]');
  assert.deepEqual($$('#shop-grid .product-title').map((item) => item.textContent), ['API grocery 19', 'API grocery 20']);
  assert.deepEqual([...w.document.querySelectorAll('#shop-grid [data-slot]')], originalSlots, 'Browse by filling the same elements from index.html');
  assert.deepEqual(failures, [], 'No unhandled JavaScript errors');
  console.log('All DOM integration checks passed.');
  w.close();
})().catch((error) => {
  console.error(error);
  w.close();
  process.exitCode = 1;
});
