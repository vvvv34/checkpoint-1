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
  } catch {
    toast("Could not save the basket. Allow browser storage and try again.");
    return false;
  }
  updateHeader();
  return true;
}
function changeQuantity(id, delta) {
  const p = state.products.find((p) => p.id === Number(id));
  if (!p || !Number.isInteger(delta)) return false;
  const previousCart = { ...state.cart };
  const next = (state.cart[id] || 0) + delta;
  if (next > Math.min(p.stock, 99))
    return toast('That’s all the available stock for this product.');
  if (next <= 0) delete state.cart[id];
  else state.cart[id] = next;
  const active = document.activeElement;
  const action = active?.dataset?.action;
  const parent = active?.closest('[data-add]');
  if (!saveCart()) { state.cart = previousCart; updateHeader(); return false; }
  refreshAddControls();
  if (state.modalMode === 'cart') renderCart();
  if (state.modalMode === 'cart') {
    const row = $$('[data-action="' + action + '"]').find(
      (button) => Number(button.dataset.id) === id && button.closest('#modal'),
    );
    (row || $('#modal-close')).focus({
      preventScroll: true,
    });
  } else if (parent && action) {
    const replacement = $('[data-action="' + action + '"]', parent) || $('button', parent);
    replacement?.focus({
      preventScroll: true,
    });
  }
  if (['/cart', '/checkout'].includes(currentRoute().path)) renderRoute(false);
  return true;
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
function basketNotice() {
  return state.basketChanges?.length
    ? renderHTML(`<section class="shell basket-notice" role="status"><strong>Your basket was updated</strong><ul>{{0}}</ul><button class="secondary-button" data-action="dismiss-basket-notice">Got it</button></section>`,
        state.basketChanges
          .map((change) => renderHTML(`<li>{{0}}</li>`, escapeHTML(change)))
          .join(''),
      )
    : '';
}
