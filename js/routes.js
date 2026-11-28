const pageFiles = {
  '/': 'index.html',
  '/shop': 'products.html',
  '/offers': 'offers.html',
  '/saved': 'saved.html',
  '/product': 'product.html',
  '/cart': 'cart.html',
  '/checkout': 'checkout.html',
  '/orders': 'orders.html',
};

function pageHref(route) {
  const path = route.replace(/^#/, '');
  return path.startsWith('/') && !path.startsWith('//')
    ? './index.html#' + path
    : route;
}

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
  if (url.href !== location.href) history.pushState(null, '', url);
  void renderRoute().then(() => showPageNotice(notice));
}
