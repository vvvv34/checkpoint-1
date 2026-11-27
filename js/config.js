// config.js — FreshCart
'use strict';
const FREE_DELIVERY_CENTS = 3500;
const DELIVERY_FEE_CENTS = 399;
// API internet dùng để đọc/import dữ liệu nguồn. /api/... ở api.js là mô phỏng local.
const GROCERY_API = {
  baseURL: 'https://dummyjson.com/products',
  category: 'groceries',
};
const categoryEmoji = {
  Vegetables: '🥦',
  'Fresh fruits': '🍓',
  'Dairy & eggs': '🥛',
  'Meat & seafood': '🐟',
  Bakery: '🥐',
  Pantry: '🌾',
  Drinks: '🍊',
  Snacks: '🥜',
};
const orderStatuses = ['Placed', 'Preparing', 'Out for delivery', 'Delivered'];
let storedCart = {};
try {
  storedCart = JSON.parse(localStorage.getItem('freshcart-cart') || '{}');
} catch {}
const state = {
  products: [],
  categories: [],
  user: null,
  importEnabled: false,
  cart: {},
  homeCategory: 'All',
  maxPrice: 10000,
  inStock: false,
  sort: 'featured',
  modalMode: '',
  authReturn: null,
  importDraft: null,
  chart: null,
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
