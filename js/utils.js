// Provides reusable icons, HTML escaping, product images, and display formatting.
'use strict';

// Keep SVG paths together so buttons and navigation can share the same icon names.
const loadIconPaths = () => ({
  search: renderHTML(`<circle cx="10.8" cy="10.8" r="7.3"/><path d="m16.3 16.3 4.2 4.2"/>`),
  user: renderHTML(`<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>`),
  bag: renderHTML(`<path d="M5 7h14l1 14H4z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>`),
  grid: renderHTML(`<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>`),
  'chevron-down': renderHTML(`<path d="m6 9 6 6 6-6"/>`),
  'arrow-right': renderHTML(`<path d="M4 12h16m-6-6 6 6-6 6"/>`),
  'arrow-left': renderHTML(`<path d="M20 12H4m6-6-6 6 6 6"/>`),
  plus: renderHTML(`<path d="M12 5v14M5 12h14"/>`),
  minus: renderHTML(`<path d="M5 12h14"/>`),
  x: renderHTML(`<path d="m6 6 12 12M6 18 18 6"/>`),
  truck: renderHTML(`<path d="M1 4h13v12H1zM14 8h4l4 4v4h-8"/><circle cx="5.5" cy="18" r="2.5"/><circle cx="18.5" cy="18" r="2.5"/>`),
  shield: renderHTML(`<path d="m12 2 8 3v6c0 5-8 11-8 11S4 16 4 11V5z"/><path d="m8 11 3 3 5-5"/>`),
  leaf: renderHTML(`<path d="M20 3C7 2 2 9 5 16s16 7 15-13Z"/><path d="M3 22 15 10"/>`),
  headphones: renderHTML(`<path d="M3 13v-1a9 9 0 0 1 18 0v1M3 12h4v8H3zM17 12h4v8h-4zM17 21c0 2-5 1-5 1"/>`),
  check: renderHTML(`<path d="m5 12 4 4L20 5"/>`),
  clock: renderHTML(`<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>`),
  box: renderHTML(`<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7 4l9 5"/>`),
  chart: renderHTML(`<path d="M3 3v18h19M7 16v-4m5 4V7m5 9v-7"/>`),
  import: renderHTML(`<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>`),
  calendar: renderHTML(`<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 11h18m-12 4h1m4 0h1"/>`),
  heart: renderHTML(`<path d="M20.5 4.5a5.2 5.2 0 0 0-8.5 1 5.2 5.2 0 0 0-8.5-1c-6 6 8.5 16 8.5 16s14.5-10 8.5-16Z"/>`),
  tag: renderHTML(`<path d="M3 3h9l9 9-9 9-9-9z"/><circle cx="8" cy="8" r="1"/>`),
  mail: renderHTML(`<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>`),
  logout: renderHTML(`<path d="M9 3H4v18h5m-1-9h13m-5-5 5 5-5 5"/>`),
});
let paths;
const icon = (name) =>
  renderHTML(`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">{{0}}</svg>`, (paths ??= loadIconPaths())[name] || paths.bag);
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
// Encode special characters before placing text from the API or a form into HTML.
const escapeHTML = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
const money = (cents) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(
    (Number(cents) || 0) / 100,
  );
function hydrateIcons(root = document) {
  $$('[data-icon]', root).forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
  });
}
// Use the requested image and switch to the branded placeholder if it fails to load.
function imageTag(src, alt, attributes = '') {
  return renderHTML(`<img src="{{0}}" alt="{{1}}" loading="lazy" {{2}} {{3}}>`,
    escapeHTML(src),
    escapeHTML(alt),
    String(src).includes('/pack-') ? 'data-packshot="true"' : '',
    attributes,
  );
}
document.addEventListener(
  'error',
  (event) => {
    if (event.target instanceof HTMLImageElement && !event.target.src.endsWith('placeholder.svg'))
      event.target.src = './assets/images/placeholder.svg';
  },
  true,
);
// Format a date-only delivery value without shifting the calendar day.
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
