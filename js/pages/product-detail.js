// Renders a live grocery product, its availability, and items from the same department.
function productPage(id) {
  // Find the product by its DummyJSON ID in the loaded catalog.
  const product = state.products.find((item) => item.id === id);
  if (!product) {
    return renderHTML(`
      <div class="shell">
        ${breadcrumb('Product')}
        ${emptyState(
          'This shelf is empty',
          'This product may have been removed. Browse our other fresh finds.',
          '', '', 'box',
        )}
        <a href="#/shop" class="primary-button">Back to groceries</a>
      </div>
    `);
  }

  // Show a short list of other groceries in the same department.
  const related = state.products.filter((item) => item.category === product.category && item.id !== id);
  let relatedSection = '';
  if (related.length > 0) {
    const cards = related.slice(0, 5).map(card).join('');
    relatedSection = `
      <section class="section-space">
        <div class="section-heading"><h2>More in this department</h2></div>
        <div class="product-grid">${cards}</div>
      </section>
    `;
  }

  let oldPrice = '';
  if (product.old_price_cents > product.price_cents) {
    oldPrice = `<span class="old-price">${money(product.old_price_cents)}</span>`;
  }
  const description = product.description || 'No product description has been supplied.';
  const inStock = product.stock > 0;
  const availability = inStock ? `${icon('check')}In stock · ${product.stock} available` : 'Currently out of stock';
  const sourceUrl = `${GROCERY_API.baseURL}/${product.id}`;

  return renderHTML(`
    <div class="shell">
      ${breadcrumb(product.name)}
      <div class="product-detail">
        <div class="detail-image">${imageTag(product.image, product.name)}</div>
        <div class="detail-copy">
          <a class="eyebrow" href="${shopLink(product.category)}">${escapeHTML(product.category)}</a>
          <h1>${escapeHTML(product.name)}</h1>
          <p class="product-unit">${escapeHTML(product.unit)}</p>
          <div class="price-row">
            <span class="price">${money(product.price_cents)}</span>
            ${oldPrice}
          </div>
          <p class="description">${escapeHTML(description)}</p>
          <p class="availability ${inStock ? '' : 'out'}">${availability}</p>
          <div data-add="${id}">${addControl(product)}</div>
          <div class="detail-note">
            <p>${icon('truck')} Free delivery on orders $35+ · $3.99 otherwise</p>
            <p>${icon('shield')} Pay cash on delivery</p>
            <p>${icon('leaf')} Choose your preferred delivery window at checkout</p>
          </div>
        </div>
      </div>
      <p><a class="text-link" href="${sourceUrl}" target="_blank" rel="noopener noreferrer">View product on DummyJSON ↗</a></p>
      ${relatedSection}
    </div>
  `);
}
