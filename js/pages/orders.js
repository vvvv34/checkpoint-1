// Displays order receipts and the available customer or admin actions for each order.
// Render the saved receipt details and choose actions based on role and status.
function orderCard(order, admin = false) {
  const statusIndex = orderStatuses.indexOf(order.status);
  return renderHTML(`<article class="order-card"><div class="order-heading"><div><h2>Order #FC{{0}}</h2><p>Placed {{1}} · {{2}} items</p></div><span class="status-pill {{3}}">{{4}}</span></div><div class="order-progress">{{5}}</div><div class="order-details"><div><strong>{{6}} {{7}} · {{8}}</strong>Delivery window · Vietnam time</div><div><strong>{{9}} · {{10}}</strong>{{11}}{{12}}</div></div><div class="order-items">{{13}}</div><details class="order-receipt"><summary>View price breakdown</summary>{{14}}<div class="summary-line"><span>Subtotal</span><strong>{{15}}</strong></div><div class="summary-line"><span>Delivery</span><strong>{{16}}</strong></div></details><div class="order-bottom"><span>{{17}}</span><strong>{{18}}</strong>{{19}}{{20}}</div></article>`,
    String(order.id).padStart(4, '0'),
    formatDate(order.created_at),
    order.items.reduce((s, i) => s + i.quantity, 0),
    order.status === 'Delivered' ? 'delivered' : '',
    escapeHTML(order.status),
    order.status === 'Cancelled'
      ? renderHTML(`<span>Order cancelled · No payment due</span>`)
      : orderStatuses
          .map((s, i) => renderHTML(`<span class="{{0}}">{{1}}</span>`, i <= statusIndex ? 'done' : '', s))
          .join(''),
    icon('calendar'),
    formatDelivery(order.delivery_date),
    escapeHTML(order.delivery_time),
    escapeHTML(order.name),
    escapeHTML(order.phone),
    escapeHTML(order.address),
    admin ? renderHTML(`<br>{{0}}`, escapeHTML(order.email)) : '',
    order.items
      .map((i) =>
        renderHTML(`<span class="order-thumb">{{0}}{{1}}× {{2}}</span>`,
          imageTag(i.image, i.name),
          escapeHTML(i.name),
          i.quantity,
        ),
      )
      .join(''),
    order.items
      .map((i) =>
        renderHTML(`<div class="summary-line"><span>{{0}}× {{1}}</span><strong>{{2}}</strong></div>`,
          escapeHTML(i.name),
          i.quantity,
          money(i.price_cents * i.quantity),
        ),
      )
      .join(''),
    money(order.subtotal_cents),
    money(order.delivery_cents),
    order.status === 'Cancelled'
      ? 'Cancelled · No payment due'
      : 'Cash on delivery · No substitutions',
    money(order.total_cents),
    !admin && order.status === 'Placed'
      ? renderHTML(`<div class="order-actions"><button class="secondary-button" data-action="edit-order" data-id="{{0}}">Edit delivery details</button><button class="secondary-button" data-action="cancel-order" data-id="{{1}}">Cancel order</button></div>`, order.id, order.id)
      : '',
    admin && statusIndex >= 0 && statusIndex < 3
      ? renderHTML(`<div class="admin-order-tools"><button class="primary-button" data-action="advance-order" data-id="{{0}}" data-status="{{1}}">Mark {{2}}{{3}}</button></div>`,
          order.id,
          orderStatuses[statusIndex + 1],
          orderStatuses[statusIndex + 1].toLowerCase(),
          icon('arrow-right'),
        )
      : '',
  );
}
// Order history is available after sign-in.
async function loadOrdersPage() {
  if (state.user) {
    const data = await api('/api/orders');
    return ordersPage(data.orders);
  }

  return renderHTML(`
    <div class="shell">
      ${breadcrumb('My orders')}
      ${emptyState(
        'Sign in to view your orders',
        'Sign in to view your previous orders and track your deliveries.',
        '', '', 'box',
      )}
      <div style="text-align:center;margin-top:20px">
        <button class="primary-button" data-action="signin">Sign in to see your orders</button>
      </div>
    </div>
  `);
}

// Show the signed-in shopper’s order history or an empty state.
function ordersPage(orders) {
  return renderHTML(`<div class="shell">{{0}}<div class="page-heading"><div><h1>My orders</h1><p>Track deliveries and view receipts. Edit or cancel before preparation starts.</p></div><a href="#/shop" class="text-link">Keep shopping {{1}}</a></div>{{2}}</div>`,
    breadcrumb('My orders'),
    icon('arrow-right'),
    orders.length
      ? orders.map((o) => orderCard(o)).join('')
      : emptyState(
          'Your first fresh delivery awaits.',
          'Once you place an order, you can follow its progress here.',
          '#/shop',
          'Fill your basket',
          'box',
        ),
  );
}
// Prefill editable delivery contact details from the selected placed order.
function editOrderDialog(order) {
  openModal(
    'Edit delivery details',
    renderHTML(`<form id="edit-order-form" data-id="{{0}}" class="form-stack"><p>Details can be changed until preparation starts. Your delivery window stays the same.</p><label class="form-field">Full name<input name="name" required maxlength="80" autocomplete="name" value="{{1}}"></label><label class="form-field">Phone number<input name="phone" type="tel" required maxlength="30" autocomplete="tel" value="{{2}}"></label><label class="form-field">Delivery address<textarea name="address" required maxlength="500" autocomplete="street-address">{{3}}</textarea></label><p class="form-error" role="alert"></p><button type="submit" class="primary-button">Save delivery details</button></form>`,
      order.id,
      escapeHTML(order.name),
      escapeHTML(order.phone),
      escapeHTML(order.address),
    ),
    'edit-order',
  );
}
