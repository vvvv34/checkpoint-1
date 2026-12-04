// app.js — FreshCart
async function renderRoute(scroll = true) {
  captureCheckoutDraft();
  const version = ++routeVersion;
  const { path, params } = currentRoute();
  if (state.chart) {
    state.chart.destroy();
    state.chart = null;
  }
  $$('[data-nav]').forEach((a) => {
    const active = path === '/' ? a.dataset.nav === 'home' : path.startsWith('/' + a.dataset.nav);
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (scroll) {
    $('.nav-row').classList.remove('menu-expanded');
    $('#menu-button').setAttribute('aria-expanded', 'false');
  }
  const main = $('#main');
  main.setAttribute('aria-busy', 'true');
  if (scroll) main.innerHTML = renderHTML(`<div class="shell route-loading" role="status"><p>Loading page…</p><div class="loading-placeholder" aria-hidden="true"></div><div class="loading-placeholder short" aria-hidden="true"></div></div>`);
  $('#category-dropdown').hidden = true;
  $('#categories-button').setAttribute('aria-expanded', 'false');
  $('#search-input').value = params.get('q') || '';
  const titles = {
    '/': 'Grocery catalog',
    '/shop': 'Shop groceries',
    '/offers': 'Price reductions',
    '/orders': 'My orders',
    '/checkout': 'Checkout',
  };
  document.title = `${path.startsWith('/admin') ? 'Store dashboard' : titles[path] || 'Fresh groceries'} | FreshCart`;
  if (scroll)
    window.scrollTo({
      top: 0,
      behavior: 'instant',
    });
  try {
    let html;
    let summary;
    if (path === '/') html = homePage();
    else if (path === '/saved') html = savedPage();
    else if (path === '/cart') {
      html = renderHTML(`<div class="shell section-space">{{0}}<h1>Your basket</h1><div>{{1}}</div><div class="cart-footer">{{2}}<button class="primary-button" data-action="checkout">Continue to checkout</button></div></div>`,
        breadcrumb('Basket'),
        cartLines()
          .map((line) => cartItem(line))
          .join(''),
        summaryLines(),
      );
    } else if (path === '/shop' || path === '/offers') html = shopPage(params, path === '/offers');
    else if (/^\/product\/\d+$/.test(path)) {
      const id = Number(path.split('/')[2]);
      // Chờ dữ liệu nguồn riêng cho trang chi tiết; routeVersion phía dưới chặn
      // kết quả cũ nếu người dùng đã chuyển sang trang khác lúc fetch đang chạy.
      const result = await loadProductSource(id);
      html = productPage(id, result.source, result.error);
    }
    else if (path === '/checkout') {
      const data =
        state.user && cartLines().length
          ? await api('/api/delivery-slots')
          : {
              slots: [],
            };
      html = checkoutPage(data.slots);
    } else if (path === '/orders') {
      if (!state.user)
        html = renderHTML(`<div class="shell">{{0}}{{1}}<div style="text-align:center;margin-top:20px"><button class="primary-button" data-action="signin">Sign in to see your orders</button></div></div>`,
          breadcrumb('My orders'),
          emptyState(
            'Sign in to view your orders',
            'Sign in to view your previous orders and track your deliveries.',
            '',
            '',
            'box',
          ),
        );
      else html = ordersPage((await api('/api/orders')).orders);
    } else if (path.startsWith('/admin')) {
      if (!state.user)
        html = renderHTML(`<div class="shell">{{0}}{{1}}<div style="text-align:center;margin-top:20px"><button class="primary-button" data-action="signin">Sign in to dashboard</button></div></div>`,
          breadcrumb('Store dashboard'),
          emptyState(
            'Welcome, store owner.',
            'Sign in with an administrator account to manage FreshCart.',
            '',
            '',
            'user',
          ),
        );
      else if (state.user.role !== 'admin')
        html =
          renderHTML(`<div class="shell">{{0}}`, breadcrumb('Store dashboard')) +
          `${emptyState('This area is for the store team.', 'Your customer account can browse groceries and track your own orders.', '#/shop', 'Back to shopping', 'shield')}` +
          renderHTML(`</div>`);
      else if (path === '/admin/products') html = adminProductsPage();
      else if (path === '/admin/orders')
        html = adminOrdersPage((await api('/api/admin/orders')).orders);
      else if (path === '/admin/slots')
        html = adminSlotsPage((await api('/api/delivery-slots')).slots);
      else if (path === '/admin/import') {
        const session = await api('/api/session');
        state.importEnabled = session.import_enabled;
        html = adminImportPage();
      } else {
        summary = await api('/api/admin/summary');
        html = adminOverview(summary);
      }
    } else
      html =
        renderHTML(`<div class="shell">{{0}}`, breadcrumb('Page not found')) +
        `${emptyState('Page not found', 'We couldn’t find that page. Let’s get you back to the groceries.')}` +
        renderHTML(`</div>`);
    if (version !== routeVersion) return;
    $('#main').innerHTML = basketNotice() + html;
    restoreCheckoutDraft();
    if (['/shop', '/offers'].includes(path)) updateShopGrid();
    if (summary) drawChart(summary);
    if (scroll)
      main.focus({
        preventScroll: true,
      });
  } catch (error) {
    if (version !== routeVersion) return;
    $('#main').innerHTML = renderHTML(`<div class="shell section-space">{{0}}<button class="primary-button" data-action="refresh">Try again</button></div>`,
      emptyState('Couldn’t load this page', error.message, '', '', 'box'),
    );
  } finally {
    if (version === routeVersion) main.removeAttribute('aria-busy');
  }
}
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const id = Number(button.dataset.id);
  if (action === 'save-product') toggleSaved(id);
  else if (action === 'contact') $('#contact-button').click();
  else if (action === 'add' || action === 'increment') {
    const changed = changeQuantity(id, 1);
    if (changed && action === 'add') toast('A fresh pick added to your basket.');
  } else if (action === 'decrement') changeQuantity(id, -1);
  else if (action === 'remove') {
    delete state.cart[id];
    saveCart();
    refreshAddControls();
    renderCart();
    ($('#modal [data-action="remove"]') || $('#modal-close')).focus({
      preventScroll: true,
    });
  } else if (action === 'home-category') {
    const category = button.dataset.category;
    state.homeCategory = category;
    const position = window.scrollY;
    await renderRoute(false);
    $$('[data-action="home-category"]')
      .find((item) => item.dataset.category === category)
      ?.focus({
        preventScroll: true,
      });
    window.scrollTo(0, position);
  } else if (action === 'reset-filters') {
    state.maxPrice = 10000;
    state.inStock = false;
    state.sort = 'featured';
    navigate(currentRoute().path === '/offers' ? '#/offers' : '#/shop');
  } else if (action === 'dismiss-basket-notice') {
    state.basketChanges = [];
    button.closest('.basket-notice').remove();
  } else if (action === 'recover') recoveryDialog();
  else if (action === 'setup-recovery') recoverySetupDialog();
  else if (action === 'edit-order')
    await runAction(button, async () => {
      const orders = (await api('/api/orders')).orders;
      const order = orders.find((o) => o.id === id);
      if (order) editOrderDialog(order);
    });
  else if (action === 'cancel-order')
    openModal('Cancel this order?', renderHTML(`<p>The order will not be delivered. Its stock and delivery booking will be released.</p><div class="form-stack"><button class="primary-button" data-action="confirm-cancel-order" data-id="{{0}}">Cancel order</button><button class="secondary-button" data-action="close-modal">Keep order</button></div>`, id), 'cancel-order');
  else if (action === 'confirm-cancel-order')
    await runAction(button, async () => {
      await api(`/api/orders/${id}`, 'PATCH', {
        action: 'cancel',
      });
      closeModal();
      await reloadProducts();
      await renderRoute(false);
      toast('Order cancelled.');
    });
  else if (action === 'auth-switch') authDialog(button.dataset.register === 'true');
  else if (action === 'signin') authDialog();
  else if (action === 'signin-checkout') {
    state.authReturn = '#/checkout';
    authDialog();
  } else if (action === 'checkout') {
    closeModal();
    if (!state.user) {
      state.authReturn = '#/checkout';
      authDialog();
    } else navigate('#/checkout');
  } else if (action === 'close-modal') closeModal();
  else if (action === 'logout')
    await runAction(button, async () => {
      await api('/api/auth/logout', 'POST', {});
      state.user = null;
      state.checkoutDraft = null;
      state.authReturn = null;
      saveCart();
      closeModal();
      navigate('#/', { message: 'You’re signed out. See you soon!' });
    });
  else if (action === 'sync-catalog')
    await runAction(button, async () => {
      const result = await api('/api/admin/catalog-sync', 'POST', {});
      await reloadProducts();
      navigate('#/admin/products', {
        message: `${result.created} groceries imported, ${result.updated} refreshed.`,
      });
    });
  else if (action === 'refresh') {
    await runAction(button, async () => {
      await reloadProducts();
      await renderRoute(false);
    });
  } else if (action === 'edit-product') productDialog(id);
  else if (action === 'new-product') productDialog();
  else if (action === 'archive-product') {
    const p = state.products.find((p) => p.id === id);
    openModal(
      'Take this off the shelf?',
      renderHTML(`<p class="form-help">{{0}} will be hidden from the storefront. Past orders will keep their product details.</p><div class="form-stack" style="margin-top:20px"><button class="primary-button" data-action="confirm-archive" data-id="{{1}}">Archive product</button><button class="secondary-button" data-action="close-modal">Keep product</button></div>`, escapeHTML(p?.name), id),
      'archive',
    );
  } else if (action === 'confirm-archive')
    await runAction(button, async () => {
      await api(`/api/admin/products/${id}`, 'DELETE', {});
      delete state.cart[id];
      await reloadProducts();
      saveCart();
      closeModal();
      await renderRoute(false);
      toast('Product archived.');
    });
  else if (action === 'advance-order')
    await runAction(button, async () => {
      await api(`/api/admin/orders/${id}`, 'PATCH', {
        status: button.dataset.status,
      });
      await renderRoute(false);
      toast('Order status updated.');
    });
});
document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (form.id === 'search-form') return;
  if (
    ![
      'auth-form',
      'checkout-form',
      'product-form',
      'import-form',
      'import-save-form',
      'recover-form',
      'recovery-setup-form',
      'edit-order-form',
    ].includes(form.id) &&
    !form.classList.contains('slot-capacity')
  )
    return;
  event.preventDefault();
  if (form.id === 'auth-form')
    await submitForm(
      form,
      async () => {
        const values = formObject(form);
        if (form.dataset.register === 'true' && values.password !== values.confirm_password) throw new HttpError('Passwords do not match.');
        const result = await api(
          form.dataset.register === 'true' ? '/api/auth/register' : '/api/auth/login',
          'POST',
          formObject(form),
        );
        state.user = result.user;
        updateHeader();
        closeModal();
        const destination =
          state.authReturn || (state.user.role === 'admin' ? '#/admin' : location.href);
        state.authReturn = null;
        navigate(destination, {
          recoveryCode: result.recovery_code,
          message: `Welcome, ${state.user.name.split(' ')[0]}!`,
        });
      },
      form.dataset.register === 'true' ? 'Creating account…' : 'Signing in…',
    );
  else if (form.id === 'checkout-form')
    await submitForm(
      form,
      async () => {
        captureCheckoutDraft();
        const details = formObject(form);
        const result = await api('/api/orders', 'POST', {
          ...details,
          slot_id: Number(details.slot_id),
          checkout_token: form.dataset.token,
          expected_total_cents: cartSubtotal() + deliveryFee(),
          items: cartLines().map((l) => ({
            product_id: l.product.id,
            quantity: l.quantity,
          })),
        });
        try {
          localStorage.setItem(
            `freshcart-address-${state.user.id}`,
            JSON.stringify({
              name: details.name,
              address: details.address,
              phone: details.phone,
            }),
          );
        } catch {}
        state.cart = {};
        state.checkoutDraft = null;
        saveCart();
        try {
          await reloadProducts();
        } catch {}
        navigate('#/orders', { orderId: result.id });
      },
      'Placing your order…',
    );
  else if (form.id === 'recover-form')
    await submitForm(
      form,
      async () => {
        const result = await api('/api/auth/recover', 'POST', formObject(form));
        state.user = result.user;
        updateHeader();
        closeModal();
        navigate(state.authReturn || '#/orders', { recoveryCode: result.recovery_code });
        state.authReturn = null;
      },
      'Resetting password…',
    );
  else if (form.id === 'recovery-setup-form')
    await submitForm(form, async () => {
      const result = await api('/api/auth/recovery-code', 'POST', formObject(form));
      showRecoveryCode(result.recovery_code);
    });
  else if (form.id === 'edit-order-form')
    await submitForm(form, async () => {
      await api(`/api/orders/${form.dataset.id}`, 'PATCH', formObject(form));
      closeModal();
      await renderRoute(false);
      toast('Delivery details updated.');
    });
  else if (form.id === 'product-form')
    await submitForm(form, async () => {
      const id = Number(form.dataset.id);
      const existing = state.products.find((p) => p.id === id) || {};
      await api(
        id ? `/api/admin/products/${id}` : '/api/admin/products',
        id ? 'PATCH' : 'POST',
        formProduct(form, existing),
      );
      await reloadProducts();
      closeModal();
      await renderRoute(false);
      toast(id ? 'Product updated.' : 'A fresh addition to your store.');
    });
  else if (form.id === 'import-form')
    await submitForm(
      form,
      async () => {
        const result = await api('/api/admin/import-preview', 'POST', formObject(form));
        showImportPreview(result.product);
      },
      'Fetching product details…',
    );
  else if (form.id === 'import-save-form')
    await submitForm(form, async () => {
      const id = Number(form.dataset.id);
      await api(
        id ? `/api/admin/products/${id}` : '/api/admin/products',
        id ? 'PATCH' : 'POST',
        formProduct(form, state.importDraft || {}),
      );
      state.importDraft = null;
      await reloadProducts();
      navigate('#/admin/products', { message: 'Imported product added to FreshCart.' });
    });
  else if (form.classList.contains('slot-capacity'))
    await submitForm(
      form,
      async () => {
        await api(`/api/admin/delivery-slots/${form.dataset.id}`, 'PATCH', {
          capacity: Number(formObject(form).capacity),
        });
        await renderRoute(false);
        toast('Delivery capacity updated.');
      },
      '…',
    );
});
document.addEventListener('input', (event) => {
  if (event.target.closest('#checkout-form')) captureCheckoutDraft();
  if (event.target.id === 'price-filter') {
    state.maxPrice = Number(event.target.value);
    $('#price-limit').textContent = money(state.maxPrice);
    event.target.setAttribute('aria-valuetext', money(state.maxPrice));
    updateShopGrid();
  }
  if (event.target.id === 'admin-product-search') {
    const q = event.target.value.toLowerCase();
    $('#admin-products-table').innerHTML = adminProductTable(
      state.products.filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(q)),
    );
  }
});
document.addEventListener('change', (event) => {
  if (event.target.closest('#checkout-form')) captureCheckoutDraft();
  if (event.target.id === 'stock-filter') {
    state.inStock = event.target.checked;
    updateShopGrid();
  }
  if (event.target.id === 'sort-select') {
    state.sort = event.target.value;
    updateShopGrid();
  }
});
$('#search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  state.maxPrice = 10000;
  state.inStock = false;
  state.sort = 'featured';
  navigate(shopLink('', $('#search-input').value.trim()));
});
$('#account-button').addEventListener('click', accountDialog);
$('#menu-button')?.addEventListener('click', () => {
  const open = $('.nav-row').classList.toggle('menu-expanded');
  $('#menu-button').setAttribute('aria-expanded', String(open));
});
$('#cart-button').addEventListener('click', renderCart);
$('#modal-close').addEventListener('click', closeModal);
$('#modal').addEventListener('close', () => {
  state.modalMode = '';
});
$('#modal').addEventListener('click', (event) => {
  if (event.target === $('#modal')) {
    const r = event.target.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      closeModal();
  }
});
$('#categories-button').addEventListener('click', () => {
  const open = $('#category-dropdown').hidden;
  $('#category-dropdown').hidden = !open;
  $('#categories-button').setAttribute('aria-expanded', String(open));
});
document.addEventListener('click', (event) => {
  if (!event.target.closest('.category-menu')) {
    $('#category-dropdown').hidden = true;
    $('#categories-button').setAttribute('aria-expanded', 'false');
  }
});
$('#categories-button').addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    $('#category-dropdown').hidden = false;
    event.currentTarget.setAttribute('aria-expanded', 'true');
    $('#category-dropdown a')?.focus();
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!$('#category-dropdown').hidden) {
    $('#category-dropdown').hidden = true;
    $('#categories-button').setAttribute('aria-expanded', 'false');
    $('#categories-button').focus();
  }
  if ($('.nav-row').classList.contains('menu-expanded')) {
    $('.nav-row').classList.remove('menu-expanded');
    $('#menu-button').setAttribute('aria-expanded', 'false');
    $('#menu-button').focus();
  }
});
function showStoreInformation() {
  openModal('About FreshCart', renderHTML(`<div class="contact-info"><p>FreshCart is a student grocery store demo. Orders and deliveries are for demonstration; there is no staffed support service.</p><div><strong>Delivery terms</strong><p>$3.99 delivery, waived for a grocery subtotal of $35 or more. Available delivery windows are shown at checkout in Vietnam time (UTC+7).</p></div><div><strong>Product information</strong><p>The catalog provides product names, photos, and descriptions. Current prices and stock are shown on each product. Check ingredient labels before making dietary or allergy decisions.</p></div></div>`), 'contact');
}
$('#contact-button').textContent = 'Store info';
$('#contact-button').addEventListener('click', showStoreInformation);
$('#footer-about').addEventListener('click', showStoreInformation);
window.addEventListener('hashchange', () => {
  if ($('#modal').open && !['success', 'recovery-code'].includes(state.modalMode)) closeModal();
  void renderRoute();
});
$('#copyright-year').textContent = new Date().getFullYear();
$('.skip-link').href = location.pathname + location.search + '#main';
(async () => {
  try {
    hydrateIcons();
  } catch (error) {
    $('#main').textContent = error.message + '. Reload the page to try again.';
    return;
  }
  try {
    await refreshCatalogSource(false);
    const [session, products] = await Promise.all([api('/api/session'), api('/api/products')]);
    state.user = session.user;
    state.categories = session.categories;
    state.importEnabled = session.import_enabled;
    state.products = products.products;
    reconcileCart();
    saveCart();
    await renderRoute();
    takePageNotice();
  } catch (error) {
    $('#main').innerHTML = renderHTML(`<div class="shell section-space">{{0}}<button class="primary-button" onclick="location.reload()">Try again</button></div>`,
      emptyState('Couldn’t load the store', error.message, '', '', 'box'),
    );
  }
})();

