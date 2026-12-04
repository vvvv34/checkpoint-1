const storeKey = 'freshcart-store-v1';
const nextId = (rows) => rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
const categories = Object.keys(categoryEmoji);

function readStore() {
  const saved = localStorage.getItem(storeKey);
  if (saved) {
    let store;
    try { store = JSON.parse(saved); }
    catch { throw new HttpError('Saved store data is damaged. Your data has been kept; restore a valid backup before continuing.'); }
    if (!store || typeof store !== 'object' || !['products', 'users', 'orders', 'slots'].every(key => Array.isArray(store[key])) ||
        store.users.some(row => !row || !Number.isSafeInteger(row.id) || typeof row.email !== 'string' || typeof row.name !== 'string') ||
        store.products.some(row => !row || !Number.isSafeInteger(row.id) || typeof row.name !== 'string' || !Number.isInteger(row.price_cents) || row.price_cents < 0 || !Number.isInteger(row.stock) || row.stock < 0)) {
      throw new HttpError('Saved store data has an invalid structure. Your data has been kept; restore a valid backup.');
    }
    if (store.catalogVersion !== 2) {
      // Retain archived rows so existing orders can still return stock on cancellation.
      for (const product of store.products) {
        const seed = demoProducts[product.id - 1];
        if (
          seed &&
          product.name === seed[0] &&
          product.image === './assets/images/' + seed[3] + '.jpg'
        ) {
          product.active = false;
        }
      }
      for (const product of originalCatalog) {
        if (!store.products.some((row) => row.source_id && row.source_id === product.source_id)) {
          store.products.push({ ...product, id: nextId(store.products) });
        }
      }
      store.catalogVersion = 2;
      localStorage.setItem(storeKey, JSON.stringify(store));
    }
    return store;
  }
  return {
    catalogVersion: 2,
    userId: null,
    users: [{ id: 1, name: 'FreshCart Admin', email: 'admin@freshcart.local', role: 'admin' }],
    orders: [],
    slots: [],
    products: originalCatalog.map((product) => ({ ...product })),
  };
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
  user ? { id: user.id, name: user.name, email: user.email, role: user.role } : null;

async function localRequest(path, method, data) {
  if (path === '/api/catalog-sync' && method === 'POST') return syncSourceCatalog();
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

  if (path === '/api/session') {
    return {
      user: publicUser(user),
      categories,
      import_enabled: true,
      catalog_provider: 'DummyJSON',
    };
  }
  if (path === '/api/products')
    return { products: store.products.filter((product) => product.active) };
  if (path === '/api/delivery-slots') return { slots: slotsFor(store) };

  if (path === '/api/auth/logout') {
    store.userId = null;
    return save({});
  }
  if (path === '/api/auth/recovery-code') {
    requireUser();
    if (!(await matchesPassword(user, accountPassword(data)))) {
      throw new HttpError('Your current password is incorrect.', 401);
    }
    const code = crypto.randomUUID();
    user.salt ??= crypto.randomUUID();
    user.recovery = await credentialHash(code, user.salt);
    return save({ recovery_code: code });
  }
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
    return save({ user: publicUser(account), recovery_code: recoveryCode });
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
    return save(placeLocalOrder(store, user, data));
  }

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
        for (const item of order.items) {
          store.products.find((product) => product.id === item.product_id).stock += item.quantity;
        }
        order.status = 'Cancelled';
      } else {
        Object.assign(order, deliveryDetails(data));
      }
    }
    return save({ success: true });
  }

  const slotMatch = path.match(/^\/api\/admin\/delivery-slots\/(\d+)$/);
  if (slotMatch) {
    const slot = slotsFor(store).find((row) => row.id === Number(slotMatch[1]));
    if (!slot) throw new HttpError('Delivery slot not found.', 404);
    const capacity = integer(data.capacity, 'Capacity', slot.booked, 100);
    store.slots = store.slots.filter((row) => row.id !== slot.id);
    store.slots.push({ id: slot.id, capacity });
    return save({ success: true });
  }
  if (path === '/api/admin/summary') return localSummary(store);
  if (path === '/api/admin/import-preview')
    return { product: await fetchProduct(text(data, 'identifier', 2000)) };
  if (path === '/api/admin/catalog-sync') {
    let created = 0;
    let updated = 0;
    for (const product of await fetchCatalog()) {
      const existing = store.products.find((row) => row.source_id === product.source_id);
      const source = { source_price_cents: product.price_cents, source_currency: 'USD' };
      if (existing) {
        const { stock, price_cents, ...details } = product;
        Object.assign(existing, details, source);
        updated++;
      } else {
        store.products.push({
          ...product,
          ...source,
          id: nextId(store.products),
          active: true,
          old_price_cents: 0,
        });
        created++;
      }
    }
    return save({ created, updated });
  }

  const productMatch = path.match(/^\/api\/admin\/products(?:\/(\d+))?$/);
  if (productMatch) {
    const id = productMatch[1] ? Number(productMatch[1]) : nextId(store.products);
    const existing = store.products.find((row) => row.id === id && row.active);
    if (productMatch[1] && !existing) throw new HttpError('Product not found.', 404);
    if (method === 'DELETE') {
      existing.active = false;
    } else {
      const [
        name,
        category,
        unit,
        image,
        price_cents,
        old_price_cents,
        stock,
        description,
        source_id,
        source_price_cents,
        source_currency,
      ] = productValues(data, categories);
      if (
        source_id &&
        store.products.some((row) => row.active && row.id !== id && row.source_id === source_id)
      ) {
        throw new HttpError('This product is already imported.', 409);
      }
      const product = {
        id,
        name,
        category,
        unit,
        image,
        price_cents,
        old_price_cents,
        stock,
        description,
        source_id,
        source_price_cents,
        source_currency,
        active: true,
      };
      if (existing) Object.assign(existing, product);
      else store.products.push(product);
    }
    return save({ id, success: true });
  }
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
    const id = integer(item.product_id, 'Product ID', 1);
    const quantity = integer(item.quantity, 'Quantity', 1, 99);
    quantities.set(id, integer((quantities.get(id) ?? 0) + quantity, 'Quantity', 1, 99));
  }
  const items = Array.from(quantities, ([product_id, quantity]) => {
    const product = store.products.find((row) => row.id === product_id && row.active);
    if (!product || product.stock < quantity)
      throw new HttpError('An item is out of stock. Update your basket.', 409);
    // Chưa trừ kho: đợi kiểm tra đủ mọi dòng và tổng tiền.
    const { name, unit, image, price_cents } = product;
    return { product_id, quantity, name, unit, image, price_cents };
  });
  const subtotal_cents = items.reduce((sum, item) => sum + item.price_cents * item.quantity, 0);
  const delivery_cents = subtotal_cents >= FREE_DELIVERY_CENTS ? 0 : DELIVERY_FEE_CENTS;
  if (data.expected_total_cents !== undefined && data.expected_total_cents !== subtotal_cents + delivery_cents) {
    throw new HttpError('The total has changed. Review the updated basket before confirming again.', 409);
  }
  // Tất cả kiểm tra đã qua; đơn và stock được ghi cùng một object storage.
  for (const item of items) store.products.find(product => product.id === item.product_id).stock -= item.quantity;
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
    low_stock: store.products.filter((product) => product.active && product.stock < 10).length,
    bestsellers: [...products.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5),
    daily: [...daily.keys()]
      .sort()
      .slice(-7)
      .map((date) => ({ date, revenue_cents: daily.get(date) })),
  };
}

