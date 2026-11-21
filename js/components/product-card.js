// components/product-card.js — FreshCart
function addControl(p) {
  const qty = state.cart[p.id] || 0;
  if (qty)
    return renderHTML(`<div class="qty-control"><button data-action="decrement" data-id="{{0}}" aria-label="Remove one {{1}}">{{2}}</button><strong aria-live="polite">{{3}}</strong><button data-action="increment" data-id="{{4}}" aria-label="Add one {{5}}" {{6}}>{{7}}</button></div>`,
      p.id,
      escapeHTML(p.name),
      icon('minus'),
      qty,
      p.id,
      escapeHTML(p.name),
      qty >= p.stock || qty >= 99 ? 'disabled' : '',
      icon('plus'),
    );
  return renderHTML(`<button class="add-button" data-action="add" data-id="{{0}}" {{1}}><span>{{2}}</span>{{3}}</button>`,
    p.id,
    p.stock === 0 ? 'disabled' : '',
    p.stock === 0 ? 'Out of stock' : 'Add to basket',
    icon('plus'),
  );
}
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
function card(p) {
  const discount =
    p.old_price_cents > p.price_cents
      ? Math.round((1 - p.price_cents / p.old_price_cents) * 100)
      : 0;
  return renderHTML(`<article class="product-card"><div class="product-topline"><small>{{0}}</small>{{1}}</div><a class="product-image-button" href="#/product/{{2}}">{{3}}</a><p class="product-unit"><span>{{4}}</span></p><div class="price-row"><span class="price">{{5}}</span>{{6}}</div><h3><a class="product-title" href="#/product/{{7}}">{{8}}</a></h3><div class="availability {{9}}">{{10}}</div><div data-add="{{11}}">{{12}}</div></article>`,
    escapeHTML(p.category),
    savedButton(p),
    p.id,
    imageTag(p.image, p.name),
    escapeHTML(p.unit),
    money(p.price_cents),
    discount ? renderHTML(`<span class="old-price">{{0}}</span><span class="discount-badge">−{{1}}%</span>`, money(p.old_price_cents), discount) : '',
    p.id,
    escapeHTML(p.name),
    p.stock ? '' : 'out',
    p.stock ? `${icon('check')}In stock` : 'Currently unavailable',
    p.id,
    addControl(p),
  );
}
function toggleSaved(id) {
  const saved = savedProducts.includes(id);
  savedProducts = saved ? savedProducts.filter((p) => p !== id) : [...savedProducts, id];
  try {
    localStorage.setItem('freshcart-saved', JSON.stringify(savedProducts));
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
