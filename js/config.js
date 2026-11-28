// config.js — FreshCart
'use strict';
const FREE_DELIVERY_CENTS = 3500;
const DELIVERY_FEE_CENTS = 399;
// Public source of the grocery catalog and product details.
const GROCERY_API = {
  baseURL: 'https://dummyjson.com/products',
  category: 'groceries',
};
const orderStatuses = ['Placed', 'Preparing', 'Out for delivery', 'Delivered'];
let storedCart = {};
try {
  storedCart = JSON.parse(localStorage.getItem('freshcart-cart') || '{}');
} catch {}
const state = {
  catalog: null,
  catalogError: '',
  products: [],
  categories: [],
  user: null,
  cart: {},
  homeCategory: 'All',
  maxPrice: null,
  inStock: false,
  sort: 'featured',
  modalMode: '',
  authReturn: null,
};
if (storedCart && typeof storedCart === 'object' && !Array.isArray(storedCart)) {
  for (const [id, qty] of Object.entries(storedCart))
    if (/^\d+$/.test(id) && Number.isInteger(qty) && qty > 0 && qty <= 99) state.cart[id] = qty;
}
let savedProducts = [];
try {
  const stored = JSON.parse(localStorage.getItem('freshcart-saved') || '[]');
  if (Array.isArray(stored)) savedProducts = stored.filter(Number.isInteger);
} catch {}
let routeVersion = 0;
let toastTimer;
