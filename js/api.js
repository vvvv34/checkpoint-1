const storeKey = 'freshcart-store-v1';
const nextId = (rows) => rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;

function readStore() {
  const saved = localStorage.getItem(storeKey);
  if (saved !== null) {
    const invalidStore = () =>
      new HttpError(
        'Saved store data could not be read in this browser. The saved data is still there. Restore a valid backup and try again.',
        500,
      );
    let store;
    try {
      store = JSON.parse(saved);
    } catch {
      throw invalidStore();
    }
    const isRow = (row) => row && typeof row === 'object' && !Array.isArray(row);
    if (
      !isRow(store) ||
      !['users', 'products', 'orders', 'slots'].every(
        (key) => Array.isArray(store[key]) && store[key].every(isRow),
      ) ||
      !store.orders.every((order) => Array.isArray(order.items) && order.items.every(isRow))
    ) {
      throw invalidStore();
    }
    return store;
  }
  return { userId: null, users: [], orders: [], slots: [], products: [] };
}

// Preserve IDs used in links, baskets and receipts before the switch to the live API.
const previousGroceryIds = [
  16, 17, 19, 20, 21, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 37, 38, 39, 40, 42,
];
const firstPreviousId = 17;
const newProductIdOffset = 1_000_000;

function availableProducts(store) {
  const legacyIds = new Map();
  const previousSources = new Map(previousGroceryIds.map((sourceId, index) => [firstPreviousId + index, sourceId]));
  const usedIds = new Set();
  for (const product of store.products) {
    usedIds.add(product.id);
    const match = /^dummyjson:([1-9]\d*)$/.exec(product.source_id || '');
    const sourceId = match ? Number(match[1]) : null;
    previousSources.set(product.id, sourceId);
    if (sourceId && (product.active || !legacyIds.has(sourceId))) legacyIds.set(sourceId, product.id);
  }
  const reserved = new Map();
  for (const order of store.orders) {
    if (order.status === 'Cancelled') continue;
    for (const item of order.items) {
      const sourceId = item.sourceId ?? previousSources.get(item.product_id);
      if (sourceId) reserved.set(sourceId, (reserved.get(sourceId) || 0) + item.quantity);
    }
  }
  return (state.catalog || []).map((product) => {
    const previousIndex = previousGroceryIds.indexOf(product.sourceId);
    const previousId = previousIndex < 0 ? null : previousIndex + firstPreviousId;
    const id = legacyIds.get(product.sourceId) ??
      (previousId && !usedIds.has(previousId) ? previousId : newProductIdOffset + product.sourceId);
    return { ...product, id, stock: Math.max(0, product.stock - (reserved.get(product.sourceId) || 0)) };
  });
}

function localDate(offset = 0) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + offset * 86400000));
}

function slotsFor(store) {
  const dates = Array.from({ length: 7 }, (_, index) => localDate(index + 1));
  return dates.flatMap((date) =>
    ['09:00–12:00', '12:00–15:00', '15:00–18:00'].map((time, index) => {
      const id = Number(date.replaceAll('-', '')) * 10 + index;
      const capacity = store.slots.find((slot) => slot.id === id)?.capacity ?? 8;
      const booked = store.orders.filter(
        (order) => order.slot_id === id && order.status !== 'Cancelled',
      ).length;
      return { id, date, time, capacity, booked };
    }),
  );
}

async function credentialHash(value, salt) {
  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', encoder.encode(value), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(salt),
      iterations: 600000,
      hash: 'SHA-256',
    },
    material,
    256,
  );
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const publicUser = (user) =>
  user ? { id: user.id, name: user.name, email: user.email } : null;

async function localRequest(path, method, data) {
  const store = readStore();
  const user = store.users.find((account) => account.id === store.userId);
  function save(result) {
    localStorage.setItem(storeKey, JSON.stringify(store));
    return result;
  }
  function requireUser() {
    if (!user) throw new HttpError('Please sign in to continue.', 401);
    return user;
  }

  if (path === '/api/session') return { user: publicUser(user) };
  if (path === '/api/delivery-slots') return { slots: slotsFor(store) };

  if (path === '/api/auth/logout') {
    store.userId = null;
    return save({});
  }
  if (path === '/api/auth/recovery-code') {
    requireUser();
    if (!(await matchesPassword(user, text(data, 'password', 128)))) {
      throw new HttpError('Your current password is incorrect.', 401);
    }
    const code = crypto.randomUUID();
    user.salt ??= crypto.randomUUID();
    user.recovery = await credentialHash(code, user.salt);
    return save({ recovery_code: code });
  }
  if (path.startsWith('/api/auth/')) {
    const email = text(data, 'email', 254).toLowerCase();
    const password = text(data, 'password', 128);
    let account = store.users.find((row) => row.email === email);
    let recoveryCode;
    if (path === '/api/auth/register') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError('Enter a valid email.');
      if (account) throw new HttpError('That email already has a local account.', 409);
      account = { id: nextId(store.users), name: text(data, 'name', 80), email };
      store.users.push(account);
      recoveryCode = await setCredentials(account, password);
    } else if (path === '/api/auth/recover') {
      const code = text(data, 'code', 128);
      if (!account?.recovery || account.recovery !== (await credentialHash(code, account.salt))) {
        throw new HttpError('Email or recovery code is incorrect.');
      }
      recoveryCode = await setCredentials(account, password);
    } else if (
      path !== '/api/auth/login' ||
      !account ||
      !(await matchesPassword(account, password))
    ) {
      throw new HttpError('Email or password is incorrect.', 401);
    }
    store.userId = account.id;
    return save({ user: publicUser(account), recovery_code: recoveryCode });
  }

  if (path === '/api/orders') {
    requireUser();
    if (method === 'GET') {
      return { orders: store.orders.filter((order) => order.user_id === user.id).reverse() };
    }
    if (method === 'POST') return save(placeLocalOrder(store, user, data));
  }

  const orderMatch = path.match(/^\/api\/orders\/(\d+)$/);
  if (orderMatch && method === 'PATCH') {
    requireUser();
    const order = store.orders.find(
      (row) => row.id === Number(orderMatch[1]) && row.user_id === user.id,
    );
    if (!order) throw new HttpError('Order not found.', 404);
    if (order.status !== 'Placed') throw new HttpError('Only placed orders can be changed.', 409);
    if (data.action === 'cancel') order.status = 'Cancelled';
    else Object.assign(order, deliveryDetails(data));
    return save({ success: true });
  }

  throw new HttpError('This action is unavailable.', 404);
}

