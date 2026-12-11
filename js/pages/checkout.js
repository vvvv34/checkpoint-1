// Renders checkout and preserves the signed-in shopper’s draft across page updates.
function checkoutPage(slots) {
  if (!cartLines().length)
    return renderHTML(`<div class="shell">{{0}}{{1}}</div>`,
      breadcrumb('Checkout'),
      emptyState('Your basket is empty', 'Pick a few fresh favorites before checking out.'),
    );
  if (!state.user)
    return renderHTML(`<div class="shell">{{0}}{{1}}<div style="text-align:center;margin-top:20px"><button class="primary-button" data-action="signin-checkout">Sign in to checkout {{2}}</button></div></div>`,
      breadcrumb('Checkout'),
      emptyState(
        'Let’s get to know you.',
        'Sign in or create an account to place your order.',
        '',
        '',
        'user',
      ),
      icon('arrow-right'),
    );
  let address = {};
  try {
    address = JSON.parse(localStorage.getItem(`freshcart-address-${state.user.id}`) || '{}');
  } catch {}
  if (!address || typeof address !== 'object' || Array.isArray(address)) address = {};
  // Offer windows with space left and prefer the current draft over the saved address.
  const options = slots.filter((s) => s.booked < s.capacity);
  const draft = state.checkoutDraft?.userId === state.user.id ? state.checkoutDraft : {};
  address = {
    ...address,
    ...draft,
  };
  // Reuse the checkout token while editing this order so a retry can identify it.
  const token = draft.token || crypto.randomUUID();
  const slotOptions = options.map((slot) => renderHTML(`
    <option value="${slot.id}">
      ${formatDelivery(slot.date)}· ${escapeHTML(slot.time)}(${slot.capacity - slot.booked}available)
    </option>
  `)).join('');
  const basketItems = cartLines().map((line) => cartItem(line, false)).join('');
  const noSlots = options.length === 0;
  let deliveryMessage = '';
  if (noSlots) {
    deliveryMessage = renderHTML(`
      <p class="form-error">All delivery slots are full. Refresh availability or return later.</p>
      <button type="button" class="secondary-button" data-action="refresh">Refresh availability</button>
    `);
  }

  return renderHTML(`
    <div class="shell">
      ${breadcrumb('Checkout')}
      <div class="page-heading">
        <div>
          <h1>Checkout</h1>
          <p>Demo only: confirm your address, delivery window, and total. No real payment or delivery.</p>
        </div>
      </div>
      <form id="checkout-form" class="checkout-layout" data-token="${escapeHTML(token)}">
        <div>
          <section class="panel">
            <h2>Where are we delivering?</h2>
            <div class="form-stack">
              <div class="form-row">
                <label class="form-field">
                  Full name
                  <input name="name" required autocomplete="name" maxlength="80"
                    value="${escapeHTML(address.name || state.user.name)}">
                </label>
                <label class="form-field">
                  Phone number
                  <input name="phone" type="tel" required autocomplete="tel" maxlength="30"
                    value="${escapeHTML(address.phone || '')}" placeholder="Your delivery contact number">
                </label>
              </div>
              <label class="form-field">
                Delivery address
                <textarea name="address" required autocomplete="street-address" maxlength="500"
                  placeholder="House / apartment, street, district, city">${escapeHTML(address.address || '')}</textarea>
              </label>
              <label class="form-field">
                Choose a delivery window
                <select name="slot_id" required>
                  <option value="">Select a delivery slot</option>
                  ${slotOptions}
                </select>
                <small>Delivery times use Vietnam time (UTC+7).</small>
              </label>
              ${deliveryMessage}
            </div>
          </section>
          <section class="panel">
            <h2>Stock and substitutions</h2>
            <p>Checkout checks stock against DummyJSON before saving your demo order. This demo does not
              process replacements or item adjustments. You can cancel before preparation starts.</p>
            <input type="hidden" name="substitution" value="refund">
          </section>
          <section class="panel">
            <h2>Payment method</h2>
            <label class="radio-option">
              <input type="radio" checked disabled>
              <span>Cash on delivery<small>Demo choice only. No money is collected.</small></span>
            </label>
          </section>
        </div>
        <aside class="panel checkout-summary">
          <h2>Your order</h2>
          ${basketItems}
          ${summaryLines()}
          <p class="form-error" role="alert"></p>
          <button type="submit" class="primary-button" ${noSlots ? 'disabled' : ''}>
            Place order ${icon('arrow-right')}
          </button>
          <p>${icon('shield')} Totals and stock are confirmed at checkout.</p>
        </aside>
      </form>
    </div>
  `);
}

// Send product IDs, quantities, and the displayed total for a fresh check.
async function submitCheckout(form) {
  captureCheckoutDraft();
  const details = formObject(form);
  const items = cartLines().map((line) => ({
    product_id: line.product.id,
    quantity: line.quantity,
  }));
  const order = await api('/api/orders', 'POST', {
    ...details,
    slot_id: Number(details.slot_id),
    checkout_token: form.dataset.token,
    expected_total_cents: cartSubtotal() + deliveryFee(),
    items,
  });

  // Remember the delivery contact only after the order succeeds.
  const address = { name: details.name, address: details.address, phone: details.phone };
  try {
    localStorage.setItem(`freshcart-address-${state.user.id}`, JSON.stringify(address));
  } catch {}
  state.cart = {};
  state.checkoutDraft = null;
  saveCart();
  navigate('#/orders', { orderId: order.id });
}

// Remember the current form values before the page is rebuilt.
function captureCheckoutDraft() {
  const form = $('#checkout-form');
  if (form && state.user && cartLines().length)
    state.checkoutDraft = {
      ...formObject(form),
      userId: state.user.id,
      token: form.dataset.token,
    };
}
// Restore the draft only for the account that entered it.
function restoreCheckoutDraft() {
  const form = $('#checkout-form');
  const draft = state.checkoutDraft;
  if (!form || draft?.userId !== state.user?.id) return;
  for (const name of ['name', 'phone', 'address', 'slot_id']) {
    const field = form.elements.namedItem(name);
    if (field && draft[name] !== undefined) field.value = draft[name];
  }
}
