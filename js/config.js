// Defines store settings and initializes shared browser state and saved product IDs.
'use strict';
// Use USD cents for prices so totals add up with integer arithmetic.
const FREE_DELIVERY_CENTS = 3500;
const DELIVERY_FEE_CENTS = 399;
// The storefront reads its product catalog directly from DummyJSON.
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
  Groceries: '🛒',
  Snacks: '🥜',
};
const orderStatuses = ['Placed', 'Preparing', 'Out for delivery', 'Delivered'];
const cartKey = 'freshcart-dummyjson-cart';
const savedProductsKey = 'freshcart-dummyjson-saved';

// Use the current storage key and migrate data on the first read of an older key.
function readSavedProductIds(key, legacyKey, fallback, migrate) {
  try {
    const current = localStorage.getItem(key);
    if (current !== null) return JSON.parse(current);
    const legacy = localStorage.getItem(legacyKey);
    if (legacy === null) return fallback;
    const value = migrate(JSON.parse(legacy), legacyProductIdMap());
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
    return value;
  } catch {
    return fallback;
  }
}

function legacyProductIdMap() {
  // Older baskets used store IDs. These are the original DummyJSON IDs for store IDs 17–39.
  const originalIds = [16, 17, 19, 20, 21, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 37, 38, 39, 40, 42];
  const ids = new Map(originalIds.map((id, index) => [17 + index, id]));
  try {
    const store = JSON.parse(localStorage.getItem('freshcart-store-v1'));
    for (const row of store?.products ?? []) {
      const match = /^dummyjson:([1-9]\d{0,7})$/.exec(row?.source_id);
      if (match) ids.set(row.id, Number(match[1]));
      else ids.delete(row?.id);
    }
  } catch {}
  return ids;
}

const storedCart = readSavedProductIds(cartKey, 'freshcart-cart', {}, (cart, ids) => {
  const migratedCart = {};
  for (const [oldId, quantity] of Object.entries(cart)) {
    const productId = ids.get(Number(oldId));
    if (productId) migratedCart[productId] = quantity;
  }
  return migratedCart;
});
// Store the live catalog in memory alongside session and interface state.
const state = {
  products: [],
  categories: [],
  user: null,
  catalogError: null,
  cart: {},
  homeCategory: 'All',
  maxPrice: 10000,
  inStock: false,
  sort: 'featured',
  modalMode: '',
  authReturn: null,
  chart: null,
};
if (storedCart && typeof storedCart === 'object' && !Array.isArray(storedCart)) {
  for (const [id, qty] of Object.entries(storedCart))
    if (/^\d+$/.test(id) && Number.isInteger(qty) && qty > 0 && qty <= 99) state.cart[id] = qty;
}
// Restore bookmarked product IDs and remove duplicates.
const storedSavedProducts = readSavedProductIds(
  savedProductsKey, 'freshcart-saved', [], (saved, ids) => saved.map((id) => ids.get(id)),
);
let savedProducts = Array.isArray(storedSavedProducts)
  ? [...new Set(storedSavedProducts.filter(Number.isInteger))]
  : [];
let routeVersion = 0;
let toastTimer;
