// Renders the grocery homepage using products and departments from the live catalog.
function homePage() {
  const products = state.products;
  if (products.length === 0) {
    return renderHTML(`
      <div class="shell home-storefront">
        <section class="empty-catalog">
          <span class="eyebrow">FRESHCART</span>
          <h1>The shelves are being stocked.</h1>
          <p>No groceries are available yet. Please check back later.</p>
        </section>
      </div>
    `);
  }

  // Prefer a fruit from the in-stock products for the main feature.
  const inStock = products.filter((product) => product.stock > 0);
  const hero = inStock.find((product) => product.category === 'Fresh fruits') || inStock[0] || products[0];
  const heroName = escapeHTML(hero.name);
  const heroUrl = pageHref('/product/' + hero.id);
  const heroStock = hero.stock > 0 ? hero.stock + ' available' : 'Out of stock';

  const categoryLinks = state.categories.map((category) => `
    <a class="category-chip" href="${shopLink(category)}">
      <span class="category-emoji" aria-hidden="true">${categoryEmoji[category]}</span>
      <span><strong>${escapeHTML(category)}</strong><small>${categoryCount(category)} products</small></span>
    </a>
  `).join('');

  const tabs = ['All', 'Fresh fruits', 'Vegetables', 'Dairy & eggs'];
  const tabButtons = tabs.map((category) => {
    const selected = state.homeCategory === category;
    return `
      <button data-action="home-category" data-category="${escapeHTML(category)}"
        class="${selected ? 'active' : ''}" aria-pressed="${selected}">${escapeHTML(category)}</button>
    `;
  }).join('');

  // Apply the selected department and avoid repeating these products in the next section.
  let featured = products;
  if (state.homeCategory !== 'All') {
    featured = products.filter((product) => product.category === state.homeCategory);
  }
  featured = featured.slice(0, 5);
  const featuredCards = featured.length > 0
    ? featured.map(card).join('')
    : emptyState('No products in this department', 'Choose another category.');
  const more = products.filter((product) => !featured.includes(product)).slice(0, 10);

  let moreSection = '';
  if (more.length > 0) {
    moreSection = `
      <section class="reference-section trending-section" aria-labelledby="trending-title">
        <div class="section-heading">
          <h2 id="trending-title">Browse the catalog</h2>
          <a href="#/shop" class="text-link">View all ${products.length} products ${icon('arrow-right')}</a>
        </div>
        <div class="product-grid">${more.map(card).join('')}</div>
      </section>
    `;
  }

  return renderHTML(`
    <div class="shell home-storefront">
      <section class="market-hero" aria-labelledby="market-title">
        <div class="market-intro">
          <p class="eyebrow">FRESHCART / THE GROCERY SHELF</p>
          <h1 id="market-title">What’s on<br>your list?</h1>
          <p>Fruit for the bowl. Eggs for breakfast.<br>Find what you need, check the price, and fill your basket.</p>
          <a href="#/shop" class="primary-button">Browse ${products.length} groceries ${icon('arrow-right')}</a>
          <span class="market-caption">${inStock.length} products in stock · Prices in USD</span>
        </div>
        <article class="market-feature">
          <div class="market-feature-heading"><span>ON THE SHELF</span><span>${escapeHTML(hero.category)}</span></div>
          <a class="market-feature-image" href="${heroUrl}" aria-label="View ${heroName}">${imageTag(hero.image, hero.name)}</a>
          <div class="market-feature-details">
            <div>
              <h2><a href="${heroUrl}">${heroName}</a></h2>
              <p>${escapeHTML(hero.unit)} · ${heroStock}</p>
            </div>
            <strong>${money(hero.price_cents)}</strong>
          </div>
        </article>
      </section>
      <div class="market-terms">
        <p>${icon('truck')} <span><strong>$3.99 delivery</strong> · Free on orders $35+</span></p>
        <p>${icon('calendar')} <span>Choose an available window at checkout</span></p>
        <p>${icon('bag')} <span>Cash on delivery · Demo store</span></p>
      </div>
      <nav class="category-strip" aria-label="Grocery departments">${categoryLinks}</nav>
      <section class="reference-section featured-section" aria-labelledby="featured-title">
        <div class="section-heading">
          <div>
            <p class="eyebrow">BROWSE BY DEPARTMENT</p>
            <h2 id="featured-title">On the shelves</h2>
          </div>
          <div class="product-tabs" aria-label="Product categories">${tabButtons}</div>
        </div>
        <div class="product-grid" id="featured-grid">${featuredCards}</div>
      </section>
      <aside class="market-delivery">
        <div>
          <p class="eyebrow">BEFORE YOU CHECK OUT</p>
          <h2>A delivery window<br>that fits your day.</h2>
        </div>
        <div>
          <p>Available windows cover the next 7 days. Pick a date and time at checkout; availability depends on the bookings already made.</p>
          <p>Delivery costs $3.99, or $0 when your groceries total $35 or more. All times are Vietnam time (UTC+7).</p>
          <a class="text-link" href="#/shop">Continue shopping ${icon('arrow-right')}</a>
        </div>
      </aside>
      ${moreSection}
    </div>
  `);
}
