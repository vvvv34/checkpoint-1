// pages/checkout.js — FreshCart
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
  const options = slots.filter((s) => s.booked < s.capacity);
  const draft = state.checkoutDraft?.userId === state.user.id ? state.checkoutDraft : {};
  address = {
    ...address,
    ...draft,
  };
  const token = draft.token || crypto.randomUUID();
  return renderHTML(`<div class="shell">{{0}}<div class="page-heading"><div><h1>Checkout</h1><p>Demo only: confirm your address, delivery window, and total. No real payment or delivery.</p></div></div><form id="checkout-form" class="checkout-layout" data-token="{{1}}"><div><section class="panel"><h2>Where are we delivering?</h2><div class="form-stack"><div class="form-row"><label class="form-field">Full name<input name="name" required autocomplete="name" maxlength="80" value="{{2}}"></label><label class="form-field">Phone number<input name="phone" type="tel" required autocomplete="tel" maxlength="30" value="{{3}}" placeholder="Your delivery contact number"></label></div><label class="form-field">Delivery address<textarea name="address" required autocomplete="street-address" maxlength="500" placeholder="House / apartment, street, district, city">{{4}}</textarea></label><label class="form-field">Choose a delivery window<select name="slot_id" required><option value="">Select a delivery slot</option>{{5}}</select><small>Delivery times use Vietnam time (UTC+7).</small></label>{{6}}</div></section><section class="panel"><h2>Stock and substitutions</h2><p>Local demo stock is reduced when an order is saved. This demo does not process replacements or item adjustments. You can cancel before preparation starts.</p><input type="hidden" name="substitution" value="refund"></section><section class="panel"><h2>Payment method</h2><label class="radio-option"><input type="radio" checked disabled><span>Cash on delivery<small>Demo choice only. No money is collected.</small></span></label></section></div><aside class="panel checkout-summary"><h2>Your order</h2>{{7}}{{8}}<p class="form-error" role="alert"></p><button type="submit" class="primary-button" {{9}}>Place order {{10}}</button><p>{{11}} Totals and stock are confirmed at checkout.</p></aside></form></div>`,
    breadcrumb('Checkout'),
    token,
    escapeHTML(address.name || state.user.name),
    escapeHTML(address.phone || ''),
    escapeHTML(address.address || ''),
    options
      .map((s) =>
        renderHTML(`<option value="{{0}}">{{1}}· {{2}}({{3}}available)</option>`,
          s.id,
          formatDelivery(s.date),
          escapeHTML(s.time),
          s.capacity - s.booked,
        ),
      )
      .join(''),
    !options.length ? renderHTML(`<p class="form-error">All delivery slots are full. Refresh availability or return later.</p><button type="button" class="secondary-button" data-action="refresh">Refresh availability</button>`) : '',
    cartLines()
      .map((l) => cartItem(l, false))
      .join(''),
    summaryLines(),
    !options.length ? 'disabled' : '',
    icon('arrow-right'),
    icon('shield'),
  );
}
function captureCheckoutDraft() {
  const form = $('#checkout-form');
  if (form && state.user && cartLines().length)
    state.checkoutDraft = {
      ...formObject(form),
      userId: state.user.id,
      token: form.dataset.token,
    };
}
function restoreCheckoutDraft() {
  const form = $('#checkout-form');
  const draft = state.checkoutDraft;
  if (!form || draft?.userId !== state.user?.id) return;
  for (const name of ['name', 'phone', 'address', 'slot_id']) {
    const field = form.elements.namedItem(name);
    if (field && draft[name] !== undefined) field.value = draft[name];
  }
}
