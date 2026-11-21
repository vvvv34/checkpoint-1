// pages/products.js — FreshCart
function savedPage() {
  const products = state.products.filter((p) => savedProducts.includes(p.id));
  return renderHTML(`<div class="shell">{{0}}<div class="page-heading"><div><h1>Saved products</h1><p>Saved in this browser, ready for your next grocery run.</p></div></div><div class="product-grid">{{1}}</div></div>`,
    breadcrumb('Saved products'),
    products.length
      ? products.map(card).join('')
      : emptyState(
          'Your saved list is empty',
          'Tap the heart on a product to keep it here for later.',
          '#/shop',
          'Explore groceries',
          'heart',
        ),
  );
}
function shopPage(params, offers = false) {
  const category = params.get('category') || '';
  const query = params.get('q') || '';
  return renderHTML(`<div class="shell">{{0}}<div class="page-heading"><div><h1>{{1}}</h1><p>{{2}}</p></div></div><div class="shop-layout"><aside class="filters" aria-label="Product filters"><div><h2>Shop by category</h2><div class="filter-categories">{{3}}</div></div><div class="filter-block"><h2>Price range</h2><label class="price-limit" for="price-filter">Up to <strong id="price-limit">{{4}}</strong></label><input type="range" id="price-filter" min="100" max="10000" step="100" value="{{5}}" aria-valuetext="{{6}}"></div><div class="filter-block"><label><input type="checkbox" id="stock-filter" {{7}}>{{8}}In stock only</label></div></aside><section class="shop-products" aria-label="Grocery products"><div class="shop-toolbar"><span id="result-count" role="status" aria-live="polite" aria-atomic="true"></span><label>Sort by <select class="sort-select" id="sort-select"><option value="featured">Featured</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="name">Name: A–Z</option></select></label></div><div id="active-filters" class="active-filters" aria-label="Active filters"></div><div class="product-grid" id="shop-grid"></div></section></div></div>`,
    breadcrumb(offers ? 'Price reductions' : 'Shop groceries'),
    offers ? 'Reduced prices' : 'Shop groceries',
    query
      ? `Results for “${escapeHTML(query)}”`
      : 'Compare prices, check stock, and filter by department.',
    ['', ...state.categories]
      .map((c) =>
        renderHTML(`<a class="filter-category {{0}}" href="{{1}}{{2}}">{{3}}<span>{{4}}</span></a>`,
          category === c ? 'active' : '',
          offers ? '#/offers' : shopLink(c, query),
          offers && c ? '?category=' + encodeURIComponent(c) : '',
          escapeHTML(c || 'All groceries'),
          c ? categoryCount(c) : state.products.length,
        ),
      )
      .join(''),
    money(state.maxPrice),
    state.maxPrice,
    money(state.maxPrice),
    state.inStock ? 'checked' : '',
    ' ',
  );
}
function updateShopGrid() {
  const { path, params } = currentRoute();
  if (!['/shop', '/offers'].includes(path)) return;
  const query = (params.get('q') || '').toLowerCase();
  const category = params.get('category');
  let products = state.products.filter(
    (p) =>
      (!category || p.category === category) &&
      (!query || `${p.name} ${p.category} ${p.description}`.toLowerCase().includes(query)) &&
      p.price_cents <= state.maxPrice &&
      (!state.inStock || p.stock > 0) &&
      (path !== '/offers' || p.old_price_cents > p.price_cents),
  );
  if (state.sort === 'price-low') products.sort((a, b) => a.price_cents - b.price_cents);
  if (state.sort === 'price-high') products.sort((a, b) => b.price_cents - a.price_cents);
  if (state.sort === 'name') products.sort((a, b) => a.name.localeCompare(b.name));
  const filters = [
    query ? `Search: ${params.get('q')}` : '',
    category ? `Category: ${category}` : '',
    state.maxPrice < 10000 ? `Up to ${money(state.maxPrice)}` : '',
    state.inStock ? 'In stock only' : '',
    state.sort !== 'featured'
      ? `Sort: ${state.sort === 'price-low' ? 'Price: low to high' : state.sort === 'price-high' ? 'Price: high to low' : 'Name: A–Z'}`
      : '',
  ].filter(Boolean);
  $('#active-filters').innerHTML = filters.length
    ? filters
        .map((label) => renderHTML(`<span>{{0}}</span>`, escapeHTML(label)))
        .join('') + renderHTML(`<button class="text-link" data-action="reset-filters">Clear all</button>`)
    : '';
  $('#result-count').textContent =
    `${products.length} ${products.length === 1 ? 'product' : 'products'}`;
  $('#shop-grid').innerHTML = products.length
    ? products.map(card).join('')
    : emptyState(
        'No groceries found',
        'Try a different search or clear your filters.',
        '',
        '',
        'search',
      ) + renderHTML(`<button class="secondary-button" data-action="reset-filters">Clear filters</button>`);
  $('#sort-select').value = state.sort;
}
