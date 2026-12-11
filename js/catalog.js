// Fetches DummyJSON groceries and converts the API response into the storefront product shape.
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
// Group known grocery titles into storefront departments. New titles go under Groceries.
const CATEGORY_MAP = {
  Apple: 'Fresh fruits',
  Strawberry: 'Fresh fruits',
  Kiwi: 'Fresh fruits',
  Lemon: 'Fresh fruits',
  Mulberry: 'Fresh fruits',
  Eggs: 'Dairy & eggs',
  Milk: 'Dairy & eggs',
  'Ice Cream': 'Dairy & eggs',
  'Beef Steak': 'Meat & seafood',
  'Chicken Meat': 'Meat & seafood',
  'Fish Steak': 'Meat & seafood',
  Cucumber: 'Vegetables',
  'Green Bell Pepper': 'Vegetables',
  'Green Chili Pepper': 'Vegetables',
  Potatoes: 'Vegetables',
  'Red Onions': 'Vegetables',
  Juice: 'Drinks',
  'Soft Drinks': 'Drinks',
  Water: 'Drinks',
  'Cooking Oil': 'Pantry',
  'Honey Jar': 'Pantry',
  'Nescafe Coffee': 'Pantry',
  Rice: 'Pantry',
};
function normalizeProduct(item) {
  if (!item || item.category !== GROCERY_API.category)
    throw new HttpError('Choose a supported grocery product from DummyJSON.');
  const image = Array.isArray(item.images)
    ? item.images.find(
        (value) => typeof value === 'string' && value.startsWith('https://cdn.dummyjson.com/'),
      )
    : null;
  const price = Number(item.price);
  if (
    !image ||
    !Number.isFinite(price) ||
    price <= 0 ||
    price > 100000 ||
    !Number.isSafeInteger(item.id) ||
    item.id <= 0 ||
    typeof item.title !== 'string' ||
    !item.title.trim() ||
    !Number.isInteger(item.stock) ||
    item.stock < 0
  )
    throw new HttpError('The grocery API returned invalid product data.', 502);
  const category = Object.hasOwn(CATEGORY_MAP, item.title) ? CATEGORY_MAP[item.title] : 'Groceries';
  // Convert the API price and discount to integer cents for the basket and receipts.
  const basePrice = Math.round(price * 100);
  const discount = item.discountPercentage;
  let sellingPrice = basePrice;
  if (Number.isFinite(discount) && discount > 0 && discount < 100) {
    sellingPrice = Math.max(1, Math.round(basePrice * (1 - discount / 100)));
  }
  return {
    id: item.id,
    name: item.title,
    category,
    unit: 'per item',
    image,
    price_cents: sellingPrice,
    old_price_cents: sellingPrice < basePrice ? basePrice : 0,
    stock: item.stock,
    description: String(item.description ?? '').slice(0, 10000),
  };
}
// Bypass the browser HTTP cache and bound how long a request can take.
async function requestProductData(url, fetcher) {
  const unavailable = 'DummyJSON is unavailable. Please try again.';
  let response;
  try {
    response = await fetcher(url, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
  } catch {
    throw new HttpError(unavailable, 502);
  }

  if (response.status === 404) {
    throw new HttpError('DummyJSON could not find the requested data.', 404);
  }
  if (!response.ok) {
    throw new HttpError(unavailable, 502);
  }
  try {
    return await response.json();
  } catch {
    throw new HttpError('DummyJSON returned an invalid response.', 502);
  }
}
// Request all products in the groceries category in a single call.
async function fetchCatalog(fetcher = fetch) {
  const payload = await requestProductData(
    `${GROCERY_API.baseURL}/category/${GROCERY_API.category}?limit=0`,
    fetcher,
  );
  if (!Array.isArray(payload?.products))
    throw new HttpError('The grocery API returned an invalid response.', 502);
  return payload.products.map(normalizeProduct);
}
// Accept an ID or a matching DummyJSON URL and build the request from the validated ID.
async function fetchProduct(identifier, fetcher = fetch) {
  let id = identifier;
  if (!/^\d+$/.test(id)) {
    const invalidProduct = 'Enter a numeric DummyJSON product ID or https://dummyjson.com/products/ID.';
    let url;
    try {
      url = new URL(id);
    } catch {
      throw new HttpError(invalidProduct);
    }
    const productPath = url.pathname.match(/^\/products\/(\d+)\/?$/);
    if (url.protocol !== 'https:' || url.hostname !== 'dummyjson.com' || !productPath) {
      throw new HttpError(invalidProduct);
    }
    id = productPath[1];
  }
  if (!/^\d{1,8}$/.test(id)) throw new HttpError('Enter a valid numeric product ID.');
  const product = normalizeProduct(
    await requestProductData(`${GROCERY_API.baseURL}/${id}`, fetcher),
  );
  if (product.id !== Number(id)) throw new HttpError('DummyJSON returned a different product.', 502);
  return product;
}
