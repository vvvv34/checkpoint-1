function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('visible'), 3500);
}

function shopLink(category = '', q = '', path = '/shop') {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (q) params.set('q', q);
  return pageHref(path + (params.size ? '?' + params : ''));
}

function fillDepartments(root, selected = '', query = '', route = '/shop') {
  const counts = new Map();
  for (const product of state.products)
    counts.set(product.category, (counts.get(product.category) || 0) + 1);
  for (const link of $$('[data-department]', root)) {
    const category = link.dataset.department;
    const count = category ? counts.get(category) || 0 : state.products.length;
    link.hidden = Boolean(category && !count);
    link.href = shopLink(category, query, route);
    const badge = $('[data-count]', link);
    if (badge) badge.textContent = count;
    if (link.classList.contains('filter-category'))
      link.classList.toggle('active', selected === category);
  }
}

function updateHeader() {
  const count = cartLines().reduce((sum, line) => sum + line.quantity, 0);
  $('#cart-count').textContent = count;
  $('#cart-total').textContent = money(cartSubtotal());
  $('#cart-button').setAttribute('aria-label', `Open basket, ${count} items, ${money(cartSubtotal())}`);
  $('#account-label').textContent = state.user ? state.user.name.split(' ')[0] : 'Sign in / Register';
  $('#saved-count').textContent = state.products.filter((product) => savedProducts.includes(product.id)).length;
  fillDepartments($('#category-dropdown'));
}

let modalReturnFocus = null;
function openModal(mode, wide = false) {
  const modal = $('#modal');
  const wasOpen = modal.open;
  const changed = state.modalMode !== mode;
  if (!wasOpen) modalReturnFocus = document.activeElement;
  state.modalMode = mode;
  const title = mode === 'auth' && $('#auth-form').dataset.register === 'true' ? 'register' : mode;
  $$('[data-dialog-title]').forEach((element) => { element.hidden = element.dataset.dialogTitle !== title; });
  let current;
  for (const section of $$('[data-dialog]', modal)) {
    section.hidden = section.dataset.dialog !== mode;
    if (!section.hidden) current = section;
  }
  modal.classList.toggle('cart-dialog', wide);
  if (!wasOpen) modal.showModal();
  if (!wasOpen || changed) {
    const target = $('input:not(:disabled)', current) || $('#modal-close');
    target.focus({ preventScroll: true });
  }
}

function closeModal() {
  const modal = $('#modal');
  if (!modal.open) return;
  modal.close();
  state.modalMode = '';
  if (modalReturnFocus?.isConnected) modalReturnFocus.focus({ preventScroll: true });
}

function authDialog(register = false) {
  const form = $('#auth-form');
  if (state.modalMode !== 'auth') form.reset();
  form.dataset.register = register;
  $('.form-error', form).textContent = '';
  $$('[data-auth-signin]', form).forEach((element) => { element.hidden = register; });
  $$('[data-auth-register]', form).forEach((element) => { element.hidden = !register; });
  form.elements.name.disabled = !register;
  form.elements.name.required = register;
  const password = form.elements.password;
  password.autocomplete = register ? 'new-password' : 'current-password';
  if (register) password.minLength = 8;
  else password.removeAttribute('minlength');
  openModal('auth');
  (register ? form.elements.name : form.elements.email).focus();
}

function accountDialog() {
  if (!state.user) return authDialog();
  $('[data-account-email]').textContent = state.user.email;
  $('[data-account-name]').textContent = state.user.name.split(' ')[0];
  openModal('account');
}

function editOrderDialog(order) {
  const form = $('#edit-order-form');
  for (const field of ['name', 'phone', 'address']) form.elements[field].value = order[field];
  form.dataset.id = order.id;
  $('.form-error', form).textContent = '';
  openModal('edit-order');
}

function resetDialog(formId, mode) {
  const form = $(formId);
  form.reset();
  $('.form-error', form).textContent = '';
  openModal(mode);
}

function showRecoveryCode(code) {
  $('[data-recovery-code]').value = code;
  openModal('recovery-code');
}

async function runAction(button, fn) {
  if (button.disabled) return;
  button.disabled = true;
  try {
    await fn();
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
}

function formObject(form) {
  return Object.fromEntries(new FormData(form));
}

async function submitForm(form, fn) {
  const button = $('button[type="submit"]', form);
  if (form.closest('[hidden]') || button.disabled || !form.reportValidity()) return;
  const error = $('.form-error', form);
  error.textContent = '';
  button.disabled = true;
  form.setAttribute('aria-busy', 'true');
  try {
    await fn();
  } catch (problem) {
    let message = problem.message;
    if (form.id === 'checkout-form' && problem.status === 409) {
      captureCheckoutDraft();
      reloadProducts();
      await renderRoute(false);
      message += ' Availability has been refreshed. Review your basket and delivery window, then try again.';
    }
    if (!form.closest('[hidden]')) {
      error.textContent = message;
      error.tabIndex = -1;
      error.focus();
      error.scrollIntoView({ block: 'nearest' });
    } else toast(message);
  } finally {
    form.removeAttribute('aria-busy');
    if (form.id !== 'checkout-form' || !form.closest('[hidden]'))
      button.disabled = form.id === 'checkout-form' && !$('[data-no-slots]', form).hidden;
  }
}
