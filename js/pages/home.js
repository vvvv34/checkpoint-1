// pages/home.js — FreshCart
function homePage() {
  const categories =
    renderHTML(`<nav class="category-strip" aria-label="Grocery departments">`) +
    `${state.categories
      .map((c) =>
        renderHTML(`<a class="category-chip" href="{{0}}"><span class="category-emoji" aria-hidden="true">{{1}}</span><span><strong>{{2}}</strong><small>{{3}}products</small></span></a>`,
          shopLink(c),
          categoryEmoji[c],
          escapeHTML(c),
          categoryCount(c),
        ),
      )
      .join('')}` +
    renderHTML(`</nav>`);
  if (!state.products.length)
    return renderHTML(`<div class="shell home-storefront"><section class="empty-catalog"><span class="eyebrow">FRESHCART</span><h1>The shelves are being stocked.</h1><p>No groceries are available yet. Please check back later.</p>{{0}}</section></div>`,
      state.user?.role === 'admin' ? renderHTML(`<div class="empty-catalog-actions"><a class="primary-button" href="#/admin/import">Import products</a></div>`) : '',
    );
  const selected =
    state.homeCategory === 'All'
      ? state.products
      : state.products.filter((p) => p.category === state.homeCategory);
  const hero =
    state.products.find((p) => p.stock > 0 && p.category === 'Fresh fruits') ||
    state.products.find((p) => p.stock > 0) ||
    state.products[0];
  const featured = selected.slice(0, 5);
  const featuredIds = new Set(featured.map((p) => p.id));
  const more = state.products.filter((p) => !featuredIds.has(p.id)).slice(0, 10);
  const stock = state.products.filter((p) => p.stock > 0).length;
  return renderHTML(`<div class="shell home-storefront">{{0}}<section class="market-hero" aria-labelledby="market-title"><div class="market-intro"><p class="eyebrow">FRESHCART / THE GROCERY SHELF</p><h1 id="market-title">What’s on<br>your list?</h1><p>Fruit for the bowl. Eggs for breakfast.<br>Find what you need, check the price, and fill your basket.</p><a href="#/shop" class="primary-button">Browse {{1}} groceries {{2}}</a><span class="market-caption">{{3}} products in stock · Prices in USD</span></div><article class="market-feature"><div class="market-feature-heading"><span>ON THE SHELF</span><span>{{4}}</span></div><a class="market-feature-image" href="#/product/{{5}}" aria-label="View {{6}}">{{7}}</a><div class="market-feature-details"><div><h2><a href="#/product/{{8}}">{{9}}</a></h2><p>{{10}} · {{11}}</p></div><strong>{{12}}</strong></div></article></section>{{13}}<div class="market-terms"><p>{{14}} <span><strong>$3.99 delivery</strong>{{15}}· Free on orders $35+</span></p><p>{{16}} <span>Choose an available window at checkout</span></p><p>{{17}} <span>Cash on delivery · Demo store</span></p></div>{{18}}{{19}}{{20}}<section class="reference-section featured-section" aria-labelledby="featured-title"><div class="section-heading"><div><p class="eyebrow">BROWSE BY DEPARTMENT</p><h2 id="featured-title">On the shelves</h2></div><div class="product-tabs" aria-label="Product categories">{{21}}</div></div><div class="product-grid" id="featured-grid">{{22}}</div></section>{{23}}<aside class="market-delivery"><div><p class="eyebrow">BEFORE YOU CHECK OUT</p><h2>A delivery window<br>that fits your day.</h2></div><div><p>Available windows cover the next 7 days. Pick a date and time at checkout; availability depends on the bookings already made.</p><p>Delivery costs $3.99, or $0 when your groceries total $35 or more. All times are Vietnam time (UTC+7).</p><a class="text-link" href="#/shop">Continue shopping {{24}}</a></div></aside>{{25}}{{26}}</div>`,
    '\n',
    state.products.length,
    icon('arrow-right'),
    stock,
    escapeHTML(hero.category),
    hero.id,
    escapeHTML(hero.name),
    imageTag(hero.image, hero.name),
    hero.id,
    escapeHTML(hero.name),
    escapeHTML(hero.unit),
    hero.stock > 0 ? hero.stock + ' available' : 'Out of stock',
    money(hero.price_cents),
    '\n',
    icon('truck'),
    ' ',
    icon('calendar'),
    icon('bag'),
    '\n',
    categories,
    '\n',
    ['All', 'Fresh fruits', 'Vegetables', 'Dairy & eggs']
      .map(
        (c) =>
          `<button data-action="home-category" data-category="${escapeHTML(c)}" class="` +
          `${state.homeCategory === c ? 'active' : ''}" aria-pressed="${state.homeCategory === c}` +
          renderHTML(`">{{0}}</button>`, escapeHTML(c)),
      )
      .join(''),
    selected.length
      ? featured.map(card).join('')
      : emptyState('No products in this department', 'Choose another category.'),
    '\n',
    icon('arrow-right'),
    '\n',
    more.length
      ? renderHTML(`<section class="reference-section trending-section" aria-labelledby="trending-title"><div class="section-heading"><h2 id="trending-title">Browse the catalog</h2><a href="#/shop" class="text-link">View all {{0}}products {{1}}</a></div><div class="product-grid">{{2}}</div></section>`,
          state.products.length,
          icon('arrow-right'),
          more.map(card).join(''),
        )
      : '',
  );
}
