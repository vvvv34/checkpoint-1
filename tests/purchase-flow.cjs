// Exercises customer shopping, checkout, order editing, cancellation, and account recovery.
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
// Start with a basket that includes an excessive quantity and an unavailable product.
w.localStorage.setItem('freshcart-dummyjson-cart', JSON.stringify({ 16: 99, 999999: 1 }));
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
  click('[data-action="save-product"][data-id="16"]');
  const save = $('[data-action="save-product"][data-id="16"]');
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
  await waitFor(() => $('#result-count')?.textContent === '1 product', 'new search');
  assert.equal($('#stock-filter').checked, false);
  assert.equal($('#sort-select').value, 'featured');
  click('[data-action="add"][data-id="16"]');
  click('#cart-button');
  click('[data-action="checkout"]');
  click('[data-action="auth-switch"]');
  fill('#auth-form', {
    name: 'Flow Buyer',
    email: 'flow-buyer@example.com',
    password: 'FlowPass123!',
    confirm_password: 'FlowPass123!',
  });
  submit('#auth-form');
  await waitFor(
    () => !!$('#checkout-form') && $('#modal-title').textContent === 'Save your recovery code',
    'register',
  );
  const recoveryCode = $('#modal input[readonly]').value;
  click('[data-action="close-modal"]');
  fill('#checkout-form', {
    name: 'Draft Name',
    phone: '+84900123456',
    address: '123 Draft Street',
  });
  $('#checkout-form select').selectedIndex = 1;
  const slot = $('#checkout-form select').value;
  const token = $('#checkout-form').dataset.token;
  click('#cart-button');
  click('#modal [data-action="increment"]');
  click('#modal-close');
  await waitFor(
    () => $('#checkout-form .cart-item small').textContent.includes('Qty 2'),
    'basket edit',
  );
  assert.equal($('#checkout-form').elements.address.value, '123 Draft Street');
  assert.equal($('#checkout-form select').value, slot);
  assert.equal($('#checkout-form').dataset.token, token);
  const originalApi = w.api;
  // Simulate a full delivery window and check that checkout preserves the draft.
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
  await route('/shop', () => !!$('#shop-grid'));
  click('[data-action="add"][data-id="16"]');
  click('#account-button');
  click('[data-action="logout"]');
  await waitFor(() => !!$('.market-hero'), 'sign out');
  assert.equal($('#cart-count').textContent, '1', 'Signout preserves basket');
  click('#account-button');
  assert.ok(
    !$('#modal').textContent.includes('FreshCart123!'),
    'No administrator credentials exposed',
  );
  // Use the original recovery code to set a new password and rotate the code.
  click('[data-action="recover"]');
  fill('#recover-form', {
    email: 'flow-buyer@example.com',
    code: recoveryCode,
    password: 'ChangedPass123!',
  });
  submit('#recover-form');
  await waitFor(
    () => $('#modal-title').textContent === 'Save your recovery code',
    'recovered account',
  );
  assert.notEqual($('#modal input[readonly]').value, recoveryCode);
  click('[data-action="close-modal"]');
  await waitFor(() => !!$('.order-card'), 'recovery destination');
  assert.deepEqual(failures, [], 'No unhandled JavaScript errors');
  console.log(
    'PASS discovery, filter visibility, focus, draft preservation, conflict recovery, receipt, editing, cancellation, basket retention, recovery',
  );
  w.close();
})().catch((error) => {
  console.error(error);
  w.close();
  process.exitCode = 1;
});
