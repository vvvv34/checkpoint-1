/* Check the authored HTML, old URLs and startup with actual resources served over HTTP. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { catalogFetch } = require('./catalog-fixture.cjs');
const { JSDOM, VirtualConsole } = require(process.env.FRESHCART_JSDOM_PATH || 'jsdom');
const base = process.env.FRESHCART_TEST_URL || 'http://127.0.0.1:5050';
const files = ['products', 'offers', 'saved', 'product', 'cart', 'checkout', 'orders'];

async function waitFor(check) {
  const end = Date.now() + 8000;
  while (!check() && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(check(), 'Store view has loaded');
}

(async () => {
  const authored = fs.readFileSync('index.html', 'utf8');
  assert.match(authored, /<form id="checkout-form"/);
  assert.match(authored, /<article class="product-card" data-slot/);
  const projectUrl = 'https://example.test/checkpoint-1/';
  const projectPage = new JSDOM(authored, { url: projectUrl, runScripts: 'dangerously' });
  try {
    const { document } = projectPage.window;
    assert.ok(document.querySelector('section#grocery-chat'));
    assert.equal(document.baseURI, projectUrl, 'Assets resolve under the Pages project path');
    assert.equal(document.querySelector('[data-nav="shop"]').href, projectUrl + '#/shop');
  } finally {
    projectPage.window.close();
  }
  for (const path of ['/', '/index.html', ...files.map((name) => '/pages/' + name + '.html')]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    assert.equal(await response.text(), authored, 'Old URLs serve the same authored HTML');
  }
  for (const [, src] of authored.matchAll(/<script[^>]*src="([^"]+)"/g)) {
    const response = await fetch(new URL(src, base));
    assert.equal(response.status, 200, src);
    assert.match(response.headers.get('content-type'), /javascript/);
    assert.doesNotMatch(await response.text(), /(?:innerHTML|outerHTML|insertAdjacentHTML|createElement|cloneNode|DOMParser|document\.write)\b/);
  }
  assert.equal((await fetch(base + '/pages/admin.html')).status, 404);
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => errors.push(error.message));
  for (const path of ['/', '/pages/products.html', '/pages/product.html?id=17']) {
    const dom = await JSDOM.fromURL(base + path, {
      resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole,
      beforeParse(window) {
        window.scrollTo = () => {};
        window.HTMLElement.prototype.scrollIntoView = () => {};
        window.fetch = (url, options) => catalogFetch(new URL(url, window.document.baseURI).href, options);
      },
    });
    try {
      const { document, location } = dom.window;
      await waitFor(() => document.querySelector('.initial-loading')?.hidden);
      const main = document.querySelector('#main');
      assert.equal(main.querySelector('#page-error').hidden, true, main.querySelector('#page-error').textContent);
      if (path.includes('product.html')) {
        assert.equal(main.querySelector('[data-product-name]').textContent, 'Apple');
      } else {
        const view = path === '/' ? '/' : '/shop';
        assert.ok(main.querySelector(`[data-view="${view}"]:not([hidden]) .product-card:not([hidden])`));
      }
      if (path === '/') {
        document.querySelector('[data-nav="shop"]').click();
        await waitFor(() => !document.querySelector('[data-view="/shop"]').hidden);
        assert.equal(location.hash, '#/shop');
      }
    } finally {
      dom.window.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS static HTML and JavaScript assets, legacy URLs, and actual loading of home, shop and product');
})().catch((error) => { console.error(error); process.exitCode = 1; });
