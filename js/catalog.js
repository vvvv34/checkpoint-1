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
function cents(value, label = 'Price') {
  if (!['string', 'number'].includes(typeof value) || !/^\d+(\.\d{1,2})?$/.test(String(value)))
    throw new HttpError(`${label} must be an amount with at most two decimal places.`);
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100000)
    throw new HttpError(`${label} is out of range.`);
  return Math.round(amount * 100);
}
function productValues(data, categories) {
  const name = text(data, 'name', 180),
    category = text(data, 'category', 40),
    unit = text(data, 'unit', 50),
    image = text(data, 'image', 2000);
  if (!categories.includes(category)) throw new HttpError('Choose a valid category.');
  let validImage =
    /^\.?(?:\/assets)\/images\/[a-z0-9_-]+\.(?:png|jpe?g|webp|svg)$/i.test(image) &&
    !image.includes('..');
  try {
    const url = new URL(image);
    validImage ||= url.protocol === 'https:' && Boolean(url.hostname);
  } catch {}
  if (!validImage) throw new HttpError('Use an HTTPS image URL.');
  const price = cents(data.price);
  if (!price) throw new HttpError('Price must be greater than zero.');
  const old = cents(data.old_price || 0, 'Original price'),
    stock = integer(data.stock, 'Stock');
  const description = data.description ?? '';
  if (typeof description !== 'string' || description.length > 10000)
    throw new HttpError('Description must be text up to 10000 characters.');
  const sourceId = String(data.source_id ?? '').slice(0, 30),
    sourcePrice = data.source_price == null ? null : cents(data.source_price, 'Source price');
  return [
    name,
    category,
    unit,
    image,
    price,
    old,
    stock,
    description.trim(),
    sourceId,
    sourcePrice,
    String(data.source_currency ?? '').slice(0, 10),
  ];
}
const CATEGORY_MAP = {
  Apple: ['Fresh fruits', '1 piece'],
  Strawberry: ['Fresh fruits', '250 g'],
  Kiwi: ['Fresh fruits', '1 piece'],
  Lemon: ['Fresh fruits', '1 piece'],
  Mulberry: ['Fresh fruits', '125 g'],
  Eggs: ['Dairy & eggs', '6 eggs'],
  Milk: ['Dairy & eggs', '1 litre'],
  'Ice Cream': ['Dairy & eggs', '1 tub'],
  'Beef Steak': ['Meat & seafood', '250 g'],
  'Chicken Meat': ['Meat & seafood', '500 g'],
  'Fish Steak': ['Meat & seafood', '250 g'],
  Cucumber: ['Vegetables', '1 piece'],
  'Green Bell Pepper': ['Vegetables', '1 piece'],
  'Green Chili Pepper': ['Vegetables', '100 g'],
  Potatoes: ['Vegetables', '1 kg'],
  'Red Onions': ['Vegetables', '500 g'],
  Juice: ['Drinks', '1 bottle'],
  'Soft Drinks': ['Drinks', '1 bottle'],
  Water: ['Drinks', '1 bottle'],
  'Cooking Oil': ['Pantry', '1 bottle'],
  'Honey Jar': ['Pantry', '1 jar'],
  'Nescafe Coffee': ['Pantry', '1 jar'],
  Rice: ['Pantry', '1 bag'],
};
function normalizeProduct(item) {
  if (!item || item.category !== 'groceries' || !Object.hasOwn(CATEGORY_MAP, item.title))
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
    !Number.isInteger(item.id) ||
    !Number.isInteger(item.stock) ||
    item.stock < 0
  )
    throw new HttpError('The grocery API returned invalid product data.', 502);
  const [category, unit] = CATEGORY_MAP[item.title];
  return {
    source_id: `dummyjson:${item.id}`,
    name: item.title,
    category,
    unit,
    image,
    price_cents: Math.round(price * 100),
    stock: Math.min(item.stock, 100000),
    description: String(item.description ?? '').slice(0, 10000),
  };
}
async function requestProductData(url, fetcher) {
  let response;
  try {
    response = await fetcher(url, { signal: AbortSignal.timeout(30000) });
  } catch {
    throw new HttpError(
      'DummyJSON is unavailable. Your saved catalog is unchanged. Please try again.',
      502,
    );
  }
  if (response.status === 404) throw new HttpError('That DummyJSON product ID does not exist.');
  if (!response.ok)
    throw new HttpError(
      'DummyJSON is unavailable. Your saved catalog is unchanged. Please try again.',
      502,
    );
  try {
    return await response.json();
  } catch {
    throw new HttpError('DummyJSON returned an invalid response.', 502);
  }
}
async function fetchCatalog(fetcher = fetch) {
  const payload = await requestProductData(
    'https://dummyjson.com/products/category/groceries?limit=0',
    fetcher,
  );
  if (!Array.isArray(payload?.products))
    throw new HttpError('The grocery API returned an invalid response.', 502);
  const products = payload.products
    .filter((p) => p && Object.hasOwn(CATEGORY_MAP, p.title))
    .map(normalizeProduct);
  if (!products.length) throw new HttpError('The grocery API returned no usable groceries.', 502);
  return products;
}
async function fetchProduct(identifier, fetcher = fetch) {
  let id = identifier;
  if (!/^\d+$/.test(id)) {
    let url;
    try {
      url = new URL(id);
    } catch {
      throw new HttpError(
        'Enter a numeric DummyJSON product ID or https://dummyjson.com/products/ID.',
      );
    }
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'dummyjson.com' ||
      !/^\/products\/\d+\/?$/.test(url.pathname)
    )
      throw new HttpError(
        'Enter a numeric DummyJSON product ID or https://dummyjson.com/products/ID.',
      );
    id = url.pathname.split('/').filter(Boolean).at(-1);
  }
  if (!/^\d{1,8}$/.test(id)) throw new HttpError('Enter a valid numeric product ID.');
  const product = normalizeProduct(
    await requestProductData(`https://dummyjson.com/products/${id}`, fetcher),
  );
  return { ...product, source_price: product.price_cents / 100, source_currency: 'USD' };
}
