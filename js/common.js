// common.js — FreshCart
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3500);
}
function shopLink(category = '', q = '') {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (q) params.set('q', q);
  return pageHref('/shop' + (params.size ? '?' + params : ''));
}
function categoryCount(category) {
  return state.products.filter((p) => p.category === category).length;
}
function updateHeader() {
  const count = cartLines().reduce((sum, l) => sum + l.quantity, 0);
  $('#cart-count').textContent = count;
  $('#cart-total').textContent = money(cartSubtotal());
  $('#cart-button').setAttribute(
    'aria-label',
    `Open basket, ${count} items, ${money(cartSubtotal())}`,
  );
  $('#account-label').textContent = state.user
    ? state.user.name.split(' ')[0]
    : 'Sign in / Register';
  $('#admin-link').hidden = state.user?.role !== 'admin';
  if ($('#saved-count'))
    $('#saved-count').textContent = state.products.filter((p) =>
      savedProducts.includes(p.id),
    ).length;
  $('#category-dropdown').innerHTML = state.categories
    .map((c) =>
      renderHTML(`<a href="{{0}}"><span>{{1}}</span>{{2}}</a>`, shopLink(c), categoryEmoji[c], escapeHTML(c)),
    )
    .join('');
}
function breadcrumb(name) {
  return renderHTML(`<div class="breadcrumb"><a href="#/">Home</a><span>/</span><span>{{0}}</span></div>`, escapeHTML(name));
}
function emptyState(
  title,
  description,
  link = '#/shop',
  label = 'Explore groceries',
  symbol = 'bag',
) {
  return renderHTML(`<div class="empty-state"><div class="empty-icon">{{0}}</div><h2>{{1}}</h2><p>{{2}}</p>{{3}}</div>`,
    icon(symbol),
    escapeHTML(title),
    escapeHTML(description),
    link
      ? renderHTML(`<a href="{{0}}" class="primary-button">{{1}}{{2}}</a>`, link, escapeHTML(label), icon('arrow-right'))
      : '',
  );
}
let modalReturnFocus = null;
function openModal(title, html, mode = '', wide = false) {
  if (!$('#modal').open) modalReturnFocus = document.activeElement;
  state.modalMode = mode;
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = html;
  $('#modal').classList.toggle('cart-dialog', wide);
  hydrateIcons($('#modal'));
  if (!$('#modal').open) $('#modal').showModal();
}
function closeModal() {
  $('#modal').close();
  state.modalMode = '';
  if (modalReturnFocus?.isConnected)
    modalReturnFocus.focus({
      preventScroll: true,
    });
}
function authDialog(register = false) {
  const fields = renderHTML(`{{0}}<label class="form-field">Email address<input type="email" name="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"></label><label class="form-field">Password<input type="password" name="password" autocomplete="{{1}}" required {{2}} maxlength="128" placeholder="{{3}}"></label>`,
    register ? renderHTML(`<label class="form-field">Your name<input name="name" autocomplete="name" required maxlength="80" placeholder="How should we call you?"></label>`) : '',
    register ? 'new-password' : 'current-password',
    register ? 'minlength="8"' : '',
    register ? 'At least 8 characters' : 'Your password',
  );
  const confirmation = register ? '<label class="form-field">Confirm password<input type="password" name="confirm_password" autocomplete="new-password" required minlength="8" maxlength="128"></label>' : '';
  openModal(
    register ? 'Create your account' : 'Welcome back. ',
    renderHTML(`<form id="auth-form" class="form-stack" data-register="{{0}}"><p class="form-help">{{1}}</p>{{2}}<p class="form-error" role="alert"></p><button class="primary-button" type="submit">{{3}} {{4}}</button><p class="form-switch">{{5}} <button type="button" data-action="auth-switch" data-register="{{6}}">{{7}}</button></p></form>{{8}}`,
      register,
      register
        ? 'Local demo account. Use a practice password, not a real password.'
        : 'Sign in to checkout and keep track of your groceries.',
      fields + confirmation,
      register ? 'Create account' : 'Sign in',
      icon('arrow-right'),
      register ? 'Already have an account?' : 'New around here?',
      !register,
      register ? 'Sign in' : 'Create an account',
      !register ? renderHTML(`<button class="text-link" data-action="recover">Forgot password?</button>`) : '',
    ),
    'auth',
  );
}
function accountDialog() {
  if (!state.user) return authDialog();
  openModal(
    `Hello, ${state.user.name.split(' ')[0]}.`,
    renderHTML(`<div class="account-menu"><p>{{0}}<br>{{1}}</p><a class="secondary-button" href="#/orders" data-action="close-modal">{{2}} My orders</a>{{3}}<button class="secondary-button" data-action="setup-recovery">Set up account recovery</button><button class="primary-button" data-action="logout">{{4}} Sign out</button></div>`,
      escapeHTML(state.user.email),
      state.user.role === 'admin' ? 'Store administrator' : 'Customer account',
      icon('box'),
      state.user.role === 'admin' ? renderHTML(`<a class="secondary-button" href="#/admin" data-action="close-modal">{{0}}Store dashboard</a>`, icon('chart')) : '',
      icon('logout'),
    ),
    'account',
  );
}
async function runAction(button, fn) {
  if (button.disabled) return;
  button.disabled = true;
  try {
    await fn();
  } catch (error) {
    toast(error.message);
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}
function formObject(form) {
  return Object.fromEntries(new FormData(form));
}
function formProduct(form, preserve = {}) {
  const data = formObject(form);
  return {
    ...data,
    price: data.price,
    old_price: data.old_price || 0,
    stock: Number(data.stock),
    source_id: preserve.source_id || '',
    source_price:
      preserve.source_price ??
      (preserve.source_price_cents != null ? (preserve.source_price_cents / 100).toFixed(2) : null),
    source_currency: preserve.source_currency || '',
  };
}
async function submitForm(form, fn, label = 'Saving…') {
  const button = $('button[type=submit]', form);
  if (button.disabled || !form.reportValidity()) return;
  const original = button.innerHTML;
  const error = $('.form-error', form);
  if (error) error.textContent = '';
  button.disabled = true;
  button.textContent = label;
  try {
    await fn();
  } catch (err) {
    if (form.id === 'checkout-form' && err.status === 409) {
      captureCheckoutDraft();
      try {
        await reloadProducts();
        await renderRoute(false);
        const target = $('#checkout-form .form-error');
        if (target) {
          target.textContent =
            err.message +
            ' Availability has been refreshed. Review your basket and delivery window, then try again.';
          target.tabIndex = -1;
          target.focus();
        }
        return;
      } catch {}
    }
    if (error) {
      error.textContent = err.message;
      error.setAttribute('tabindex', '-1');
      error.setAttribute('role', 'alert');
      error.focus();
      error.scrollIntoView({
        block: 'nearest',
      });
    } else toast(err.message);
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.innerHTML = original;
    }
  }
}
function recoveryDialog() {
  openModal('Reset your password', renderHTML(`<form id="recover-form" class="form-stack"><p>Use the recovery code you saved when creating your account or setting up recovery. This local demo does not send recovery emails.</p><label class="form-field">Email address<input type="email" name="email" autocomplete="email" required maxlength="254"></label><label class="form-field">Recovery code<input name="code" required maxlength="128" autocomplete="off" spellcheck="false"></label><label class="form-field">New password<input type="password" name="password" required minlength="8" maxlength="128" autocomplete="new-password"></label><p class="form-error" role="alert"></p><button type="submit" class="primary-button">Reset password</button><button type="button" class="secondary-button" data-action="signin">Back to sign in</button></form>`), 'recovery');
}
function recoverySetupDialog() {
  openModal('Set up account recovery', renderHTML(`<form id="recovery-setup-form" class="form-stack"><p>Create a new recovery code. This replaces any previous code.</p><label class="form-field">Current password<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label><p class="form-error" role="alert"></p><button type="submit" class="primary-button">Create recovery code</button></form>`), 'recovery');
}
function showRecoveryCode(code) {
  openModal(
    'Save your recovery code',
    renderHTML(`<div class="form-stack"><p>Keep this code somewhere private. You will need it to reset a forgotten password. Each code can be used once; resetting your password gives you a new code.</p><label class="form-field">Your recovery code<input readonly value="{{0}}" autocomplete="off" spellcheck="false" onclick="this.select()"></label><button class="primary-button" data-action="close-modal">I have saved my code</button></div>`, escapeHTML(code)),
    'recovery-code',
  );
}