function showPageNotice(notice) {
  if (!notice) return;
  if (notice.recoveryCode) showRecoveryCode(notice.recoveryCode);
  else if (notice.orderId) {
    openModal(
      'Demo order saved.',
      renderHTML(`<div class="success-box"><div class="success-icon">{{0}}</div><h2>Your demo order is ready.</h2><p>Order #FC{{1}} is saved in this browser.<br>No payment or real delivery is processed. View details in My orders.</p><button class="primary-button" data-action="close-modal">View my order {{2}}</button></div>`,
        icon('check'),
        String(notice.orderId).padStart(4, '0'),
        icon('arrow-right'),
      ),
      'success',
    );
  } else if (notice.message) toast(notice.message);
}

// API nguồn có thể lỗi; hiển thị rõ và cho thử lại, không xóa dữ liệu local.
async function refreshCatalogSource(render = true) {
  const status = document.getElementById('catalog-status');
  const retry = document.getElementById('catalog-retry');
  if (retry.disabled) return;
  retry.disabled = true; retry.hidden = true;
  status.textContent = 'Loading groceries from DummyJSON…';
  try {
    const result = await api('/api/catalog-sync', 'POST');
    status.textContent = 'Source refreshed: ' + result.count + ' groceries. Store prices and stock are managed locally for this demo.';
    if (render) { await reloadProducts(); await renderRoute(false); }
  } catch (error) {
    status.textContent = 'Could not refresh the source. Showing the saved demo catalog. ' + error.message;
    retry.hidden = false;
  } finally { retry.disabled = false; }
}
document.getElementById('catalog-retry').addEventListener('click', () => refreshCatalogSource());
