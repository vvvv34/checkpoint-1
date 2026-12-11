// Starts FreshCart, renders the current route, and connects the interface to storefront actions.
async function renderRoute(scroll = true) {
  captureCheckoutDraft();
  // Give each render a version so a slow request cannot overwrite a newer page.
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
    // Show the source error on pages that need groceries. Order history can still load.
    const usesCatalog = ['/', '/shop', '/offers', '/saved', '/cart', '/checkout', '/admin/products'].includes(path)
      || path.startsWith('/product/');
    if (usesCatalog && state.catalogError) throw state.catalogError;
    let html;
    let summary;
    if (path.startsWith('/admin')) {
      const page = await loadAdminPage(path);
      html = page.html;
      summary = page.summary;
    } else {
      html = await loadStorefrontPage(path, params);
    }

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
// Choose a renderer. Only checkout and order history need extra data here.
async function loadStorefrontPage(path, params) {
  switch (path) {
    case '/':
      return homePage();
    case '/saved':
      return savedPage();
    case '/cart':
      return cartPage();
    case '/shop':
    case '/offers':
      return shopPage(params, path === '/offers');
    case '/checkout': {
      let slots = [];
      if (state.user && cartLines().length) {
        const delivery = await api('/api/delivery-slots');
        slots = delivery.slots;
      }
      return checkoutPage(slots);
    }
    case '/orders':
      return loadOrdersPage();
  }

  if (/^\/product\/\d+$/.test(path)) {
    const productId = Number(path.split('/')[2]);
    return productPage(productId);
  }

  return renderHTML(`
    <div class="shell">
      ${breadcrumb('Page not found')}
      ${emptyState('Page not found', 'We couldn’t find that page. Let’s get you back to the groceries.')}
    </div>
  `);
}

// Use data-action attributes so buttons still work after a page is rendered again.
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
    openModal('Cancel this order?', renderHTML(`<p>The order will not be delivered. The delivery booking will be released.</p><div class="form-stack"><button class="primary-button" data-action="confirm-cancel-order" data-id="{{0}}">Cancel order</button><button class="secondary-button" data-action="close-modal">Keep order</button></div>`, id), 'cancel-order');
  else if (action === 'confirm-cancel-order')
    await runAction(button, async () => {
      await api(`/api/orders/${id}`, 'PATCH', {
        action: 'cancel',
      });
      closeModal();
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
  else if (action === 'refresh-catalog')
    await refreshCatalogSource();
  else if (action === 'refresh') {
    if (state.catalogError) await refreshCatalogSource();
    else await renderRoute(false);
  }
  else if (action === 'advance-order')
    await runAction(button, async () => {
      await api(`/api/admin/orders/${id}`, 'PATCH', {
        status: button.dataset.status,
      });
      await renderRoute(false);
      toast('Order status updated.');
    });
});
// Send recognized forms through shared validation and feedback.
document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (
    ![
      'auth-form',
      'checkout-form',
      'import-form',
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
        const fields = formObject(form);
        const registering = form.dataset.register === 'true';
        if (registering && fields.password !== fields.confirm_password) {
          throw new HttpError('Passwords do not match.');
        }
        const endpoint = registering ? '/api/auth/register' : '/api/auth/login';
        const result = await api(endpoint, 'POST', fields);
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
    await submitForm(form, () => submitCheckout(form), 'Placing your order…');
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
  else if (form.id === 'import-form')
    await submitForm(
      form,
      async () => {
        const result = await api('/api/admin/import-preview', 'POST', formObject(form));
        showImportPreview(result.product);
      },
      'Fetching product details…',
    );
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
// Start a fresh search without carrying over price, stock, or sort filters.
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
// Handle direct hash links and browser history changes.
window.addEventListener('hashchange', () => {
  if ($('#modal').open && !['success', 'recovery-code'].includes(state.modalMode)) closeModal();
  void renderRoute();
});
$('#copyright-year').textContent = new Date().getFullYear();
$('.skip-link').href = location.pathname + location.search + '#main';
// Read the current session and live catalog before the first page render.
(async () => {
  try {
    hydrateIcons();
  } catch (error) {
    $('#main').textContent = error.message + '. Reload the page to try again.';
    return;
  }
  try {
    const session = await api('/api/session');
    state.user = session.user;
    updateHeader();
    await refreshCatalogSource(false);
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

// Report loading and retry states. A failed request clears the visible catalog.
async function refreshCatalogSource(render = true) {
  const status = document.getElementById('catalog-status');
  const retry = document.getElementById('catalog-retry');
  if (retry.disabled) return;
  retry.disabled = true;
  retry.hidden = true;
  status.textContent = 'Loading groceries from DummyJSON…';
  try {
    await reloadProducts();
    status.textContent = `${state.products.length} groceries from DummyJSON.`;
  } catch (error) {
    state.catalogError = error;
    state.products = [];
    state.categories = [];
    updateHeader();
    status.textContent = error.message;
    retry.hidden = false;
  } finally {
    retry.disabled = false;
    if (render) await renderRoute(false);
  }
}
document.getElementById('catalog-retry').addEventListener('click', () => refreshCatalogSource());
