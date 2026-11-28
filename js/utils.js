// Browser helpers used by the static storefront.
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
function setText(root, selector, value) {
  const element = $(selector, root);
  element.textContent = value ?? '';
  return element;
}
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = (cents) => currency.format((Number(cents) || 0) / 100);
document.addEventListener(
  'error',
  (event) => {
    if (event.target instanceof HTMLImageElement && !event.target.src.endsWith('placeholder.svg'))
      event.target.src = './assets/images/placeholder.svg';
  },
  true,
);
function formatDelivery(date) {
  return new Date(`${date}T12:00:00+07:00`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}
function formatDate(date) {
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}
