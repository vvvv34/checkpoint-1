// Run: node tests/source-product.cjs — built-in Node modules only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
let calls = [];
const source = {
  id: 16, title: 'Apple', category: 'groceries', price: 1.99, stock: 20,
  description: '<script>external text</script>',
  images: ['https://cdn.dummyjson.com/product-images/groceries/apple/1.webp'],
};
const context = vm.createContext({
  URL, AbortSignal,
  localStorage: { getItem: () => null },
  fetch: async url => { calls.push(url); return { ok: true, status: 200, json: async () => source }; },
});
for (const file of ['js/config.js', 'js/catalog.js', 'js/pages/product-detail.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
}
const run = code => vm.runInContext(code, context);
(async () => {
  run(`state.products = [{id: 700, source_id: 'dummyjson:16', price_cents: 777, stock: 3}];`);
  const result = await run('loadProductSource(700)');
  assert.equal(calls[0], 'https://dummyjson.com/products/16');
  assert.equal(result.source.name, 'Apple');
  assert.equal(result.source.price_cents, 199);
  assert.equal(run('state.products[0].price_cents'), 777);
  assert.equal(run('state.products[0].stock'), 3);
  await run('loadProductSource(999)');
  assert.equal(calls.length, 1, 'Unknown store IDs must not request upstream IDs');
  context.fetch = async () => { throw new Error('offline'); };
  const failed = await run('loadProductSource(700)');
  assert.equal(failed.source, null);
  assert.match(failed.error, /could not be refreshed/);
  context.fetch = async () => ({ ok: true, json: async () => ({ ...source, id: 17 }) });
  assert.equal((await run('loadProductSource(700)')).source, null, 'Mismatched source ID rejected');
  run(`state.products.push({id: 701, source_id: ''});`);
  assert.equal((await run('loadProductSource(701)')).error, '', 'Manual products stay available');
  console.log('PASS source mapping, live fetch normalization, local price/stock preservation, offline, mismatched IDs, manual products.');
})().catch(error => { console.error(error); process.exitCode = 1; });
