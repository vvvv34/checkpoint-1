// Connects the storefront to DummyJSON and handles browser-only accounts, orders, and delivery.
const storeKey = 'freshcart-store-v1';
function nextId(rows) {
  let largestId = 0;
  for (const row of rows) {
    largestId = Math.max(largestId, row.id);
  }
  return largestId + 1;
}

// Restore demo activity and ignore product rows left by older app versions.
function readStore() {
  const saved = localStorage.getItem(storeKey);
  if (saved) {
    let store;
    try { store = JSON.parse(saved); }
    catch { throw new HttpError('Saved store data is damaged. Your data has been kept; restore a valid backup before continuing.'); }
    if (!store || !['users', 'orders', 'slots'].every(key => Array.isArray(store[key])) ||
        store.users.some(row => !row || !Number.isSafeInteger(row.id) || typeof row.email !== 'string' || typeof row.name !== 'string')) {
      throw new HttpError('Saved store data has an invalid structure. Your data has been kept; restore a valid backup.');
    }
    return { userId: store.userId, users: store.users, orders: store.orders, slots: store.slots };
  }
  return {
    userId: null,
    users: [{ id: 1, name: 'FreshCart Admin', email: 'admin@freshcart.local', role: 'admin' }],
    orders: [],
    slots: [],
  };
}

function saveStore(store) {
  localStorage.setItem(storeKey, JSON.stringify(store));
}

function localDate(offset = 0) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + offset * 86400000));
}

// Generate three windows per day and count orders that still occupy a booking.
function slotsFor(store) {
  const times = ['09:00–12:00', '12:00–15:00', '15:00–18:00'];
  const slots = [];
  for (let day = 1; day <= 7; day++) {
    const date = localDate(day);
    const dateId = Number(date.replaceAll('-', ''));
    for (let index = 0; index < times.length; index++) {
      const id = dateId * 10 + index;
      const savedSlot = store.slots.find((slot) => slot.id === id);
      const capacity = savedSlot?.capacity ?? 8;
      const booked = store.orders.filter(
        (order) => order.slot_id === id && order.status !== 'Cancelled',
      ).length;
      slots.push({ id, date, time: times[index], capacity, booked });
    }
  }
  return slots;
}

// Use a per-account salt when hashing demo passwords and recovery codes.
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
  user ? { id: user.id, name: user.name, email: user.email, role: user.role } : null;

