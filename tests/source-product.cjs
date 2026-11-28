// Run with Node.js. This fixture exercises the same catalog and product paths as the browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { catalogFetch, catalogURL, groceries } = require('./catalog-fixture.cjs');

const storage = new Map();
const calls = [];
const context = vm.createContext({
  AbortSignal,
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  },
  fetch: (url) => {
    calls.push(url);
    return catalogFetch(url);
  },
  reconcileCart: () => {},
  updateHeader: () => {},
});
for (const file of ['config.js', 'catalog.js', 'api.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8'), context);
}
const run = (code) => vm.runInContext(code, context);

(async () => {
  await run('refreshCatalog()');
  assert.equal(calls[0], catalogURL);
  assert.equal(run('state.products.length'), groceries.length);
  assert.equal(run('state.products.find((p) => p.id === 17).sourceId'), 16);
  assert.equal(run('state.products.find((p) => p.sourceId === 18).category'), 'Pet supplies');
  assert.equal(run('state.products.find((p) => p.sourceId === 36).price_cents'), 800);
  assert.equal(run('state.products.find((p) => p.sourceId === 36).old_price_cents'), 1000);
  const detail = await run('fetchProduct(16)');
  assert.equal(calls[1], 'https://dummyjson.com/products/16');
  assert.equal(detail.name, 'Apple');
  assert.equal(detail.stock, 4);
  await assert.rejects(run('fetchProduct(49)'), (error) => error.status === 404);
  context.fetch = async () => Response.json(groceries[1]);
  await assert.rejects(run('fetchProduct(16)'), /different product/);

  const [reimported] = run(`availableProducts({
    products: [
      { id: 17, source_id: 'dummyjson:16', active: false, stock: 99 },
      { id: 41, source_id: 'dummyjson:16', active: true, stock: 39 },
    ],
    orders: [{ status: 'Placed', items: [{ product_id: 17, quantity: 2 }] }],
  })`);
  assert.equal(reimported.id, 41);
  assert.equal(reimported.stock, 2, 'Old reservations apply to the live product after reimport');

  context.fetch = async () => { throw new Error('offline'); };
  run('state.catalog = null');
  await run('refreshCatalog()');
  assert.equal(run('state.products[0].name'), 'Apple');
  assert.match(run('state.catalogError'), /last catalog/);

  storage.clear();
  run('state.catalog = null');
  await run('refreshCatalog()');
  assert.equal(run('state.catalog'), null);
  assert.match(run('state.catalogError'), /Try again/);
  console.log('PASS live catalog, all grocery items, legacy IDs, API discounts, detail, and offline cache');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