async function api(path, method = 'GET', data = {}) {
  if (path === '/api/chat') return requestChat(data);
  if (method !== 'GET' && navigator.locks) {
    return navigator.locks.request(storeKey, () => localRequest(path, method, data));
  }
  return localRequest(path, method, data);
}

async function reloadProducts() {
  state.products = (await api('/api/products')).products;
  reconcileCart();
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

// Không trim mật khẩu: ký tự người dùng nhập phải được so sánh nguyên vẹn.
function accountPassword(data) {
  if (typeof data.password !== 'string' || !data.password.trim() || data.password.length > 128) {
    throw new HttpError('Enter a password up to 128 characters.');
  }
  return data.password;
}
async function syncSourceCatalog() {
  const sourceProducts = await fetchCatalog();
  // Đọc store sau khi fetch xong để không ghi đè đơn vừa đặt trong lúc chờ mạng.
  const store = readStore();
  for (const source of sourceProducts) {
    const existing = store.products.find(product => product.source_id === source.source_id);
    if (existing) {
      // Giữ tên/giá/stock nội bộ và trạng thái quản trị; chỉ cập nhật dữ liệu nguồn.
      existing.source_price_cents = source.price_cents;
      existing.source_currency = 'USD';
      existing.source_name = source.name;
      existing.source_stock = source.stock;
      existing.image = source.image;
      existing.description = source.description;
    } else store.products.push({ ...source, id: nextId(store.products), active: true, old_price_cents: 0,
      source_price_cents: source.price_cents, source_currency: 'USD' });
  }
  localStorage.setItem(storeKey, JSON.stringify(store));
  return { count: sourceProducts.length };
}
