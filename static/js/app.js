'use strict';
const paths = {
  search:'<circle cx="10.8" cy="10.8" r="7.3"/><path d="m16.3 16.3 4.2 4.2"/>',
  user:'<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  bag:'<path d="M5 7h14l1 14H4z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  'chevron-down':'<path d="m6 9 6 6 6-6"/>',
  'arrow-right':'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  'arrow-left':'<path d="M20 12H4m6-6-6 6 6 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>',
  x:'<path d="m6 6 12 12M6 18 18 6"/>',
  truck:'<path d="M1 4h13v12H1zM14 8h4l4 4v4h-8"/><circle cx="5.5" cy="18" r="2.5"/><circle cx="18.5" cy="18" r="2.5"/>',
  shield:'<path d="m12 2 8 3v6c0 5-8 11-8 11S4 16 4 11V5z"/><path d="m8 11 3 3 5-5"/>',
  leaf:'<path d="M20 3C7 2 2 9 5 16s16 7 15-13Z"/><path d="M3 22 15 10"/>',
  headphones:'<path d="M3 13v-1a9 9 0 0 1 18 0v1M3 12h4v8H3zM17 12h4v8h-4zM17 21c0 2-5 1-5 1"/>',
  check:'<path d="m5 12 4 4L20 5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  box:'<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7 4l9 5"/>',
  chart:'<path d="M3 3v18h19M7 16v-4m5 4V7m5 9v-7"/>',
  import:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 11h18m-12 4h1m4 0h1"/>',
  heart:'<path d="M20.5 4.5a5.2 5.2 0 0 0-8.5 1 5.2 5.2 0 0 0-8.5-1c-6 6 8.5 16 8.5 16s14.5-10 8.5-16Z"/>',
  tag:'<path d="M3 3h9l9 9-9 9-9-9z"/><circle cx="8" cy="8" r="1"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
  logout:'<path d="M9 3H4v18h5m-1-9h13m-5-5 5 5-5 5"/>'
};
const icon = (name) => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">${paths[name] || paths.bag}</svg>`;
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const money = cents => new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'}).format((Number(cents) || 0) / 100);
const categoryEmoji = {'Vegetables':'🥦','Fresh fruits':'🍓','Dairy & eggs':'🥛','Meat & seafood':'🐟','Bakery':'🥐','Pantry':'🌾','Drinks':'🍊','Snacks':'🥜'};
const orderStatuses = ['Placed','Preparing','Out for delivery','Delivered'];
let storedCart = {};
try { storedCart = JSON.parse(localStorage.getItem('freshcart-cart') || '{}'); } catch {}
const state = {products:[],categories:[],user:null,csrf:'',importEnabled:false,cart:{},homeCategory:'All',maxPrice:10000,inStock:false,sort:'featured',modalMode:'',authReturn:null,importDraft:null,chart:null};
if (storedCart && typeof storedCart === 'object' && !Array.isArray(storedCart)) {
  for (const [id, qty] of Object.entries(storedCart)) if (/^\d+$/.test(id) && Number.isInteger(qty) && qty > 0 && qty <= 99) state.cart[id] = qty;
}
let savedProducts = [];
try {const stored = JSON.parse(localStorage.getItem('freshcart-saved') || '[]');if(Array.isArray(stored))savedProducts=stored.filter(Number.isInteger);} catch {}
let routeVersion = 0;
let toastTimer;
function hydrateIcons(root=document) { $$('[data-icon]', root).forEach(el => { el.innerHTML = icon(el.dataset.icon); }); }
function imageTag(src, alt, attributes='') {
  return `<img src="${escapeHTML(src)}" alt="${escapeHTML(alt)}" loading="lazy" ${String(src).includes('/pack-')?'data-packshot="true"':''} ${attributes}>`;
}
document.addEventListener('error', event => { if (event.target instanceof HTMLImageElement && !event.target.src.endsWith('placeholder.svg')) event.target.src = '/static/images/placeholder.svg'; }, true);
function toast(message) { $('#toast').textContent=message; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3500); }
async function api(path, method='GET', data) {
  const response = await fetch(path, {method, credentials:'same-origin', headers:{'Content-Type':'application/json', ...(method !== 'GET' ? {'X-CSRF-Token':state.csrf} : {})}, ...(data !== undefined ? {body:JSON.stringify(data)} : {})});
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('The Python backend is not serving this page. Open FreshCart at http://127.0.0.1:5050 and run python app.py if needed.');
  }
  let result;
  try { result = await response.json(); }
  catch { throw new Error('The server returned an invalid response. Refresh the Flask app and try again.'); }
  if (!response.ok) throw new Error(result.error || `The server could not complete the request (${response.status}). Please try again.`);
  if (result.csrf) state.csrf=result.csrf;
  return result;
}
function currentRoute() { const [path, query=''] = (location.hash.slice(1) || '/').split('?'); return {path,params:new URLSearchParams(query)}; }
function shopLink(category='', q='') { const params=new URLSearchParams(); if(category)params.set('category',category);if(q)params.set('q',q);return '#/shop'+(params.size?'?'+params:''); }
function navigate(hash) { if(location.hash===hash) renderRoute();else location.hash=hash; }
function categoryCount(category) { return state.products.filter(p=>p.category===category).length; }
function cartLines() { return Object.entries(state.cart).map(([id,quantity])=>({product:state.products.find(p=>p.id===Number(id)),quantity})).filter(l=>l.product); }
function cartSubtotal() { return cartLines().reduce((sum,l)=>sum+l.product.price_cents*l.quantity,0); }
function deliveryFee() { return cartSubtotal()>=3500?0:399; }
function updateHeader() {
  const count = cartLines().reduce((sum,l)=>sum+l.quantity,0);
  $('#cart-count').textContent=count;
  $('#cart-total').textContent=money(cartSubtotal());
  $('#cart-button').setAttribute('aria-label',`Open basket, ${count} items, ${money(cartSubtotal())}`);
  $('#account-label').textContent=state.user?state.user.name.split(' ')[0]:'Sign in / Register';
  $('#admin-link').hidden=state.user?.role!=='admin';
  if ($('#saved-count')) $('#saved-count').textContent=state.products.filter(p=>savedProducts.includes(p.id)).length;
  $('#category-dropdown').innerHTML=state.categories.map(c=>`<a href="${shopLink(c)}"><span>${categoryEmoji[c]}</span>${escapeHTML(c)}</a>`).join('');
}
function saveCart() { try { localStorage.setItem('freshcart-cart',JSON.stringify(state.cart)); } catch {} updateHeader(); }
function addControl(p) {
  const qty=state.cart[p.id]||0;
  if(qty) return `<div class="qty-control"><button data-action="decrement" data-id="${p.id}" aria-label="Remove one ${escapeHTML(p.name)}">${icon('minus')}</button><strong aria-live="polite">${qty}</strong><button data-action="increment" data-id="${p.id}" aria-label="Add one ${escapeHTML(p.name)}" ${qty>=p.stock||qty>=99?'disabled':''}>${icon('plus')}</button></div>`;
  return `<button class="add-button" data-action="add" data-id="${p.id}" ${p.stock===0?'disabled':''}><span>${p.stock===0?'Out of stock':'Add to basket'}</span>${icon('plus')}</button>`;
}
function refreshAddControls() { $$('[data-add]').forEach(el=>{const p=state.products.find(p=>p.id===Number(el.dataset.add));if(p)el.innerHTML=addControl(p);}); }
function changeQuantity(id,delta) {
  const p=state.products.find(p=>p.id===Number(id));if(!p)return;
  const next=(state.cart[id]||0)+delta;
  if(next>Math.min(p.stock,99))return toast('That’s all the available stock for this product.');
  if(next<=0)delete state.cart[id];else state.cart[id]=next;
  saveCart();refreshAddControls();
  if(state.modalMode==='cart')renderCart();
  if(currentRoute().path==='/checkout')renderRoute(false);
}
function savedButton(p) {
  const saved=savedProducts.includes(p.id);
  return `<button class="save-product ${saved?'is-saved':''}" data-action="save-product" data-id="${p.id}" aria-label="${saved?'Unsave':'Save'} ${escapeHTML(p.name)}" aria-pressed="${saved}">${icon('heart')}</button>`;
}
function card(p) {
  const discount=p.old_price_cents>p.price_cents?Math.round((1-p.price_cents/p.old_price_cents)*100):0;
  return `<article class="product-card"><div class="product-topline"><small>${escapeHTML(p.category)}</small>${savedButton(p)}</div><a class="product-image-button" href="#/product/${p.id}">${imageTag(p.image,p.name)}</a><p class="product-unit"><span>${escapeHTML(p.unit)}</span></p><div class="price-row"><span class="price">${money(p.price_cents)}</span>${discount?`<span class="old-price">${money(p.old_price_cents)}</span><span class="discount-badge">−${discount}%</span>`:''}</div><h3><a class="product-title" href="#/product/${p.id}">${escapeHTML(p.name)}</a></h3><div class="availability ${p.stock?'':'out'}">${p.stock?`${icon('check')} Fresh & in stock`:'Currently unavailable'}</div><div data-add="${p.id}">${addControl(p)}</div></article>`;
}
function toggleSaved(id) {
  const saved=savedProducts.includes(id);
  savedProducts=saved?savedProducts.filter(p=>p!==id):[...savedProducts,id];
  try {localStorage.setItem('freshcart-saved',JSON.stringify(savedProducts));} catch {}
  $$(`[data-action="save-product"][data-id="${id}"]`).forEach(button=>{
    const p=state.products.find(p=>p.id===id);
    button.outerHTML=savedButton(p);
  });
  updateHeader();
  if(currentRoute().path==='/saved')renderRoute(false);
  toast(saved?'Product removed from your saved list.':'Saved for your next grocery run.');
}
function savedPage() {
  const products=state.products.filter(p=>savedProducts.includes(p.id));
  return `<div class="shell">${breadcrumb('Saved products')}<div class="page-heading"><div><h1>Your little list of favorites.</h1><p>Saved in this browser, ready for your next grocery run.</p></div></div><div class="product-grid">${products.length?products.map(card).join(''):emptyState('Save a little goodness.','Tap the heart on a product to keep it here for later.','#/shop','Explore groceries','heart')}</div></div>`;
}
function breadcrumb(name) {return `<div class="breadcrumb"><a href="#/">Home</a><span>/</span><span>${escapeHTML(name)}</span></div>`;}
function emptyState(title,description,link='#/shop',label='Explore groceries',symbol='bag') {return `<div class="empty-state"><div class="empty-icon">${icon(symbol)}</div><h2>${escapeHTML(title)}</h2><p>${escapeHTML(description)}</p>${link?`<a href="${link}" class="primary-button">${escapeHTML(label)} ${icon('arrow-right')}</a>`:''}</div>`;}
function promotionTile({color,title,product,category}) {
  return `<article class="offer-tile ${color}"><div class="offer-copy"><h2>${title}</h2>${product?`<p class="offer-price"><small>From</small><strong>${money(product.price_cents)}</strong></p>`:''}<a class="light-button" href="${shopLink(category)}">Shop now</a></div>${product?imageTag(product.image,product.name,'class="offer-packshot"'):''}</article>`;
}
function spotlightItem(p) {
  const discount=p.old_price_cents>p.price_cents?Math.round((1-p.price_cents/p.old_price_cents)*100):0;
  return `<article class="spotlight-item"><a class="spotlight-image" href="#/product/${p.id}">${imageTag(p.image,p.name)}</a><div class="spotlight-info">${discount?`<span class="discount-badge">−${discount}%</span>`:''}<h3><a href="#/product/${p.id}">${escapeHTML(p.name)}</a></h3><p class="product-unit">${escapeHTML(p.unit)}</p><div class="price-row"><strong class="price">${money(p.price_cents)}</strong>${discount?`<span class="old-price">${money(p.old_price_cents)}</span>`:''}</div><div data-add="${p.id}">${addControl(p)}</div></div><p class="spotlight-delivery">${icon('truck')} Ready for your next grocery delivery</p></article>`;
}
function homePage() {
  const categories=`<div class="category-strip">${state.categories.map(c=>`<a class="category-chip" href="${shopLink(c)}"><span class="category-emoji">${categoryEmoji[c]}</span><span><strong>${escapeHTML(c)}</strong><small>${categoryCount(c)} Products</small></span></a>`).join('')}</div>`;
  if(!state.products.length) return `<div class="shell home-storefront">${categories}<section class="empty-catalog"><span class="eyebrow">WELCOME TO FRESHCART</span><h1>Fresh groceries.<br>One import away.</h1><p>Your shop is ready. The catalog will appear here once groceries are loaded from DummyJSON.</p><div class="empty-catalog-actions">${state.user?.role==='admin'?'<a class="primary-button" href="#/admin/import">Import your first product</a>':'<button class="primary-button" data-action="signin">Store owner sign in</button>'}</div><p class="catalog-note">Load the grocery catalog from the admin dashboard. No API key is needed.</p></section></div>`;
  const selected=state.homeCategory==='All'?state.products:state.products.filter(p=>p.category===state.homeCategory);
  const hero=state.products.find(p=>p.category==='Drinks')||state.products[0];
  const choose=c=>state.products.find(p=>p.category===c);
  const dairy=choose('Dairy & eggs')||state.products[1]||hero;
  const fruit=choose('Fresh fruits')||state.products[2]||hero;
  const pantry=choose('Pantry')||state.products[3]||hero;
  const milkTile={color:'offer-blue',title:'Everyday<br>essentials.',product:dairy,category:dairy.category};
  const fruitTile={color:'offer-lime',title:'A little<br>freshness.',product:fruit,category:fruit.category};
  const pantryTile={color:'offer-pink',title:'Stock up on<br>favorites.',product:pantry,category:pantry.category};
  const highlights=state.products.filter(p=>p.id!==dairy.id).slice(0,6);
  const trending=state.products.slice(0,10);
  return `<div class="shell home-storefront">${categories}
    <section class="reference-hero" aria-label="Fresh grocery offers"><article class="organic-hero hero-main"><div class="organic-copy"><span class="ribbon-label">Your everyday grocery store</span><h1>Fresh favorites</h1><p class="organic-subtitle">Good food for all.</p><strong class="organic-price">${money(hero.price_cents)}</strong><a href="#/product/${hero.id}" class="primary-button">Shop now</a></div><div class="hero-product-art">${imageTag(hero.image,hero.name,'class="hero-api-product"')}</div></article><div class="reference-hero-side">${promotionTile(milkTile)}<div class="hero-small-offers">${promotionTile(fruitTile)}${promotionTile(pantryTile)}</div></div></section>
    <section class="reference-section featured-section" aria-labelledby="featured-title"><div class="section-heading"><h2 id="featured-title">Featured Products</h2><div class="product-tabs" aria-label="Featured product categories">${['All','Fresh fruits','Vegetables','Dairy & eggs'].map(c=>`<button data-action="home-category" data-category="${escapeHTML(c)}" class="${state.homeCategory===c?'active':''}" aria-pressed="${state.homeCategory===c}">${escapeHTML(c)}</button>`).join('')}</div></div><div class="product-grid" id="featured-grid">${selected.length?selected.slice(0,5).map(card).join(''):emptyState('This aisle is being stocked','Try another category while new groceries are added.')}</div></section>
    <section class="promo-trio" aria-label="Grocery departments">${promotionTile(milkTile)}${promotionTile(fruitTile)}${promotionTile(pantryTile)}</section>
    <a class="freshness-banner" href="#/shop"><div><h2>Good food. A little less on your to-do list.</h2><p>Your neighborhood grocery store, delivered to your doorstep.</p></div><strong>$35<small>for free delivery</small></strong>${imageTag(dairy.image,dairy.name)}</a>
    <section class="reference-section highlights-section" aria-labelledby="highlights-title"><div class="section-heading"><h2 id="highlights-title">Basket Favorites</h2><p>A few everyday essentials worth making room for.</p><a href="#/shop" class="text-link">Explore groceries ${icon('arrow-right')}</a></div><div class="highlight-layout"><div class="spotlight-list">${highlights.slice(0,3).map(spotlightItem).join('')}</div><article class="center-spotlight"><div class="center-image"><a href="#/product/${dairy.id}">${imageTag(dairy.image,dairy.name)}</a></div><span class="center-kicker">THE EVERYDAY ESSENTIAL</span><h3><a href="#/product/${dairy.id}">${escapeHTML(dairy.name)}</a></h3><p class="product-unit">${escapeHTML(dairy.unit)}</p><strong class="price">${money(dairy.price_cents)}</strong><p class="center-description">${escapeHTML(dairy.description)}</p><div class="center-stock"><span>${dairy.stock>0?'Fresh and ready for your basket':'Restocking this favorite'}</span><div class="stock-track"><span></span></div><p>Available: <strong>${dairy.stock}</strong></p></div><div data-add="${dairy.id}">${addControl(dairy)}</div></article><div class="spotlight-list">${highlights.slice(3,6).map(spotlightItem).join('')}</div></div></section>
    <section class="reference-section trending-section" aria-labelledby="trending-title"><div class="section-heading"><h2 id="trending-title">More to Explore</h2><a href="#/shop" class="text-link">Shop all products ${icon('arrow-right')}</a></div><div class="product-grid">${trending.map(card).join('')}</div></section>
    <section class="quality-banner"><div><span class="quality-tag">YOUR EVERYDAY FAVORITES</span><h2>The little things<br>that make life fresher.</h2><p>A different kind of grocery run.</p><a class="light-button" href="#/shop">Shop now ${icon('arrow-right')}</a></div><div class="quality-products">${[pantry,hero,fruit].map(p=>imageTag(p.image,p.name)).join('')}</div></section></div>`;
}
function shopPage(params,offers=false) {
  const category=params.get('category')||'';
  const query=params.get('q')||'';
  return `<div class="shell">${breadcrumb(offers?'Weekly offers':'Shop groceries')}<div class="page-heading"><div><h1>${offers?'A little more for less.':'Good things in every aisle.'}</h1><p>${query?`Results for “${escapeHTML(query)}”`:'Your everyday essentials, all in one happy place.'}</p></div></div><div class="shop-layout"><aside class="filters" aria-label="Product filters"><div><h2>Shop by category</h2><div class="filter-categories">${['',...state.categories].map(c=>`<a class="filter-category ${category===c?'active':''}" href="${offers?'#/offers':shopLink(c,query)}${offers&&c?'?category='+encodeURIComponent(c):''}">${escapeHTML(c||'All groceries')}<span>${c?categoryCount(c):state.products.length}</span></a>`).join('')}</div></div><div class="filter-block"><h2>Price range</h2><label class="price-limit" for="price-filter">Up to <strong id="price-limit">${money(state.maxPrice)}</strong></label><input type="range" id="price-filter" min="100" max="10000" step="100" value="${state.maxPrice}"></div><div class="filter-block"><label><input type="checkbox" id="stock-filter" ${state.inStock?'checked':''}> In stock only</label></div></aside><section class="shop-products" aria-label="Grocery products"><div class="shop-toolbar"><span id="result-count"></span><label>Sort by <select class="sort-select" id="sort-select"><option value="featured">Featured</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="name">Name: A–Z</option></select></label></div><div class="product-grid" id="shop-grid"></div></section></div></div>`;
}
function updateShopGrid() {
  const {path,params}=currentRoute();if(!['/shop','/offers'].includes(path))return;
  const query=(params.get('q')||'').toLowerCase();const category=params.get('category');
  let products=state.products.filter(p=>(!category||p.category===category)&&(!query||`${p.name} ${p.category} ${p.description}`.toLowerCase().includes(query))&&p.price_cents<=state.maxPrice&&(!state.inStock||p.stock>0)&&(path!=='/offers'||p.old_price_cents>p.price_cents));
  if(state.sort==='price-low')products.sort((a,b)=>a.price_cents-b.price_cents);
  if(state.sort==='price-high')products.sort((a,b)=>b.price_cents-a.price_cents);
  if(state.sort==='name')products.sort((a,b)=>a.name.localeCompare(b.name));
  $('#result-count').textContent=`${products.length} fresh ${products.length===1?'find':'finds'}`;
  $('#shop-grid').innerHTML=products.length?products.map(card).join(''):emptyState('No groceries found','Try a different search or clear your filters.','','','search')+`<button class="secondary-button" data-action="reset-filters">Clear filters</button>`;
  $('#sort-select').value=state.sort;
}
function productPage(id) {
  const p=state.products.find(p=>p.id===id);if(!p)return `<div class="shell">${breadcrumb('Product')}${emptyState('This shelf is empty','This product may have been removed. Browse our other fresh finds.','','','box')}<a href="#/shop" class="primary-button">Back to groceries</a></div>`;
  const related=state.products.filter(r=>r.category===p.category&&r.id!==id).slice(0,5);
  return `<div class="shell">${breadcrumb(p.name)}<div class="product-detail"><div class="detail-image">${imageTag(p.image,p.name)}</div><div class="detail-copy"><a class="eyebrow" href="${shopLink(p.category)}">${escapeHTML(p.category)}</a><h1>${escapeHTML(p.name)}</h1><p class="product-unit">${escapeHTML(p.unit)}</p><div class="price-row"><span class="price">${money(p.price_cents)}</span>${p.old_price_cents>p.price_cents?`<span class="old-price">${money(p.old_price_cents)}</span>`:''}</div><p class="description">${escapeHTML(p.description||'An everyday favorite, picked for your FreshCart basket.')}</p><p class="availability ${p.stock?'':'out'}">${p.stock?`${icon('check')} In stock · ${p.stock} available`:'Currently out of stock'}</p><div data-add="${p.id}">${addControl(p)}</div><div class="detail-note"><p>${icon('truck')} Free delivery on orders $35+ · $3.99 otherwise</p><p>${icon('shield')} Pay cash on delivery</p><p>${icon('leaf')} Choose your preferred delivery window at checkout</p></div></div></div>${related.length?`<section class="section-space"><div class="section-heading"><h2>A little more for your basket</h2></div><div class="product-grid">${related.map(card).join('')}</div></section>`:''}</div>`;
}
function openModal(title,html,mode='',wide=false) {
  state.modalMode=mode;$('#modal-title').textContent=title;$('#modal-body').innerHTML=html;$('#modal').classList.toggle('cart-dialog',wide);hydrateIcons($('#modal'));if(!$('#modal').open)$('#modal').showModal();
}
function closeModal() {$('#modal').close();state.modalMode='';}
function authDialog(register=false) {
  const fields=`${register?'<label class="form-field">Your name<input name="name" autocomplete="name" required maxlength="80" placeholder="How should we call you?"></label>':''}<label class="form-field">Email address<input type="email" name="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"></label><label class="form-field">Password<input type="password" name="password" autocomplete="${register?'new-password':'current-password'}" required ${register?'minlength="8"':''} maxlength="128" placeholder="${register?'At least 8 characters':'Your password'}"></label>`;
  openModal(register?'Make yourself at home.':'Welcome back. ',`<form id="auth-form" class="form-stack" data-register="${register}"><p class="form-help">${register?'A fresh start is just a few details away.':'Sign in to checkout and keep track of your groceries.'}</p>${fields}<p class="form-error" role="alert"></p><button class="primary-button" type="submit">${register?'Create account':'Sign in'} ${icon('arrow-right')}</button><p class="form-switch">${register?'Already part of the neighborhood?':'New around here?'} <button type="button" data-action="auth-switch" data-register="${!register}">${register?'Sign in':'Create an account'}</button></p></form>${!register?'<div class="demo-note"><strong>Local demo administrator</strong><br><code>admin@freshcart.local</code> · <code>FreshCart123!</code><br>Custom credentials can be configured in .env.</div>':''}`,'auth');
}
function accountDialog() {
  if(!state.user)return authDialog();
  openModal(`Hello, ${state.user.name.split(' ')[0]}.`,`<div class="account-menu"><p>${escapeHTML(state.user.email)}<br>${state.user.role==='admin'?'Store administrator':'Welcome to your neighborhood grocery store.'}</p><a class="secondary-button" href="#/orders" data-action="close-modal">${icon('box')} My orders</a>${state.user.role==='admin'?`<a class="secondary-button" href="#/admin" data-action="close-modal">${icon('chart')} Store dashboard</a>`:''}<button class="primary-button" data-action="logout">${icon('logout')} Sign out</button></div>`,'account');
}
function cartItem({product:p,quantity},editable=true) {
  return `<div class="cart-item">${imageTag(p.image,p.name)}<div><h3>${escapeHTML(p.name)}</h3><small>${escapeHTML(p.unit)}${!editable?' · Qty '+quantity:''}</small>${editable?`<div class="qty-control"><button data-action="decrement" data-id="${p.id}" aria-label="Remove one ${escapeHTML(p.name)}">${icon('minus')}</button><strong>${quantity}</strong><button data-action="increment" data-id="${p.id}" aria-label="Add one ${escapeHTML(p.name)}" ${quantity>=p.stock||quantity>=99?'disabled':''}>${icon('plus')}</button></div>`:''}</div><div class="cart-item-price"><strong>${money(p.price_cents*quantity)}</strong>${editable?`<button data-action="remove" data-id="${p.id}">Remove</button>`:''}</div></div>`;
}
function summaryLines() {const subtotal=cartSubtotal();return `<div class="summary-line"><span>Subtotal</span><strong>${money(subtotal)}</strong></div><div class="summary-line"><span>Delivery</span><strong>${deliveryFee()===0?'Free':money(deliveryFee())}</strong></div><div class="summary-line summary-total"><span>Total</span><strong>${money(subtotal+deliveryFee())}</strong></div>`;}
function renderCart() {
  const lines=cartLines();const subtotal=cartSubtotal();
  openModal('Your fresh basket',lines.length?`<div>${lines.map(l=>cartItem(l)).join('')}</div><div class="cart-footer"><div class="delivery-progress">${subtotal>=3500?'Good news! Your order qualifies for free delivery.':`You’re ${money(3500-subtotal)} away from free delivery.`}</div>${summaryLines()}<button class="primary-button" data-action="checkout">Continue to checkout ${icon('arrow-right')}</button></div>`:emptyState('Something good belongs here.','Your basket is waiting for a few fresh favorites.','#/shop','Explore groceries'),'cart',true);
}
function checkoutPage(slots) {
  if(!cartLines().length)return `<div class="shell">${breadcrumb('Checkout')}${emptyState('Your basket is empty','Pick a few fresh favorites before checking out.')}</div>`;
  if(!state.user)return `<div class="shell">${breadcrumb('Checkout')}${emptyState('Let’s get to know you.','Sign in or create an account to place your order.','','','user')}<div style="text-align:center;margin-top:20px"><button class="primary-button" data-action="signin-checkout">Sign in to checkout ${icon('arrow-right')}</button></div></div>`;
  let address={};try{address=JSON.parse(localStorage.getItem(`freshcart-address-${state.user.id}`)||'{}');}catch{}
  const options=slots.filter(s=>s.booked<s.capacity);
  const token=crypto.randomUUID();
  return `<div class="shell">${breadcrumb('Checkout')}<div class="page-heading"><div><h1>A few details, then we’re on our way.</h1><p>Fresh groceries. Your doorstep. Your time.</p></div></div><form id="checkout-form" class="checkout-layout" data-token="${token}"><div><section class="panel"><h2>Where are we delivering?</h2><div class="form-stack"><div class="form-row"><label class="form-field">Full name<input name="name" required autocomplete="name" maxlength="80" value="${escapeHTML(address.name||state.user.name)}"></label><label class="form-field">Phone number<input name="phone" type="tel" required autocomplete="tel" maxlength="30" value="${escapeHTML(address.phone||'')}" placeholder="Your delivery contact number"></label></div><label class="form-field">Delivery address<textarea name="address" required autocomplete="street-address" maxlength="500" placeholder="House / apartment, street, district, city">${escapeHTML(address.address||'')}</textarea></label><label class="form-field">Choose a delivery window<select name="slot_id" required><option value="">Select a delivery slot</option>${options.map(s=>`<option value="${s.id}">${formatDelivery(s.date)} · ${escapeHTML(s.time)} (${s.capacity-s.booked} available)</option>`).join('')}</select><small>Delivery times use Vietnam time (UTC+7).</small></label>${!options.length?'<p class="form-error">All delivery slots are full. Please try again later.</p>':''}</div></section><section class="panel"><h2>If an item becomes unavailable</h2><div class="form-stack"><label class="radio-option"><input type="radio" name="substitution" value="refund" checked><span>Leave it out<small>Remove the unavailable item from my delivery.</small></span></label><label class="radio-option"><input type="radio" name="substitution" value="replace"><span>Contact me about a replacement<small>Ask before replacing it with a similar item.</small></span></label></div></section><section class="panel"><h2>Payment method</h2><label class="radio-option"><input type="radio" checked disabled><span>Cash on delivery<small>Pay your order total when your groceries arrive.</small></span></label></section></div><aside class="panel checkout-summary"><h2>Your order</h2>${cartLines().map(l=>cartItem(l,false)).join('')}${summaryLines()}<p class="form-error" role="alert"></p><button type="submit" class="primary-button" ${!options.length?'disabled':''}>Place order ${icon('arrow-right')}</button><p>${icon('shield')} Totals and stock are confirmed at checkout.</p></aside></form></div>`;
}
function formatDelivery(date) {return new Date(`${date}T12:00:00+07:00`).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'Asia/Ho_Chi_Minh'});}
function formatDate(date) {return new Date(date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'});}
function orderCard(order,admin=false) {
  const statusIndex=orderStatuses.indexOf(order.status);
  return `<article class="order-card"><div class="order-heading"><div><h2>Order #FC${String(order.id).padStart(4,'0')}</h2><p>Placed ${formatDate(order.created_at)} · ${order.items.reduce((s,i)=>s+i.quantity,0)} items</p></div><span class="status-pill ${order.status==='Delivered'?'delivered':''}">${escapeHTML(order.status)}</span></div><div class="order-progress">${orderStatuses.map((s,i)=>`<span class="${i<=statusIndex?'done':''}">${s}</span>`).join('')}</div><div class="order-details"><div><strong>${icon('calendar')} ${formatDelivery(order.delivery_date)} · ${escapeHTML(order.delivery_time)}</strong>Delivery window · Vietnam time</div><div><strong>${escapeHTML(order.name)} · ${escapeHTML(order.phone)}</strong>${escapeHTML(order.address)}${admin?`<br>${escapeHTML(order.email)}`:''}</div></div><div class="order-items">${order.items.map(i=>`<span class="order-thumb">${imageTag(i.image,i.name)}${escapeHTML(i.name)} × ${i.quantity}</span>`).join('')}</div><div class="order-bottom"><span>Cash on delivery · ${order.substitution==='replace'?'Contact for substitutions':'Leave unavailable items out'}</span><strong>${money(order.total_cents)}</strong>${admin&&statusIndex<3?`<div class="admin-order-tools"><button class="primary-button" data-action="advance-order" data-id="${order.id}" data-status="${orderStatuses[statusIndex+1]}">Mark ${orderStatuses[statusIndex+1].toLowerCase()} ${icon('arrow-right')}</button></div>`:''}</div></article>`;
}
function ordersPage(orders) {
  return `<div class="shell">${breadcrumb('My orders')}<div class="page-heading"><div><h1>Good things are on their way.</h1><p>Your orders, from our shelves to your doorstep.</p></div><a href="#/shop" class="text-link">Keep shopping ${icon('arrow-right')}</a></div>${orders.length?orders.map(o=>orderCard(o)).join(''):emptyState('Your first fresh delivery awaits.','Once you place an order, you can follow its progress here.','#/shop','Fill your basket','box')}</div>`;
}
function adminShell(section,content) {
  const links=[['overview','Overview','chart','/admin'],['products','Products','box','/admin/products'],['orders','Orders','bag','/admin/orders'],['slots','Delivery slots','calendar','/admin/slots'],['import','Import products','import','/admin/import']];
  return `<div class="shell"><div class="admin-layout"><aside class="admin-sidebar"><h2>Store management</h2>${links.map(([id,label,symbol,path])=>`<a href="#${path}" class="${id===section?'active':''}">${icon(symbol)}${label}</a>`).join('')}</aside><section class="admin-content">${content}</section></div></div>`;
}
function adminOverview(data) {
  return adminShell('overview',`<div class="page-heading"><div><h1>A fresh look at your store.</h1><p>Here’s what’s happening at FreshCart.</p></div><a href="#/admin/products" class="primary-button">Manage products ${icon('arrow-right')}</a></div><div class="metric-grid">${[[money(data.revenue_cents),'Order value','All placed orders, including delivery','chart'],[data.orders,'Total orders','Across your store','bag'],[data.pending,'In progress','Orders still to be delivered','clock'],[data.low_stock,'Low stock','Products with fewer than 10 left','box']].map(([value,label,note,symbol])=>`<div class="metric-card"><div class="metric-label">${label}${icon(symbol)}</div><strong>${value}</strong><small>${note}</small></div>`).join('')}</div><div class="dashboard-grid"><section class="panel"><h2>Sales activity</h2>${data.daily.length?'<div class="chart-wrap"><canvas id="sales-chart" aria-label="Order value by day" role="img"></canvas></div><div id="chart-fallback" class="bestseller-row" hidden></div>':'<div class="admin-empty">Your first order will bring this chart to life.</div>'}</section><section class="panel"><h2>Basket favorites</h2>${data.bestsellers.length?data.bestsellers.map((p,i)=>`<div class="bestseller-row"><span><strong>${i+1}. ${escapeHTML(p.name)}</strong><small>${p.quantity} units sold</small></span><strong>${money(p.revenue_cents)}</strong></div>`).join(''):'<div class="admin-empty">Bestsellers appear after your first sale.</div>'}</section></div><section class="section-space"><div class="section-heading"><h2>Time for a restock?</h2><a class="text-link" href="#/admin/products">Manage stock ${icon('arrow-right')}</a></div>${adminProductTable(state.products.filter(p=>p.stock<10))}</section>`);
}
function drawChart(data) {
  if(!$('#sales-chart'))return;
  if(!window.Chart){$('#sales-chart').hidden=true;$('#chart-fallback').hidden=false;$('#chart-fallback').innerHTML=data.daily.map(d=>`<span>${escapeHTML(d.date)}: ${money(d.revenue_cents)}</span>`).join('');return;}
  state.chart = new Chart($('#sales-chart'), {
    type: 'bar',
    data: {
      labels: data.daily.map(d => formatDelivery(d.date)),
      datasets: [{label: 'Order value ($)', data: data.daily.map(d => d.revenue_cents / 100), backgroundColor: '#8b6cae', borderRadius: 5, maxBarThickness: 40}]
    },
    options: {
      maintainAspectRatio: false,
      plugins: {legend: {display: false}},
      scales: {
        y: {beginAtZero: true, ticks: {callback: v => '$' + v, font: {size: 10}}, grid: {color: '#f0edf4'}, border: {display: false}},
        x: {grid: {display: false}, ticks: {font: {size: 10}}, border: {display: false}}
      }
    }
  });
}
function adminProductTable(products) {
  if(!products.length)return '<div class="panel admin-empty">Everything is stocked up. Looking fresh!</div>';
  return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Actions</th></tr></thead><tbody>${products.map(p=>`<tr><td><div class="table-product">${imageTag(p.image,p.name)}<span><strong>${escapeHTML(p.name)}</strong><small>${escapeHTML(p.unit)}${p.source_id?' · Imported':''}</small></span></div></td><td>${escapeHTML(p.category)}</td><td>${money(p.price_cents)}</td><td>${p.stock<10?`<span class="low-stock">${p.stock} left</span>`:p.stock}</td><td><button class="table-action" data-action="edit-product" data-id="${p.id}">Edit</button><button class="table-action danger" data-action="archive-product" data-id="${p.id}">Archive</button></td></tr>`).join('')}</tbody></table></div>`;
}
function adminProductsPage() {return adminShell('products',`<div class="page-heading"><div><h1>Your shelves, at a glance.</h1><p>${state.products.length} products · ${state.categories.length} grocery categories</p></div><button class="primary-button" data-action="new-product">${icon('plus')} Add product</button></div><div class="admin-tools"><input id="admin-product-search" type="search" aria-label="Search admin products" placeholder="Search by product name or category…"><a href="#/admin/import" class="secondary-button">${icon('import')} Import</a></div><div id="admin-products-table">${adminProductTable(state.products)}</div>`);}
function productFields(product={}) {
  const p=product;
  return `<label class="form-field">Product name<input name="name" value="${escapeHTML(p.name||'')}" required maxlength="180"></label><div class="form-row"><label class="form-field">Category<select name="category">${state.categories.map(c=>`<option ${p.category===c?'selected':''}>${escapeHTML(c)}</option>`).join('')}</select></label><label class="form-field">Package / unit<input name="unit" value="${escapeHTML(p.unit||'1 pack')}" required maxlength="50" placeholder="e.g. 500 g"></label></div><div class="form-row"><label class="form-field">Selling price (USD)<input name="price" type="number" min="0.01" max="100000" step="0.01" required value="${p.price_cents!==undefined?(p.price_cents/100).toFixed(2):''}"></label><label class="form-field">Original price (optional)<input name="old_price" type="number" min="0" max="100000" step="0.01" value="${p.old_price_cents?(p.old_price_cents/100).toFixed(2):''}"></label></div><label class="form-field">Stock quantity<input name="stock" type="number" min="0" max="100000" step="1" required value="${p.stock??0}"></label><label class="form-field">Image URL<input name="image" type="text" required maxlength="2000" value="${escapeHTML(p.image||'/static/images/placeholder.svg')}"><small>An HTTPS URL or an existing /static/images/ path.</small></label><label class="form-field">Description<textarea name="description" maxlength="10000">${escapeHTML(p.description||'')}</textarea></label>`;
}
function productDialog(id) {
  const p=id?state.products.find(p=>p.id===Number(id)):null;
  state.importDraft=null;
  openModal(p?'Edit product':'Something fresh for the shelves.',`<form id="product-form" class="form-stack" data-id="${p?.id||''}">${productFields(p||{})}<p class="form-error" role="alert"></p><button class="primary-button" type="submit">${p?'Save changes':'Add product'} ${icon('check')}</button></form>`,'product');
}
function adminOrdersPage(orders) {return adminShell('orders',`<div class="page-heading"><div><h1>From shelf to doorstep.</h1><p>${orders.length} customer orders · keep every delivery moving.</p></div><button class="secondary-button" data-action="refresh">Refresh</button></div>${orders.length?orders.map(o=>orderCard(o,true)).join(''):emptyState('A fresh start.','Customer orders will appear here once they check out.','','','bag')}`);}
function adminSlotsPage(slots) {return adminShell('slots',`<div class="page-heading"><div><h1>Make room for fresh deliveries.</h1><p>Adjust daily capacity for each delivery window. All times are UTC+7.</p></div></div><div class="notice">Slots are created for the next 7 days. Set capacity to 0 to close an unbooked window.</div><div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Window</th><th>Booked</th><th>Capacity</th></tr></thead><tbody>${slots.map(s=>`<tr><td>${formatDelivery(s.date)}</td><td>${escapeHTML(s.time)}</td><td>${s.booked}</td><td><form class="slot-capacity" data-id="${s.id}"><input aria-label="Capacity for ${escapeHTML(s.date+' '+s.time)}" name="capacity" type="number" min="${s.booked}" max="100" required value="${s.capacity}"><button class="table-action" type="submit">Save</button></form></td></tr>`).join('')}</tbody></table></div>`);}
function adminImportPage() {
  return adminShell('import', `<div class="page-heading"><div><h1>Fresh groceries, straight from the API.</h1><p>Powered by DummyJSON. No key or subscription required.</p></div></div><section class="panel import-panel"><h2>Load the grocery catalog</h2><p>Import grocery names, photos, descriptions, and initial prices from DummyJSON. Product images are displayed directly from the API URLs.</p><div class="notice">DummyJSON provides demonstration products for your school project. Refreshing keeps existing shop prices, inventory, and order history.</div><button type="button" class="primary-button" data-action="sync-catalog">${icon('import')} Load / refresh groceries</button></section><section class="panel import-panel"><h2>Preview one grocery product</h2><p>Use a DummyJSON grocery product ID or product API URL. Review the details before saving.</p><form id="import-form" class="form-stack"><label class="form-field">Product ID or DummyJSON URL<input name="identifier" required maxlength="2000" placeholder="16 or https://dummyjson.com/products/16"></label><p class="form-error" role="alert"></p><button type="submit" class="primary-button">${icon('import')} Fetch product preview</button></form><div id="import-preview"></div></section>`);
}
function showImportPreview(product) {
  state.importDraft=product;
  const existing=state.products.find(p=>p.source_id===product.source_id);
  const reviewed=existing?{...product,price_cents:existing.price_cents,old_price_cents:existing.old_price_cents,stock:existing.stock,unit:existing.unit}:product;
  $('#import-preview').innerHTML=`<div class="import-preview"><div class="import-preview-head">${imageTag(product.image,product.name)}<div><h3>${escapeHTML(product.name)}</h3><p>Source price: ${escapeHTML(product.source_currency)} ${escapeHTML(product.source_price??'Unavailable')}<br>Set FreshCart’s price and stock below.</p></div></div><form id="import-save-form" class="form-stack" data-id="${existing?.id||''}">${productFields(reviewed)}<p class="form-error" role="alert"></p><button type="submit" class="primary-button">${existing?'Update existing product':'Save to FreshCart'} ${icon('check')}</button></form></div>`;
  $('#import-preview').scrollIntoView({behavior:'smooth',block:'nearest'});
}
async function renderRoute(scroll=true) {
  const version=++routeVersion;
  const {path,params}=currentRoute();
  if(state.chart){state.chart.destroy();state.chart=null;}
  $$('[data-nav]').forEach(a=>a.classList.toggle('active',path==='/'?a.dataset.nav==='home':path.startsWith('/'+a.dataset.nav)));
  $('#category-dropdown').hidden=true;$('#categories-button').setAttribute('aria-expanded','false');
  $('#search-input').value=params.get('q')||'';
  const titles={'/':'Fresh groceries, happier days','/shop':'Shop groceries','/offers':'Weekly offers','/orders':'My orders','/checkout':'Checkout'};
  document.title=`${path.startsWith('/admin')?'Store dashboard':titles[path]||'Fresh groceries'} | FreshCart`;
  if(scroll)window.scrollTo({top:0,behavior:'instant'});
  try {
    let html;
    let summary;
    if(path==='/') html=homePage();
    else if(path==='/saved')html=savedPage();
    else if(path==='/shop'||path==='/offers')html=shopPage(params,path==='/offers');
    else if(/^\/product\/\d+$/.test(path))html=productPage(Number(path.split('/')[2]));
    else if(path==='/checkout') {
      const data=state.user&&cartLines().length?await api('/api/delivery-slots'):{slots:[]};
      html=checkoutPage(data.slots);
    } else if(path==='/orders') {
      if(!state.user) html=`<div class="shell">${breadcrumb('My orders')}${emptyState('Your groceries have a story.','Sign in to view your previous orders and track your deliveries.','','','box')}<div style="text-align:center;margin-top:20px"><button class="primary-button" data-action="signin">Sign in to see your orders</button></div></div>`;
      else html=ordersPage((await api('/api/orders')).orders);
    } else if(path.startsWith('/admin')) {
      if(!state.user)html=`<div class="shell">${breadcrumb('Store dashboard')}${emptyState('Welcome, store owner.','Sign in with an administrator account to manage FreshCart.','','','user')}<div style="text-align:center;margin-top:20px"><button class="primary-button" data-action="signin">Sign in to dashboard</button></div></div>`;
      else if(state.user.role!=='admin') html=`<div class="shell">${breadcrumb('Store dashboard')}${emptyState('This area is for the store team.','Your customer account can browse groceries and track your own orders.','#/shop','Back to shopping','shield')}</div>`;
      else if(path==='/admin/products')html=adminProductsPage();
      else if(path==='/admin/orders')html=adminOrdersPage((await api('/api/admin/orders')).orders);
      else if(path==='/admin/slots')html=adminSlotsPage((await api('/api/delivery-slots')).slots);
      else if(path==='/admin/import'){const session=await api('/api/session');state.importEnabled=session.import_enabled;html=adminImportPage();}
      else {summary=await api('/api/admin/summary');html=adminOverview(summary);}
    } else html=`<div class="shell">${breadcrumb('Page not found')}${emptyState('A wrong turn down the aisle.','We couldn’t find that page. Let’s get you back to the groceries.')}</div>`;
    if(version!==routeVersion)return;
    $('#main').innerHTML=html;
    if(['/shop','/offers'].includes(path))updateShopGrid();
    if(summary)drawChart(summary);
  } catch(error) {
    if(version!==routeVersion)return;
    $('#main').innerHTML=`<div class="shell section-space">${emptyState('We couldn’t load this aisle.',error.message,'','','box')}<button class="primary-button" data-action="refresh">Try again</button></div>`;
  }
}
async function reloadProducts() {
  const data=await api('/api/products');state.products=data.products;updateHeader();
}
async function runAction(button,fn) {
  if(button.disabled)return;
  button.disabled=true;
  try {await fn();}catch(error){toast(error.message);}finally{if(button.isConnected)button.disabled=false;}
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action]');if(!button)return;
  const action=button.dataset.action;const id=Number(button.dataset.id);
  if(action==='save-product')toggleSaved(id);
  else if(action==='contact')$('#contact-button').click();
  else if(action==='add'||action==='increment'){changeQuantity(id,1);if(action==='add')toast('A fresh pick added to your basket.');}
  else if(action==='decrement')changeQuantity(id,-1);
  else if(action==='remove'){delete state.cart[id];saveCart();refreshAddControls();renderCart();}
  else if(action==='home-category'){state.homeCategory=button.dataset.category;const position=window.scrollY;await renderRoute(false);window.scrollTo(0,position);}
  else if(action==='reset-filters'){state.maxPrice=10000;state.inStock=false;state.sort='featured';navigate('#/shop');}
  else if(action==='auth-switch')authDialog(button.dataset.register==='true');
  else if(action==='signin')authDialog();
  else if(action==='signin-checkout'){state.authReturn='#/checkout';authDialog();}
  else if(action==='checkout'){closeModal();if(!state.user){state.authReturn='#/checkout';authDialog();}else navigate('#/checkout');}
  else if(action==='close-modal')closeModal();
  else if(action==='logout')await runAction(button,async()=>{await api('/api/auth/logout','POST',{});state.user=null;state.cart={};saveCart();closeModal();navigate('#/');toast('You’re signed out. See you soon!');});
  else if(action==='sync-catalog')await runAction(button,async()=>{const result=await api('/api/admin/catalog-sync','POST',{});await reloadProducts();navigate('#/admin/products');toast(`${result.created} groceries imported, ${result.updated} refreshed.`);});
  else if(action==='refresh'){await runAction(button,async()=>{await reloadProducts();await renderRoute(false);});}
  else if(action==='edit-product')productDialog(id);
  else if(action==='new-product')productDialog();
  else if(action==='archive-product'){
    const p=state.products.find(p=>p.id===id);
    openModal('Take this off the shelf?',`<p class="form-help">${escapeHTML(p?.name)} will be hidden from the storefront. Past orders will keep their product details.</p><div class="form-stack" style="margin-top:20px"><button class="primary-button" data-action="confirm-archive" data-id="${id}">Archive product</button><button class="secondary-button" data-action="close-modal">Keep product</button></div>`,'archive');
  } else if(action==='confirm-archive')await runAction(button,async()=>{await api(`/api/admin/products/${id}`,'DELETE',{});delete state.cart[id];await reloadProducts();saveCart();closeModal();await renderRoute(false);toast('Product archived.');});
  else if(action==='advance-order')await runAction(button,async()=>{await api(`/api/admin/orders/${id}`,'PATCH',{status:button.dataset.status});await renderRoute(false);toast('Order status updated.');});
});
function formObject(form){return Object.fromEntries(new FormData(form));}
function formProduct(form,preserve={}) {
  const data=formObject(form);
  return {...data,price:data.price,old_price:data.old_price||0,stock:Number(data.stock),source_id:preserve.source_id||'',source_price:preserve.source_price??(preserve.source_price_cents!=null?(preserve.source_price_cents/100).toFixed(2):null),source_currency:preserve.source_currency||''};
}
async function submitForm(form,fn,label='Saving…') {
  const button=$('button[type=submit]',form);if(button.disabled)return;
  const original=button.innerHTML;const error=$('.form-error',form);if(error)error.textContent='';button.disabled=true;button.textContent=label;
  try {await fn();}catch(err){if(error){error.textContent=err.message;error.scrollIntoView({block:'nearest'});}else toast(err.message);}finally{if(button.isConnected){button.disabled=false;button.innerHTML=original;}}
}
document.addEventListener('submit',async event=>{
  const form=event.target;
  if(form.id==='search-form')return;
  if(!['auth-form','checkout-form','product-form','import-form','import-save-form'].includes(form.id)&&!form.classList.contains('slot-capacity'))return;
  event.preventDefault();
  if(form.id==='auth-form') await submitForm(form,async()=>{
    const freshSession=await api('/api/session');state.csrf=freshSession.csrf;
    const result=await api(form.dataset.register==='true'?'/api/auth/register':'/api/auth/login','POST',formObject(form));state.user=result.user;updateHeader();closeModal();
    const destination=state.authReturn||(state.user.role==='admin'?'#/admin':location.hash||'#/');state.authReturn=null;navigate(destination);toast(`Welcome, ${state.user.name.split(' ')[0]}!`);
  },'Signing in…');
  else if(form.id==='checkout-form')await submitForm(form,async()=>{
    const details=formObject(form);
    const result=await api('/api/orders','POST',{...details,slot_id:Number(details.slot_id),checkout_token:form.dataset.token,items:cartLines().map(l=>({product_id:l.product.id,quantity:l.quantity}))});
    try{localStorage.setItem(`freshcart-address-${state.user.id}`,JSON.stringify({name:details.name,address:details.address,phone:details.phone}));}catch{}
    state.cart={};saveCart();await reloadProducts();navigate('#/orders');
    openModal('Your groceries are in good hands.',`<div class="success-box"><div class="success-icon">${icon('check')}</div><h2>Thanks for shopping fresh.</h2><p>Order #FC${String(result.id).padStart(4,'0')} is confirmed.<br>Follow your delivery from the My orders page.</p><button class="primary-button" data-action="close-modal">View my order ${icon('arrow-right')}</button></div>`,'success');
  },'Placing your order…');
  else if(form.id==='product-form')await submitForm(form,async()=>{
    const id=Number(form.dataset.id);const existing=state.products.find(p=>p.id===id)||{};
    await api(id?`/api/admin/products/${id}`:'/api/admin/products',id?'PATCH':'POST',formProduct(form,existing));await reloadProducts();closeModal();await renderRoute(false);toast(id?'Product updated.':'A fresh addition to your store.');
  });
  else if(form.id==='import-form')await submitForm(form,async()=>{const result=await api('/api/admin/import-preview','POST',formObject(form));showImportPreview(result.product);},'Fetching product details…');
  else if(form.id==='import-save-form')await submitForm(form,async()=>{const id=Number(form.dataset.id);await api(id?`/api/admin/products/${id}`:'/api/admin/products',id?'PATCH':'POST',formProduct(form,state.importDraft||{}));state.importDraft=null;await reloadProducts();navigate('#/admin/products');toast('Imported product added to FreshCart.');});
  else if(form.classList.contains('slot-capacity'))await submitForm(form,async()=>{await api(`/api/admin/delivery-slots/${form.dataset.id}`,'PATCH',{capacity:Number(formObject(form).capacity)});toast('Delivery capacity updated.');},'…');
});
document.addEventListener('input',event=>{
  if(event.target.id==='price-filter'){state.maxPrice=Number(event.target.value);$('#price-limit').textContent=money(state.maxPrice);updateShopGrid();}
  if(event.target.id==='admin-product-search'){const q=event.target.value.toLowerCase();$('#admin-products-table').innerHTML=adminProductTable(state.products.filter(p=>`${p.name} ${p.category}`.toLowerCase().includes(q)));}
});
document.addEventListener('change',event=>{
  if(event.target.id==='stock-filter'){state.inStock=event.target.checked;updateShopGrid();}
  if(event.target.id==='sort-select'){state.sort=event.target.value;updateShopGrid();}
});
$('#search-form').addEventListener('submit',event=>{event.preventDefault();state.maxPrice=10000;navigate(shopLink('',$('#search-input').value.trim()));});
$('#account-button').addEventListener('click',accountDialog);
$('#menu-button')?.addEventListener('click',()=>{const open=$('.nav-row').classList.toggle('menu-expanded');$('#menu-button').setAttribute('aria-expanded',String(open));});
$('#cart-button').addEventListener('click',renderCart);
$('#modal-close').addEventListener('click',closeModal);
$('#modal').addEventListener('close',()=>{state.modalMode='';});
$('#modal').addEventListener('click',event=>{if(event.target===$('#modal')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeModal();}});
$('#categories-button').addEventListener('click',()=>{const open=$('#category-dropdown').hidden;$('#category-dropdown').hidden=!open;$('#categories-button').setAttribute('aria-expanded',String(open));});
document.addEventListener('click',event=>{if(!event.target.closest('.category-menu')){$('#category-dropdown').hidden=true;$('#categories-button').setAttribute('aria-expanded','false');}});
document.addEventListener('keydown',event=>{if(event.key==='Escape'){$('#category-dropdown').hidden=true;$('#categories-button').setAttribute('aria-expanded','false');}});
$('#contact-button').addEventListener('click',()=>openModal('Your neighborhood, online.',`<div class="contact-info"><p>FreshCart is an end-term grocery store project. Orders and deliveries are for demonstration.</p><div><strong>Customer support</strong><p>Every day, 8am–6pm (Vietnam time)</p><a href="mailto:hello@freshcart.example">hello@freshcart.example</a></div><p>For your demo, replace this example address with your shop’s real contact details.</p></div>`,'contact'));
window.addEventListener('hashchange',()=>{if($('#modal').open&&state.modalMode!=='success')closeModal();renderRoute();});
hydrateIcons();$('#copyright-year').textContent=new Date().getFullYear();
(async()=>{
  try {
    const [session,products]=await Promise.all([api('/api/session'),api('/api/products')]);
    state.user=session.user;state.csrf=session.csrf;state.categories=session.categories;state.importEnabled=session.import_enabled;state.products=products.products;
    for(const id of Object.keys(state.cart)){const p=state.products.find(p=>p.id===Number(id));if(!p||!p.stock)delete state.cart[id];else state.cart[id]=Math.min(state.cart[id],p.stock,99);}
    saveCart();await renderRoute();
  }catch(error){$('#main').innerHTML=`<div class="shell section-space">${emptyState('We couldn’t open the store.',error.message,'','','box')}<button class="primary-button" onclick="location.reload()">Try again</button></div>`;}
})();