async function matchesPassword(account, password) {
  return Boolean(account.password) &&
    account.password === (await credentialHash(password, account.salt));
}

async function setCredentials(account, password) {
  if (password.length < 8) throw new HttpError('Choose a password with at least 8 characters.');
  const code = crypto.randomUUID();
  account.salt = crypto.randomUUID();
  account.password = await credentialHash(password, account.salt);
  account.recovery = await credentialHash(code, account.salt);
  return code;
}

function deliveryDetails(data) {
  const phone = text(data, 'phone', 30);
  if (!/^\+?[\d ().-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7)
    throw new HttpError('Please enter a valid phone number.');
  return { name: text(data, 'name', 80), address: text(data, 'address', 500), phone };
}

function placeLocalOrder(store, user, data) {
  const checkout_token = text(data, 'checkout_token', 100);
  const existing = store.orders.find(
    (order) => order.user_id === user.id && order.checkout_token === checkout_token,
  );
  if (existing) return { id: existing.id, repeated: true };
  const details = deliveryDetails(data);
  const slot = slotsFor(store).find((row) => row.id === Number(data.slot_id));
  if (!slot || slot.booked >= slot.capacity)
    throw new HttpError('Choose an available delivery slot.', 409);
  const substitution = data.substitution ?? 'refund';
  if (!['refund', 'replace'].includes(substitution))
    throw new HttpError('Choose a substitution preference.');
  if (!Array.isArray(data.items) || !data.items.length || data.items.length > 100) {
    throw new HttpError('Choose between 1 and 100 products.');
  }
  const quantities = new Map();
  for (const item of data.items) {
    const id = integer(item.product_id, 'Product ID', 1, Number.MAX_SAFE_INTEGER);
    const quantity = integer(item.quantity, 'Quantity', 1, 99);
    quantities.set(id, integer((quantities.get(id) ?? 0) + quantity, 'Quantity', 1, 99));
  }
  const products = availableProducts(store);
  const items = Array.from(quantities, ([product_id, quantity]) => {
    const product = products.find((row) => row.id === product_id);
    if (!product || product.stock < quantity)
      throw new HttpError('An item is out of stock. Update your basket.', 409);
    const { sourceId, name, unit, image, price_cents } = product;
    return { product_id, sourceId, quantity, name, unit, image, price_cents };
  });
  const subtotal_cents = items.reduce((sum, item) => sum + item.price_cents * item.quantity, 0);
  const delivery_cents = subtotal_cents >= FREE_DELIVERY_CENTS ? 0 : DELIVERY_FEE_CENTS;
  const id = nextId(store.orders);
  store.orders.push({
    id,
    ...details,
    user_id: user.id,
    email: user.email,
    slot_id: slot.id,
    delivery_date: slot.date,
    delivery_time: slot.time,
    substitution,
    checkout_token,
    items,
    subtotal_cents,
    delivery_cents,
    total_cents: subtotal_cents + delivery_cents,
    status: 'Placed',
    created_at: new Date().toISOString(),
  });
  return { id };
}

async function api(path, method = 'GET', data = {}) {
  if (path === '/api/chat') return requestChat(data);
  if (method !== 'GET' && navigator.locks) {
    return navigator.locks.request(storeKey, () => localRequest(path, method, data));
  }
  return localRequest(path, method, data);
}

function reloadProducts() {
  state.products = availableProducts(readStore());
  state.categories = [...new Set(state.products.map((product) => product.category))];
  if (state.catalog) reconcileCart();
  else updateHeader();
}

async function requestChat({ message, history }) {
  const products = state.products.filter((product) => product.stock > 0).slice(0, 100);
  const response = await fetch('./api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      history,
      products: products.map(({ id, name, category, unit, price_cents, stock }) => ({
        id,
        name,
        category,
        unit,
        price_cents,
        stock,
      })),
    }),
  });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    const error = new Error('Groq chat is unavailable on this address.');
    error.code = 'CHAT_SERVER_REQUIRED';
    throw error;
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  const byId = new Map(products.map((product) => [product.id, product]));
  return {
    text: result.text,
    products: result.product_ids.map((id) => byId.get(id)).filter(Boolean),
  };
}
