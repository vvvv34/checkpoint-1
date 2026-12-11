// Builds grocery cards with price, stock, bookmark, and quantity controls.
// Choose between the add button, the quantity stepper, and an unavailable state.
function addControl(product) {
  const quantity = state.cart[product.id] || 0;
  if (quantity > 0) {
    const name = escapeHTML(product.name);
    const atLimit = quantity >= product.stock || quantity >= 99;
    return renderHTML(`
      <div class="qty-control">
        <button data-action="decrement" data-id="${product.id}" aria-label="Remove one ${name}">${icon('minus')}</button>
        <strong aria-live="polite">${quantity}</strong>
        <button data-action="increment" data-id="${product.id}" aria-label="Add one ${name}"
          ${atLimit ? 'disabled' : ''}>${icon('plus')}</button>
      </div>
    `);
  }

  const soldOut = product.stock === 0;
  return renderHTML(`
    <button class="add-button" data-action="add" data-id="${product.id}" ${soldOut ? 'disabled' : ''}>
      <span>${soldOut ? 'Out of stock' : 'Add to basket'}</span>${icon('plus')}
    </button>
  `);
}
// Rebuild visible quantity controls after the basket changes.
function refreshAddControls() {
  $$('[data-add]').forEach((el) => {
    const p = state.products.find((p) => p.id === Number(el.dataset.add));
    if (p) el.innerHTML = addControl(p);
  });
}
function savedButton(p) {
  const saved = savedProducts.includes(p.id);
  return renderHTML(`<button class="save-product {{0}}" data-action="save-product" data-id="{{1}}" aria-label="{{2}} {{3}}" aria-pressed="{{4}}">{{5}}</button>`,
    saved ? 'is-saved' : '',
    p.id,
    saved ? 'Unsave' : 'Save',
    escapeHTML(p.name),
    saved,
    icon('heart'),
  );
}
// Put the product fields beside the HTML elements that display them.
function card(product) {
  const productUrl = pageHref('/product/' + product.id);
  const inStock = product.stock > 0;
  const stockMessage = inStock ? icon('check') + 'In stock' : 'Currently unavailable';

  let discountMarkup = '';
  if (product.old_price_cents > product.price_cents) {
    const discount = Math.round((1 - product.price_cents / product.old_price_cents) * 100);
    if (discount > 0) {
      discountMarkup = `
        <span class="old-price">${money(product.old_price_cents)}</span>
        <span class="discount-badge">−${discount}%</span>
      `;
    }
  }

  return renderHTML(`
    <article class="product-card">
      <div class="product-topline">
        <small>${escapeHTML(product.category)}</small>
        ${savedButton(product)}
      </div>
      <a class="product-image-button" href="${productUrl}">${imageTag(product.image, product.name)}</a>
      <p class="product-unit"><span>${escapeHTML(product.unit)}</span></p>
      <div class="price-row">
        <span class="price">${money(product.price_cents)}</span>
        ${discountMarkup}
      </div>
      <h3><a class="product-title" href="${productUrl}">${escapeHTML(product.name)}</a></h3>
      <div class="availability ${inStock ? '' : 'out'}">${stockMessage}</div>
      <div data-add="${product.id}">${addControl(product)}</div>
    </article>
  `);
}
// Write only the saved product IDs and refresh the affected buttons and counts.
function toggleSaved(id) {
  const saved = savedProducts.includes(id);
  savedProducts = saved ? savedProducts.filter((p) => p !== id) : [...savedProducts, id];
  try {
    localStorage.setItem(savedProductsKey, JSON.stringify(savedProducts));
  } catch {}
  $$(`[data-action="save-product"][data-id="${id}"]`).forEach((button) => {
    const p = state.products.find((p) => p.id === id);
    button.classList.toggle('is-saved', !saved);
    button.setAttribute('aria-pressed', String(!saved));
    button.setAttribute('aria-label', `${saved ? 'Save' : 'Unsave'} ${p.name}`);
  });
  updateHeader();
  if (currentRoute().path === '/saved') {
    const index = $$('[data-action="save-product"]').indexOf(document.activeElement);
    renderRoute(false).then(() => {
      const buttons = $$('[data-action="save-product"]');
      (buttons[Math.min(Math.max(index, 0), buttons.length - 1)] || $('#main')).focus({
        preventScroll: true,
      });
    });
  }
  toast(saved ? 'Product removed from your saved list.' : 'Saved for your next grocery run.');
}