async function localRequest(path, method, data) {
  // Fetch the catalog before reading browser storage so product browsing works independently.
  if (path === '/api/products' && method === 'GET') return { products: await fetchCatalog() };
  const store = readStore();
  const user = store.users.find((account) => account.id === store.userId);
  function requireUser() {
    if (!user) throw new HttpError('Please sign in to continue.', 401);
    return user;
  }

  if (path === '/api/session') {
    return { user: publicUser(user) };
  }
  if (path === '/api/delivery-slots') return { slots: slotsFor(store) };

  if (path === '/api/auth/logout') {
    store.userId = null;
    saveStore(store);
    return {};
  }
  if (path === '/api/auth/recovery-code') {
    requireUser();
    if (!(await matchesPassword(user, accountPassword(data)))) {
      throw new HttpError('Your current password is incorrect.', 401);
    }
    const code = crypto.randomUUID();
    user.salt ??= crypto.randomUUID();
    user.recovery = await credentialHash(code, user.salt);
    saveStore(store);
    return { recovery_code: code };
  }
  // Use one account lookup for registration, recovery, and sign-in.
  if (path.startsWith('/api/auth/')) {
    const email = text(data, 'email', 254).toLowerCase();
    const password = accountPassword(data);
    let account = store.users.find((row) => row.email.trim().toLowerCase() === email);
    let recoveryCode;
    if (path === '/api/auth/register') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError('Enter a valid email.');
      if (account) throw new HttpError('That email already has a local account.', 409);
      account = { id: nextId(store.users), name: text(data, 'name', 80), email, role: 'customer' };
      store.users.push(account);
      if (account.name.length < 2) throw new HttpError('Name must contain at least 2 characters.');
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
    saveStore(store);
    return { user: publicUser(account), recovery_code: recoveryCode };
  }

  if (path.startsWith('/api/admin/') && requireUser().role !== 'admin') {
    throw new HttpError('Administrator access is required.', 403);
  }
  if (path === '/api/orders' || path === '/api/admin/orders') {
    requireUser();
    if (method === 'GET') {
      return {
        orders: store.orders
          .filter((order) => path.includes('/admin/') || order.user_id === user.id)
          .reverse(),
      };
    }
    return submitLocalCheckout(store, user, data);
  }

  // Admins advance order status. Customers can edit or cancel their own placed orders.
  const orderMatch = path.match(/^\/api\/(admin\/)?orders\/(\d+)$/);
  if (orderMatch && method === 'PATCH') {
    requireUser();
    const order = store.orders.find(
      (row) => row.id === Number(orderMatch[2]) && (orderMatch[1] || row.user_id === user.id),
    );
    if (!order) throw new HttpError('Order not found.', 404);
    if (orderMatch[1]) {
      if (
        orderStatuses.indexOf(order.status) < 0 ||
        orderStatuses[orderStatuses.indexOf(order.status) + 1] !== data.status ||
        !data.status
      ) {
        throw new HttpError('Orders must progress one step at a time.');
      }
      order.status = data.status;
    } else {
      if (order.status !== 'Placed') throw new HttpError('Only placed orders can be changed.', 409);
      if (data.action === 'cancel') {
        order.status = 'Cancelled';
      } else {
        Object.assign(order, deliveryDetails(data));
      }
    }
    saveStore(store);
    return { success: true };
  }

  const slotMatch = path.match(/^\/api\/admin\/delivery-slots\/(\d+)$/);
  if (slotMatch) {
    const slot = slotsFor(store).find((row) => row.id === Number(slotMatch[1]));
    if (!slot) throw new HttpError('Delivery slot not found.', 404);
    const capacity = integer(data.capacity, 'Capacity', slot.booked, 100);
    store.slots = store.slots.filter((row) => row.id !== slot.id);
    store.slots.push({ id: slot.id, capacity });
    saveStore(store);
    return { success: true };
  }
  if (path === '/api/admin/summary') return localSummary(store);
  if (path === '/api/admin/import-preview')
    return { product: await fetchProduct(text(data, 'identifier', 2000)) };
  throw new HttpError('This action is unavailable.', 404);
}

async function matchesPassword(account, password) {
  return account.password
    ? account.password === (await credentialHash(password, account.salt))
    : account.id === 1 && password === 'FreshCart123!';
}

async function setCredentials(account, password) {
  if (password.trim().length < 8) throw new HttpError('Choose a password with at least 8 characters.');
  const code = crypto.randomUUID();
  account.salt = crypto.randomUUID();
  account.password = await credentialHash(password, account.salt);
  account.recovery = await credentialHash(code, account.salt);
  return code;
}

function deliveryDetails(data) {
  const phone = text(data, 'phone', 30);
  const digits = phone.replace(/[\s().-]/g, '');
  if (!/^(?:0[0-9]{9}|\+84[0-9]{9})$/.test(digits)) throw new HttpError('Enter a 10-digit Vietnam phone number or +84 followed by 9 digits.');
  const name = text(data, 'name', 80), address = text(data, 'address', 500);
  if (name.length < 2) throw new HttpError('Name must contain at least 2 characters.');
  if (address.length < 10) throw new HttpError('Address must contain at least 10 characters.');
  return { name, address, phone: digits };
}

// Recheck the live catalog before creating a demo order.
async function submitLocalCheckout(store, user, data) {
  const checkoutToken = text(data, 'checkout_token', 100);
  // Return the original receipt if checkout retries with an already-used token.
  const previous = findCheckoutOrder(store, user, checkoutToken);
  if (previous) return { id: previous.id, repeated: true };
  const products = await fetchCatalog();
  // Read the latest account and order state after waiting for the network.
  const latestStore = readStore();
  if (latestStore.userId !== user.id) {
    throw new HttpError('Please sign in to continue.', 401);
  }

  const order = placeLocalOrder(latestStore, user, data, checkoutToken, products);
  if (!order.repeated) saveStore(latestStore);
  return order;
}

