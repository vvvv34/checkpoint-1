// Shares deterministic grocery responses and a JSDOM navigation helper across tests.
const assert = require('node:assert/strict');

const products = [
  [16, 'Apple'], [17, 'Beef Steak'], [18, 'Cat Food'], [19, 'Chicken Meat'],
  [20, 'Cooking Oil'], [21, 'Cucumber'], [23, 'Eggs'], [24, 'Fish Steak'],
  [25, 'Green Bell Pepper'], [26, 'Green Chili Pepper'], [27, 'Honey Jar'],
  [28, 'Ice Cream'], [29, 'Juice'], [30, 'Kiwi'], [31, 'Lemon'], [35, 'Potatoes'],
].map(([id, title]) => ({
  id, title, category: 'groceries', price: 3.49, stock: 20,
  description: title,
  images: [`https://cdn.dummyjson.com/product-images/groceries/${title.toLowerCase().replaceAll(' ', '-')}/1.webp`],
}));

// Accept only the grocery list and product endpoints expected by the tests.
async function fetchGroceries(url) {
  const { origin, pathname, search } = new URL(url);
  assert.equal(origin, 'https://dummyjson.com');
  if (pathname === '/products/category/groceries') {
    assert.equal(search, '?limit=0');
    return { ok: true, json: async () => ({ products }) };
  }
  const product = products.find((row) => pathname === `/products/${row.id}`);
  assert.ok(product, `Unexpected DummyJSON endpoint: ${url}`);
  return { ok: true, json: async () => product };
}

// Route tests through the normal page renderer inside one JSDOM document.
function useHashNavigation(window) {
  // JSDOM cannot navigate between full pages. Exercise the same renderer on the hash routes.
  window.navigate = async (route, notice) => {
    const url = new URL(route, window.location.href);
    window.history.pushState(null, '', url);
    await window.renderRoute();
    window.showPageNotice(notice);
  };
}

module.exports = { fetchGroceries, useHashNavigation };
