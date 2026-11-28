class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function text(data, key, limit = 200) {
  const value = data[key];
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit)
    throw new HttpError(
      `Please enter a valid ${key.replaceAll('_', ' ')} (up to ${limit} characters).`,
    );
  return value.trim();
}
function integer(value, label, min = 0, max = 100000) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw new HttpError(`${label} must be a whole number between ${min} and ${max}.`);
  return value;
}
const groceryDepartments = {
  vegetables: 'Vegetables',
  fruits: 'Fresh fruits',
  dairy: 'Dairy & eggs',
  desserts: 'Dairy & eggs',
  meat: 'Meat & seafood',
  seafood: 'Meat & seafood',
  beverages: 'Drinks',
  'cooking essentials': 'Pantry',
  condiments: 'Pantry',
  grains: 'Pantry',
  'pet supplies': 'Pet supplies',
  'household essentials': 'Household',
};

function normalizeProduct(item) {
  if (
    item?.category !== GROCERY_API.category ||
    !Number.isSafeInteger(item.id) || item.id <= 0 ||
    typeof item.title !== 'string' || !item.title.trim() ||
    !Number.isFinite(item.price) || item.price <= 0 ||
    !Number.isSafeInteger(item.stock) || item.stock < 0
  ) {
    throw new HttpError('DummyJSON returned invalid grocery data.', 502);
  }
  const tags = Array.isArray(item.tags) ? item.tags : [];
  const department = tags.find((tag) => Object.hasOwn(groceryDepartments, tag));
  const images = Array.isArray(item.images) ? item.images : [];
  const image = [...images, item.thumbnail].find(
    (url) => typeof url === 'string' && url.startsWith('https://cdn.dummyjson.com/'),
  );
  const price = Math.round(item.price * 100);
  const discount = item.discountPercentage;
  const discountedPrice = Number.isFinite(discount) && discount > 0 && discount < 100
    ? Math.max(1, Math.round(price * (1 - discount / 100)))
    : price;
  return {
    sourceId: item.id,
    name: item.title,
    category: groceryDepartments[department] || 'Groceries',
    unit: 'Per item',
    image: image || './assets/images/placeholder.svg',
    price_cents: discountedPrice,
    old_price_cents: discountedPrice < price ? price : 0,
    stock: item.stock,
    description: typeof item.description === 'string' ? item.description : '',
  };
}

function normalizeCatalog(payload) {
  if (!Array.isArray(payload?.products))
    throw new HttpError('DummyJSON returned an invalid catalog.', 502);
  return payload.products.map(normalizeProduct);
}

async function requestProductData(url, fetcher) {
  let response;
  try {
    response = await fetcher(url, { signal: AbortSignal.timeout(8000), cache: 'no-cache' });
  } catch {
    throw new HttpError('DummyJSON is unavailable. Please try again.', 502);
  }
  if (response.status === 404) throw new HttpError('This grocery is no longer available.', 404);
  if (!response.ok) throw new HttpError('DummyJSON is unavailable. Please try again.', 502);
  try {
    return await response.json();
  } catch {
    throw new HttpError('DummyJSON returned an invalid response.', 502);
  }
}

async function fetchCatalog(fetcher = fetch) {
  return requestProductData(
    `${GROCERY_API.baseURL}/category/${GROCERY_API.category}?limit=0`,
    fetcher,
  );
}

async function fetchProduct(id, fetcher = fetch) {
  const item = await requestProductData(`${GROCERY_API.baseURL}/${id}`, fetcher);
  if (item?.id !== id)
    throw new HttpError('DummyJSON returned a different product.', 502);
  return normalizeProduct(item);
}

async function refreshCatalog() {
  const cacheKey = 'freshcart-dummyjson-catalog';
  try {
    const payload = await fetchCatalog();
    state.catalog = normalizeCatalog(payload);
    state.catalogError = '';
    try {
      localStorage.setItem(cacheKey, JSON.stringify(payload));
    } catch {}
  } catch {
    if (!state.catalog) {
      try {
        state.catalog = normalizeCatalog(JSON.parse(localStorage.getItem(cacheKey)));
      } catch {}
    }
    state.catalogError = state.catalog
      ? 'DummyJSON is unavailable. Showing the last catalog loaded from the API.'
      : 'DummyJSON is unavailable. Try again to load groceries.';
  }
  reloadProducts();
}
