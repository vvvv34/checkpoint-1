// Tests the live-only catalog, migration, and checkout behavior with a simulated DummyJSON API.
// Run: node tests/source-product.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const catalogUrl = 'https://dummyjson.com/products/category/groceries?limit=0';
const productUrl = 'https://dummyjson.com/products/16';
const apple = {
  id: 16, title: 'Apple', category: 'groceries', price: 1.99, stock: 20,
  description: 'Fresh apples',
  images: ['https://cdn.dummyjson.com/product-images/groceries/apple/1.webp'],
};
const newGrocery = { ...apple, id: 50, title: 'New grocery', discountPercentage: 10 };
const storeKey = 'freshcart-store-v1';
// Give the browser old catalog rows to verify that they cannot override DummyJSON.
const storage = new Map([
  [storeKey, JSON.stringify({
    userId: 1,
    users: [{ id: 1, name: 'Admin', email: 'admin@freshcart.local', role: 'admin' }],
    products: [
      { id: 700, source_id: 'dummyjson:16', name: 'Local title', price_cents: 777, stock: 3, active: false },
      { id: 16, name: 'Manual product' },
    ],
    slots: [],
    orders: [{ id: 7, user_id: 1, status: 'Placed', items: [{ product_id: 700, quantity: 1 }] }],
  })],
  ['freshcart-cart', JSON.stringify({ 700: 2, 16: 1 })],
  ['freshcart-saved', JSON.stringify([700, 16])],
]);
let offline = false;
let price = 1.99;
const calls = [];
const context = vm.createContext({
  URL, AbortSignal, navigator: {},
  localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
  fetch: async (url, options) => {
    calls.push(url);
    assert.equal(options.cache, 'no-store');
    if (offline) throw new Error('offline');
    const item = { ...apple, price };
    if (url === catalogUrl) return { ok: true, json: async () => ({ products: [item, newGrocery] }) };
    assert.equal(url, productUrl);
    return { ok: true, json: async () => item };
  },
});
for (const file of ['js/config.js', 'js/catalog.js', 'js/api.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
}

const run = (code) => vm.runInContext(code, context);
const api = context.api;
(async () => {
  assert.equal(run('JSON.stringify(state.cart)'), '{"16":2}');
  assert.equal(run('JSON.stringify(savedProducts)'), '[16]');
  const { products } = await api('/api/products');
  assert.equal(calls[0], catalogUrl);
  assert.equal(products.length, 2);
  assert.equal(products[0].id, 16);
  assert.equal(products[0].name, 'Apple');
  assert.equal(products[0].price_cents, 199);
  assert.equal(products[0].stock, 20);
  assert.equal(products[1].category, 'Groceries');
  assert.equal(products[1].price_cents, 179);
  assert.equal(products[1].old_price_cents, 199);

  const preview = await api('/api/admin/import-preview', 'POST', { identifier: '16' });
  assert.equal(calls.at(-1), productUrl);
  assert.equal(preview.product.image, apple.images[0]);
  await assert.rejects(api('/api/admin/products/16', 'PATCH', { price: 8 }), /unavailable/);
  await api('/api/orders/7', 'PATCH', { action: 'cancel' });
  assert.equal(JSON.parse(storage.get(storeKey)).orders[0].status, 'Cancelled');
  assert.equal(JSON.parse(storage.get(storeKey)).products, undefined);

  const { slots } = await api('/api/delivery-slots');
  const checkout = {
    name: 'Demo Buyer', phone: '+84900123456', address: '123 Test Street',
    slot_id: slots[0].id, checkout_token: 'demo',
    expected_total_cents: 199 + 399,
    items: [{ product_id: 16, quantity: 1 }],
  };
  // Change the source price after basket review and confirm the original total is refused.
  price = 2.99;
  await assert.rejects(api('/api/orders', 'POST', checkout), /total has changed/);
  assert.equal(JSON.parse(storage.get(storeKey)).orders.length, 1);
  const order = await api('/api/orders', 'POST', { ...checkout, expected_total_cents: 299 + 399 });
  assert.equal(JSON.parse(storage.get(storeKey)).orders[1].items[0].price_cents, 299);
  assert.equal((await api('/api/products')).products[0].stock, 20);
  // Check that a new catalog load fails but an already-placed order can still be retried safely.
  offline = true;
  await assert.rejects(api('/api/products'), /DummyJSON is unavailable/);
  const retry = await api('/api/orders', 'POST', checkout);
  assert.equal(retry.id, order.id);
  assert.equal(retry.repeated, true);
  assert.equal(JSON.parse(storage.get(storeKey)).orders.length, 2);
  console.log('PASS live-only catalog, legacy basket migration, read-only admin, checkout repricing, and offline behavior.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
