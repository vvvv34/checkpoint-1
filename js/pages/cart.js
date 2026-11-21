// pages/cart.js — FreshCart
function cartItem({ product: p, quantity }, editable = true) {
  return renderHTML(`<div class="cart-item">{{0}}<div><h3>{{1}}</h3><small>{{2}}{{3}}</small>{{4}}</div><div class="cart-item-price"><strong>{{5}}</strong>{{6}}</div></div>`,
    imageTag(p.image, p.name),
    escapeHTML(p.name),
    escapeHTML(p.unit),
    !editable ? ' · Qty ' + quantity : '',
    editable
      ? renderHTML(`<div class="qty-control"><button data-action="decrement" data-id="{{0}}" aria-label="Remove one {{1}}">{{2}}</button><strong>{{3}}</strong><button data-action="increment" data-id="{{4}}" aria-label="Add one {{5}}" {{6}}>{{7}}</button></div>`,
          p.id,
          escapeHTML(p.name),
          icon('minus'),
          quantity,
          p.id,
          escapeHTML(p.name),
          quantity >= p.stock || quantity >= 99 ? 'disabled' : '',
          icon('plus'),
        )
      : '',
    money(p.price_cents * quantity),
    editable ? renderHTML(`<button data-action="remove" data-id="{{0}}">Remove</button>`, p.id) : '',
  );
}
function summaryLines() {
  const subtotal = cartSubtotal();
  return renderHTML(`<div class="summary-line"><span>Subtotal</span><strong>{{0}}</strong></div><div class="summary-line"><span>Delivery</span><strong>{{1}}</strong></div><div class="summary-line summary-total"><span>Total</span><strong>{{2}}</strong></div>`,
    money(subtotal),
    deliveryFee() === 0 ? 'Free' : money(deliveryFee()),
    money(subtotal + deliveryFee()),
  );
}
function renderCart() {
  const lines = cartLines();
  const subtotal = cartSubtotal();
  openModal(
    'Your fresh basket',
    lines.length
      ? renderHTML(`<div>{{0}}</div><div class="cart-footer"><div class="delivery-progress">{{1}}</div>{{2}}<button class="primary-button" data-action="checkout">Continue to checkout {{3}}</button></div>`,
          lines.map((l) => cartItem(l)).join(''),
          subtotal >= 3500
            ? 'Good news! Your order qualifies for free delivery.'
            : `You’re ${money(3500 - subtotal)}away from free delivery.`,
          summaryLines(),
          icon('arrow-right'),
        )
      : emptyState(
          'Something good belongs here.',
          'Your basket is waiting for a few fresh favorites.',
          '#/shop',
          'Explore groceries',
        ),
    'cart',
    true,
  );
}
