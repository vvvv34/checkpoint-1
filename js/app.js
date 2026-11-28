// Route and events for the sections declared in index.html.
async function renderRoute(scroll = true) {
  captureCheckoutDraft();
  const version = ++routeVersion;
  const { path, params } = currentRoute();
  const main = $('#main');
  const loading = $('.initial-loading', main);
  const views = $$('[data-view]', main);
  const isProduct = /^\/product\/\d+$/.test(path);
  const view = isProduct ? '/product' : path === '/offers' ? '/shop' : path === '/product' ? '/not-found' : path;
  const current = views.find((section) => section.dataset.view === view) || $('[data-view="/not-found"]');
  const usesCatalog = !['/orders', '/not-found'].includes(current.dataset.view);
  main.setAttribute('aria-busy', 'true');
  $('#page-error').hidden = true;
  if (scroll) {
    views.forEach((section) => { section.hidden = true; });
    loading.hidden = false;
    $('.nav-row').classList.remove('menu-expanded');
    $('#menu-button').setAttribute('aria-expanded', 'false');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  $('#category-dropdown').hidden = true;
  $('#categories-button').setAttribute('aria-expanded', 'false');
  $('#search-input').value = params.get('q') || '';
  for (const link of $$('[data-nav]')) {
    const active = path === (link.dataset.nav === 'home' ? '/' : '/' + link.dataset.nav);
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const titles = { '/': 'Grocery catalog', '/shop': 'Shop groceries', '/offers': 'Price reductions',
    '/saved': 'Saved products', '/cart': 'Your basket', '/checkout': 'Checkout', '/orders': 'My orders' };
  document.title = `${titles[path] || 'Fresh groceries'} | FreshCart`;
  try {
    if (path === '/orders') {
      const orders = state.user ? (await api('/api/orders')).orders : [];
      if (version !== routeVersion) return;
      fillOrdersPage(orders, scroll);
    } else if (state.catalog) {
      if (path === '/') fillHomePage();
      else if (view === '/shop') fillShopPage(params, path === '/offers', scroll);
      else if (path === '/saved') fillSavedPage(scroll);
      else if (path === '/cart') fillCartArea($('[data-cart-area="page"]'), scroll);
      else if (path === '/checkout') {
        const slots = state.user && cartLines().length ? (await api('/api/delivery-slots')).slots : [];
        if (version !== routeVersion) return;
        fillCheckoutPage(slots, scroll);
      } else if (isProduct) {
        const id = Number(path.split('/')[2]);
        let product = state.products.find((item) => item.id === id);
        let sourceError = '';
        if (product) {
          try {
            const fresh = await fetchProduct(product.sourceId);
            if (version !== routeVersion) return;
            state.catalog = state.catalog.map((item) => item.sourceId === fresh.sourceId ? fresh : item);
            reloadProducts();
            product = state.products.find((item) => item.id === id);
          } catch (error) {
            if (version !== routeVersion) return;
            if (error.status === 404) {
              state.catalog = state.catalog.filter((item) => item.sourceId !== product.sourceId);
              reloadProducts();
              product = null;
            } else {
              sourceError = 'Could not refresh this product. Showing details from the last catalog.';
            }
          }
        }
        fillProductPage(product, sourceError);
      }
    }
    for (const section of views)
      section.hidden = section !== current || (usesCatalog && !state.catalog);
    const catalogNotice = $('#catalog-notice');
    catalogNotice.hidden = !usesCatalog || !state.catalogError;
    setText(catalogNotice, '[data-message]', state.catalogError);
    const basketNotice = $('#basket-notice');
    basketNotice.hidden = !state.basketChanges?.length;
    setText(basketNotice, '[data-message]', (state.basketChanges || []).join(' '));
    if (scroll) main.focus({ preventScroll: true });
  } catch (error) {
    if (version === routeVersion) showStoreError(error);
  } finally {
    if (version === routeVersion) {
      loading.hidden = true;
      main.removeAttribute('aria-busy');
    }
  }
}

function showStoreError(error) {
  $$('[data-view], #catalog-notice, #basket-notice, .initial-loading').forEach((section) => { section.hidden = true; });
  const panel = $('#page-error');
  setText(panel, '[data-message]', error.message);
  panel.hidden = false;
  $('#main').removeAttribute('aria-busy');
}
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const id = Number(button.dataset.id);
  if (action === 'previous-page' || action === 'next-page')
    moveListPage(button, action === 'previous-page' ? -1 : 1);
  else if (action === 'reload-page') location.reload();
  else if (action === 'save-product') toggleSaved(id);
  else if (action === 'add' || action === 'increment') {
    changeQuantity(id, 1);
    if (action === 'add') toast('A fresh pick added to your basket.');
  } else if (action === 'decrement') changeQuantity(id, -1);
  else if (action === 'remove') changeQuantity(id, -(state.cart[id] || 0));
  else if (action === 'home-category') {
    state.homeCategory = button.dataset.category;
    fillHomePage();
  } else if (action === 'reset-filters') {
    state.maxPrice = null;
    state.inStock = false;
    state.sort = 'featured';
    navigate(currentRoute().path === '/offers' ? '#/offers' : '#/shop');
  } else if (action === 'dismiss-basket-notice') {
    state.basketChanges = [];
    $('#basket-notice').hidden = true;
  } else if (action === 'recover') resetDialog('#recover-form', 'recovery');
  else if (action === 'setup-recovery') resetDialog('#recovery-setup-form', 'recovery-setup');
  else if (action === 'edit-order')
    await runAction(button, async () => {
      const orders = (await api('/api/orders')).orders;
      const order = orders.find((o) => o.id === id);
      if (order) editOrderDialog(order);
    });
  else if (action === 'cancel-order') {
    $('[data-action="confirm-cancel-order"]').dataset.id = id;
    openModal('cancel-order');
  } else if (action === 'confirm-cancel-order')
    await runAction(button, async () => {
      await api(`/api/orders/${id}`, 'PATCH', {
        action: 'cancel',
      });
      closeModal();
      reloadProducts();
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
    await runAction(button, async () => {
      await refreshCatalog();
      if (state.modalMode === 'cart') renderCart();
      await renderRoute(false);
    });
  else if (action === 'refresh')
    await runAction(button, async () => {
      reloadProducts();
      await renderRoute(false);
    });
});
document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!['auth-form', 'checkout-form', 'recover-form', 'recovery-setup-form', 'edit-order-form'].includes(form.id))
    return;
  event.preventDefault();
  if (form.id === 'auth-form')
    await submitForm(
      form,
      async () => {
        const result = await api(
          form.dataset.register === 'true' ? '/api/auth/register' : '/api/auth/login',
          'POST',
          formObject(form),
        );
        state.user = result.user;
        updateHeader();
        closeModal();
        const destination = state.authReturn || location.href;
        state.authReturn = null;
        navigate(destination, {
          recoveryCode: result.recovery_code,
          message: `Welcome, ${state.user.name.split(' ')[0]}!`,
        });
      },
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
          reloadProducts();
        } catch {}
        navigate('#/orders', { orderId: result.id });
      },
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
});
document.addEventListener('input', (event) => {
  if (event.target.closest('#checkout-form')) captureCheckoutDraft();
  if (event.target.id === 'price-filter') {
    const price = Number(event.target.value);
    state.maxPrice = price === Number(event.target.max) ? null : price;
    $('#price-limit').textContent = money(price);
    event.target.setAttribute('aria-valuetext', money(price));
    updateShopGrid();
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
  state.maxPrice = null;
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
    $('#category-dropdown a:not([hidden])')?.focus();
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
  openModal('contact');
}
$('#contact-button').addEventListener('click', showStoreInformation);
$('#footer-about').addEventListener('click', showStoreInformation);
$('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  $('#main').focus();
});
$('[data-recovery-code]').addEventListener('click', (event) => event.target.select());
window.addEventListener('hashchange', () => {
  if ($('#modal').open) closeModal();
  void renderRoute();
});
$('#copyright-year').textContent = new Date().getFullYear();

(async () => {
  try {
    state.user = (await api('/api/session')).user;
    updateHeader();
    await refreshCatalog();
    await renderRoute();
  } catch (error) {
    showStoreError(error);
  }
})();

function showPageNotice(notice) {
  if (!notice) return;
  if (notice.recoveryCode) showRecoveryCode(notice.recoveryCode);
  else if (notice.orderId) {
    $('[data-confirmation-id]').textContent = String(notice.orderId).padStart(4, '0');
    openModal('success');
  } else if (notice.message) toast(notice.message);
}
