// Maps storefront routes to HTML files and carries short-lived notices between pages.
const pageFiles = {
  '/': 'index.html',
  '/shop': 'products.html',
  '/offers': 'offers.html',
  '/saved': 'saved.html',
  '/product': 'product.html',
  '/cart': 'cart.html',
  '/checkout': 'checkout.html',
  '/orders': 'orders.html',
  '/admin': 'admin.html',
  '/admin/products': 'admin-products.html',
  '/admin/orders': 'admin-orders.html',
  '/admin/slots': 'admin-slots.html',
  '/admin/import': 'admin-import.html',
};

// Build product links with the source product ID as a query parameter.
function pageHref(route) {
  const [path, query = ''] = route.replace(/^#/, '').split('?');
  const product = path.match(/^\/product\/(\d+)$/);
  if (product) return './pages/product.html?id=' + product[1];
  const file = pageFiles[path];
  return file
    ? './' + (file === 'index.html' ? '' : 'pages/') + file + (query ? '?' + query : '')
    : route;
}

// Read an explicit hash route first, then infer the route from the HTML filename.
function currentRoute() {
  if (location.hash.startsWith('#/')) {
    const [path, query] = location.hash.slice(1).split('?');
    return { path, params: new URLSearchParams(query) };
  }
  const file = location.pathname.split('/').pop() || 'index.html';
  const params = new URLSearchParams(location.search);
  let path = Object.keys(pageFiles).find((route) => pageFiles[route] === file) || '/not-found';
  if (path === '/product') {
    const id = params.get('id');
    path = /^\d+$/.test(id ?? '') ? '/product/' + id : '/not-found';
  }
  return { path, params };
}

function navigate(route, notice) {
  const url = new URL(pageHref(route), document.baseURI);
  if (url.href === location.href) {
    void renderRoute().then(() => showPageNotice(notice));
    return;
  }
  // Store the notice for the destination page before loading its HTML file.
  if (notice)
    sessionStorage.setItem('freshcart-page-notice', JSON.stringify({ url: url.href, notice }));
  location.assign(url.href);
}

// Remove the notice after reading it so it only appears once.
function takePageNotice() {
  const saved = sessionStorage.getItem('freshcart-page-notice');
  if (!saved) return;
  sessionStorage.removeItem('freshcart-page-notice');
  const { url, notice } = JSON.parse(saved);
  if (url === location.href) showPageNotice(notice);
}