function findCheckoutOrder(store, user, token) {
  return store.orders.find((order) => order.user_id === user.id && order.checkout_token === token);
}

function placeLocalOrder(store, user, data, checkout_token, products) {
  const existing = findCheckoutOrder(store, user, checkout_token);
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
  // Combine duplicate product IDs before comparing the total quantity against live stock.
  const quantities = new Map();
  for (const item of data.items) {
    const id = integer(item.product_id, 'Product ID', 1);
    const quantity = integer(item.quantity, 'Quantity', 1, 99);
    const totalQuantity = (quantities.get(id) ?? 0) + quantity;
    quantities.set(id, integer(totalQuantity, 'Quantity', 1, 99));
  }
  const items = [];
  let subtotal = 0;
  for (const [productId, quantity] of quantities) {
    const product = products.find((row) => row.id === productId);
    if (!product || product.stock < quantity) {
      throw new HttpError('An item is out of stock. Update your basket.', 409);
    }
    // Copy receipt details so past orders still make sense after the catalog changes.
    const { name, unit, image, price_cents } = product;
    items.push({ product_id: productId, quantity, name, unit, image, price_cents });
    subtotal += price_cents * quantity;
  }
  const deliveryFee = subtotal >= FREE_DELIVERY_CENTS ? 0 : DELIVERY_FEE_CENTS;
  const total = subtotal + deliveryFee;
  // Ask shoppers to review the basket when the live total differs from the one shown.
  if (data.expected_total_cents !== undefined && data.expected_total_cents !== total) {
    throw new HttpError('The total has changed. Review the updated basket before confirming again.', 409);
  }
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
    subtotal_cents: subtotal,
    delivery_cents: deliveryFee,
    total_cents: total,
    status: 'Placed',
    created_at: new Date().toISOString(),
  });
  return { id };
}

// Aggregate completed checkout data for the dashboard. Cancelled orders are excluded.
function localSummary(store) {
  const orders = store.orders.filter((order) => order.status !== 'Cancelled');
  const products = new Map();
  const daily = new Map();
  for (const order of orders) {
    const date = order.created_at.slice(0, 10);
    daily.set(date, (daily.get(date) ?? 0) + order.total_cents);
    for (const item of order.items) {
      const key = JSON.stringify([item.product_id, item.name]);
      const row = products.get(key) ?? { name: item.name, quantity: 0, revenue_cents: 0 };
      row.quantity += item.quantity;
      row.revenue_cents += item.quantity * item.price_cents;
      products.set(key, row);
    }
  }
  return {
    orders: orders.length,
    revenue_cents: orders.reduce((sum, order) => sum + order.total_cents, 0),
    pending: orders.filter((order) => order.status !== 'Delivered').length,
    low_stock: state.products.filter((product) => product.stock < 10).length,
    bestsellers: [...products.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5),
    daily: [...daily.keys()]
      .sort()
      .slice(-7)
      .map((date) => ({ date, revenue_cents: daily.get(date) })),
  };
}

async function api(path, method = 'GET', data = {}) {
  if (path === '/api/chat') return requestChat(data);
  // Use the browser’s lock manager to serialize writes across tabs when available.
  if (method !== 'GET' && navigator.locks) {
    return navigator.locks.request(storeKey, () => localRequest(path, method, data));
  }
  return localRequest(path, method, data);
}

// Replace the in-memory catalog and check the saved basket against it.
async function reloadProducts() {
  state.products = (await api('/api/products')).products;
  state.catalogError = null;
  state.categories = [...new Set(state.products.map((product) => product.category))];
  reconcileCart();
}

// Send a limited list of available groceries to the optional Node chat endpoint.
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

// Không trim mật khẩu: ký tự người dùng nhập phải được so sánh nguyên vẹn.
function accountPassword(data) {
  if (typeof data.password !== 'string' || !data.password.trim() || data.password.length > 128) {
    throw new HttpError('Enter a password up to 128 characters.');
  }
  return data.password;
}
