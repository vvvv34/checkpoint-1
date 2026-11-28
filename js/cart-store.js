// cart-store.js — FreshCart
function cartLines() {
  return Object.entries(state.cart)
    .map(([id, quantity]) => ({
      product: state.products.find((p) => p.id === Number(id)),
      quantity,
    }))
    .filter((l) => l.product);
}
function cartSubtotal() {
  return cartLines().reduce((sum, l) => sum + l.product.price_cents * l.quantity, 0);
}
function deliveryFee() {
  return cartSubtotal() >= FREE_DELIVERY_CENTS ? 0 : DELIVERY_FEE_CENTS;
}
function saveCart() {
  try {
    localStorage.setItem('freshcart-cart', JSON.stringify(state.cart));
  } catch {}
  updateHeader();
}
function changeQuantity(id, delta) {
  const p = state.products.find((p) => p.id === Number(id));
  if (!p) return;
  const next = (state.cart[id] || 0) + delta;
  if (delta > 0 && next > Math.min(p.stock, 99))
    return toast('That’s all the available stock for this product.');
  if (next <= 0) delete state.cart[id];
  else state.cart[id] = next;
  const active = document.activeElement;
  const action = active?.dataset?.action;
  const parent = active?.closest('[data-add]');
  saveCart();
  refreshAddControls();
  const scope = active.closest('[data-cart-area]');
  const { path } = currentRoute();
  if (state.modalMode === 'cart') renderCart();
  if (path === '/cart') fillCartArea($('[data-cart-area="page"]'));
  if (path === '/checkout') void renderRoute(false);
  if (scope) {
    const buttons = $$('button:not(:disabled)', scope).filter((button) => !button.closest('[hidden]'));
    (buttons.find((button) => button.dataset.action === action && Number(button.dataset.id) === id)
      || buttons.find((button) => button.dataset.action === 'remove')
      || $('a.primary-button:not([hidden])', scope)
      || (state.modalMode === 'cart' ? $('#modal-close') : $('#main'))).focus({ preventScroll: true });
  } else if (parent && action) {
    const buttons = $$('button:not(:disabled)', parent).filter((button) => !button.closest('[hidden]'));
    (buttons.find((button) => button.dataset.action === action) || buttons[0])?.focus({ preventScroll: true });
  }
}
function reconcileCart() {
  const changes = [];
  for (const id of Object.keys(state.cart)) {
    const p = state.products.find((p) => p.id === Number(id));
    const previous = state.cart[id];
    if (!p || !p.stock) {
      delete state.cart[id];
      changes.push(`${p?.name || 'Product #' + id} was removed because it is unavailable.`);
    } else if (previous > p.stock) {
      state.cart[id] = p.stock;
      changes.push(`${p.name}: quantity changed from ${previous} to ${p.stock}.`);
    }
  }
  if (changes.length) state.basketChanges = [...(state.basketChanges || []), ...changes];
  saveCart();
}
