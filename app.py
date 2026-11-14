import os
import re
import secrets
import sqlite3
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from functools import wraps
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import requests
from dotenv import load_dotenv
from catalog import fetch_catalog, fetch_product, sync_catalog
from flask import Flask, g, jsonify, render_template, request, session
from werkzeug.security import check_password_hash, generate_password_hash

BASE = Path(__file__).resolve().parent
load_dotenv(BASE / '.env')
TZ = ZoneInfo('Asia/Ho_Chi_Minh')
CATEGORIES = ['Vegetables', 'Fresh fruits', 'Dairy & eggs', 'Meat & seafood', 'Bakery', 'Pantry', 'Drinks', 'Snacks']
STATUSES = ['Placed', 'Preparing', 'Out for delivery', 'Delivered']


def create_app(test_config=None):
    app = Flask(__name__)
    app.config.update(SECRET_KEY=os.getenv('SECRET_KEY') or secrets.token_hex(32),
                      DATABASE=str(BASE / 'instance' / 'freshcart.sqlite'),
                      SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE='Lax',
                      SESSION_COOKIE_SECURE=os.getenv('COOKIE_SECURE', 'false').lower() == 'true',
                      MAX_CONTENT_LENGTH=1_000_000,
                      AUTO_IMPORT_CATALOG=True, SEED_DEMO_PRODUCTS=False)
    if test_config:
        app.config.update(test_config)
    Path(app.config['DATABASE']).parent.mkdir(parents=True, exist_ok=True)

    def db():
        if 'db' not in g:
            g.db = sqlite3.connect(app.config['DATABASE'], timeout=15)
            g.db.row_factory = sqlite3.Row
            g.db.execute('PRAGMA foreign_keys=ON')
        return g.db

    @app.teardown_appcontext
    def close_db(error=None):
        conn = g.pop('db', None)
        if conn is not None:
            conn.close()

    def fail(message, status=400):
        return jsonify(error=message), status

    def body():
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            raise ValueError('Please send a JSON object.')
        return data

    def required_text(data, key, max_length=200):
        value = data.get(key)
        if not isinstance(value, str) or not value.strip() or len(value.strip()) > max_length:
            raise ValueError(f'Please enter a valid {key.replace("_", " ")} (up to {max_length} characters).')
        return value.strip()

    def integer(value, label, minimum=0, maximum=100000):
        if isinstance(value, bool) or not isinstance(value, int) or not minimum <= value <= maximum:
            raise ValueError(f'{label} must be a whole number between {minimum} and {maximum}.')
        return value

    def cents(value, label='Price'):
        try:
            amount = Decimal(str(value))
            if not amount.is_finite() or amount < 0 or amount > 100000 or amount.as_tuple().exponent < -2:
                raise ValueError()
            return int(amount * 100)
        except (InvalidOperation, TypeError, ValueError):
            raise ValueError(f'{label} must be a positive amount with at most two decimal places.')

    def user():
        if session.get('user_id'):
            row = db().execute('SELECT id,name,email,role FROM users WHERE id=?', (session['user_id'],)).fetchone()
            return dict(row) if row else None
        return None

    def auth(admin=False):
        def decorate(fn):
            @wraps(fn)
            def inner(*args, **kwargs):
                current = user()
                if not current:
                    return fail('Please sign in to continue.', 401)
                if admin and current['role'] != 'admin':
                    return fail('Administrator access is required.', 403)
                return fn(*args, **kwargs)
            return inner
        return decorate

    @app.before_request
    def csrf():
        if request.path.startswith('/api/') and request.method in ('POST', 'PATCH', 'DELETE', 'PUT'):
            expected = session.get('csrf')
            if not expected or not secrets.compare_digest(expected, request.headers.get('X-CSRF-Token', '')):
                return fail('Your session expired. Refresh the page and try again.', 403)

    @app.errorhandler(ValueError)
    def validation_error(error):
        return fail(str(error))

    @app.errorhandler(413)
    def too_large(error):
        return fail('The request is too large.', 413)

    @app.errorhandler(404)
    def missing(error):
        if request.path.startswith('/api/'):
            return fail('That item could not be found.', 404)
        if request.path.startswith('/static/'):
            return 'Asset not found', 404
        return render_template('index.html'), 404

    @app.after_request
    def headers(response):
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['X-Frame-Options'] = 'SAMEORIGIN'
        response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
        if request.path.startswith('/api/') or request.path == '/':
            response.headers['Cache-Control'] = 'no-store'
        return response

    @app.get('/')
    def index():
        return render_template('index.html')

    @app.get('/api/session')
    def get_session():
        session.setdefault('csrf', secrets.token_hex(32))
        return jsonify(user=user(), csrf=session['csrf'], categories=CATEGORIES,
                       import_enabled=True, catalog_provider='DummyJSON')

    @app.post('/api/auth/register')
    def register():
        data = body()
        name = required_text(data, 'name', 80)
        email = required_text(data, 'email', 254).lower()
        password = required_text(data, 'password', 128)
        if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email):
            raise ValueError('Please enter a valid email address.')
        if len(password) < 8:
            raise ValueError('Choose a password with at least 8 characters.')
        try:
            cursor = db().execute('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)',
                                  (name, email, generate_password_hash(password), 'customer'))
            db().commit()
        except sqlite3.IntegrityError:
            return fail('An account with that email already exists.', 409)
        session.clear()
        session.update(user_id=cursor.lastrowid, csrf=secrets.token_hex(32))
        return jsonify(user=user(), csrf=session['csrf']), 201

    @app.post('/api/auth/login')
    def login():
        data = body()
        email = required_text(data, 'email', 254).lower()
        password = required_text(data, 'password', 128)
        row = db().execute('SELECT * FROM users WHERE email=?', (email,)).fetchone()
        if not row or not check_password_hash(row['password'], password):
            return fail('Email or password is incorrect.', 401)
        session.clear()
        session.update(user_id=row['id'], csrf=secrets.token_hex(32))
        return jsonify(user=user(), csrf=session['csrf'])

    @app.post('/api/auth/logout')
    def logout():
        session.clear()
        session['csrf'] = secrets.token_hex(32)
        return jsonify(csrf=session['csrf'])

    @app.get('/api/products')
    def products():
        rows = db().execute('SELECT * FROM products WHERE active=1 ORDER BY id').fetchall()
        return jsonify(products=[dict(r) for r in rows])

    def product_values(data):
        name = required_text(data, 'name', 180)
        category = required_text(data, 'category', 40)
        if category not in CATEGORIES:
            raise ValueError('Choose a valid category.')
        unit = required_text(data, 'unit', 50)
        image = required_text(data, 'image', 2000)
        if not (image.startswith('/static/images/') or (urlparse(image).scheme == 'https' and urlparse(image).netloc)):
            raise ValueError('Use an HTTPS image URL.')
        price = cents(data.get('price'))
        if price == 0:
            raise ValueError('Price must be greater than zero.')
        old = cents(data.get('old_price') or 0, 'Original price')
        stock = integer(data.get('stock'), 'Stock', 0, 100000)
        description = data.get('description', '')
        if not isinstance(description, str) or len(description) > 10000:
            raise ValueError('Description must be text up to 10000 characters.')
        source_id = str(data.get('source_id', ''))[:30]
        source_price = data.get('source_price')
        if source_price is not None:
            source_price = cents(source_price, 'Source price')
        source_currency = str(data.get('source_currency', ''))[:10]
        return (name, category, unit, image, price, old, stock, description.strip(), source_id, source_price, source_currency)

    @app.post('/api/admin/products')
    @auth(admin=True)
    def create_product():
        values = product_values(body())
        if values[8] and db().execute('SELECT id FROM products WHERE source_id=? AND active=1', (values[8],)).fetchone():
            return fail('This API product is already imported. Edit the existing product instead.', 409)
        cursor = db().execute('INSERT INTO products(name,category,unit,image,price_cents,old_price_cents,stock,description,source_id,source_price_cents,source_currency) VALUES(?,?,?,?,?,?,?,?,?,?,?)', values)
        db().commit()
        return jsonify(id=cursor.lastrowid), 201

    @app.patch('/api/admin/products/<int:product_id>')
    @auth(admin=True)
    def edit_product(product_id):
        if not db().execute('SELECT id FROM products WHERE id=? AND active=1', (product_id,)).fetchone():
            return fail('Product not found.', 404)
        values = product_values(body())
        db().execute('UPDATE products SET name=?,category=?,unit=?,image=?,price_cents=?,old_price_cents=?,stock=?,description=?,source_id=?,source_price_cents=?,source_currency=? WHERE id=?', (*values, product_id))
        db().commit()
        return jsonify(success=True)

    @app.delete('/api/admin/products/<int:product_id>')
    @auth(admin=True)
    def archive_product(product_id):
        cursor = db().execute('UPDATE products SET active=0 WHERE id=? AND active=1', (product_id,))
        db().commit()
        if not cursor.rowcount:
            return fail('Product not found.', 404)
        return jsonify(success=True)

    @app.post('/api/admin/catalog-sync')
    @auth(admin=True)
    def sync_free_catalog():
        try:
            return jsonify(**sync_catalog(db(), fetch_catalog()))
        except (requests.RequestException, ValueError, TypeError, KeyError, InvalidOperation):
            return fail('DummyJSON is unavailable or returned invalid grocery data. Your saved catalog is unchanged. Please try again.', 502)

    @app.post('/api/admin/import-preview')
    @auth(admin=True)
    def import_preview():
        value = required_text(body(), 'identifier', 2000)
        if value.isdigit():
            item_id = value
        else:
            parsed = urlparse(value)
            if parsed.scheme != 'https' or parsed.hostname != 'dummyjson.com' or not re.fullmatch(r'/products/\d+/?', parsed.path):
                raise ValueError('Enter a numeric DummyJSON product ID or https://dummyjson.com/products/ID.')
            item_id = parsed.path.rstrip('/').split('/')[-1]
        if not re.fullmatch(r'\d{1,8}', item_id):
            raise ValueError('Enter a valid numeric product ID.')
        try:
            product = fetch_product(item_id)
            product.update(source_price=product['price_cents'] / 100, source_currency='USD')
            return jsonify(product=product)
        except ValueError as error:
            return fail(str(error))
        except (requests.RequestException, TypeError, KeyError, InvalidOperation):
            return fail('DummyJSON is currently unavailable. Please try again later.', 502)

    def ensure_slots():
        now = datetime.now(TZ)
        for offset in range(1, 8):
            date = (now + timedelta(days=offset)).date().isoformat()
            for time in ('09:00–12:00', '12:00–15:00', '15:00–18:00'):
                db().execute('INSERT OR IGNORE INTO delivery_slots(date,time,capacity) VALUES(?,?,8)', (date, time))
        db().commit()

    @app.get('/api/delivery-slots')
    def delivery_slots():
        ensure_slots()
        rows = db().execute('SELECT s.*, (SELECT COUNT(*) FROM orders o WHERE o.slot_id=s.id) AS booked FROM delivery_slots s WHERE date>? ORDER BY date,id', (datetime.now(TZ).date().isoformat(),)).fetchall()
        return jsonify(slots=[dict(r) for r in rows])

    @app.patch('/api/admin/delivery-slots/<int:slot_id>')
    @auth(admin=True)
    def update_slot(slot_id):
        capacity = integer(body().get('capacity'), 'Capacity', 0, 100)
        conn = db()
        conn.execute('BEGIN IMMEDIATE')
        row = conn.execute('SELECT id FROM delivery_slots WHERE id=?', (slot_id,)).fetchone()
        booked = conn.execute('SELECT COUNT(*) FROM orders WHERE slot_id=?', (slot_id,)).fetchone()[0]
        if not row or capacity < booked:
            conn.rollback()
            return fail('Capacity cannot be lower than existing bookings, and the slot must exist.')
        conn.execute('UPDATE delivery_slots SET capacity=? WHERE id=?', (capacity, slot_id))
        conn.commit()
        return jsonify(success=True)

    @app.post('/api/orders')
    @auth()
    def checkout():
        data = body()
        address = required_text(data, 'address', 500)
        phone = required_text(data, 'phone', 30)
        if not re.fullmatch(r'[+\d\s().-]{7,30}', phone):
            raise ValueError('Please enter a valid phone number.')
        name = required_text(data, 'name', 80)
        token = required_text(data, 'checkout_token', 100)
        slot_id = integer(data.get('slot_id'), 'Delivery slot', 1)
        substitution = data.get('substitution', 'refund')
        if substitution not in ('refund', 'replace'):
            raise ValueError('Choose a valid substitution preference.')
        items = data.get('items')
        if not isinstance(items, list) or not 1 <= len(items) <= 100:
            raise ValueError('Your cart must contain between 1 and 100 different products.')
        quantities = {}
        for item in items:
            if not isinstance(item, dict):
                raise ValueError('Invalid cart item.')
            product_id = integer(item.get('product_id'), 'Product ID', 1)
            quantity = integer(item.get('quantity'), 'Quantity', 1, 99)
            quantities[product_id] = quantities.get(product_id, 0) + quantity
            if quantities[product_id] > 99:
                raise ValueError('You can order at most 99 of each product.')
        conn = db()
        try:
            conn.execute('BEGIN IMMEDIATE')
            existing = conn.execute('SELECT id FROM orders WHERE user_id=? AND checkout_token=?', (session['user_id'], token)).fetchone()
            if existing:
                conn.rollback()
                return jsonify(id=existing['id'], repeated=True)
            slot = conn.execute('SELECT * FROM delivery_slots WHERE id=?', (slot_id,)).fetchone()
            booked = conn.execute('SELECT COUNT(*) FROM orders WHERE slot_id=?', (slot_id,)).fetchone()[0]
            if not slot or slot['date'] <= datetime.now(TZ).date().isoformat() or booked >= slot['capacity']:
                conn.rollback()
                return fail('That delivery slot is unavailable. Please choose another.', 409)
            lines = []
            subtotal = 0
            for product_id, quantity in quantities.items():
                product = conn.execute('SELECT * FROM products WHERE id=? AND active=1', (product_id,)).fetchone()
                if not product or product['stock'] < quantity:
                    conn.rollback()
                    return fail(f'{product["name"] if product else "A product"} is no longer available in that quantity. Please update your cart.', 409)
                subtotal += product['price_cents'] * quantity
                lines.append((product, quantity))
            delivery = 0 if subtotal >= 3500 else 399
            cursor = conn.execute('INSERT INTO orders(user_id,name,address,phone,slot_id,substitution,subtotal_cents,delivery_cents,total_cents,status,checkout_token,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
                                  (session['user_id'], name, address, phone, slot_id, substitution, subtotal, delivery, subtotal + delivery, 'Placed', token, datetime.now(TZ).isoformat()))
            order_id = cursor.lastrowid
            for product, quantity in lines:
                conn.execute('INSERT INTO order_items(order_id,product_id,name,unit,image,price_cents,quantity) VALUES(?,?,?,?,?,?,?)',
                             (order_id, product['id'], product['name'], product['unit'], product['image'], product['price_cents'], quantity))
                conn.execute('UPDATE products SET stock=stock-? WHERE id=?', (quantity, product['id']))
            conn.commit()
            return jsonify(id=order_id), 201
        except Exception:
            conn.rollback()
            raise

    def order_list(admin=False):
        sql = 'SELECT o.*,s.date AS delivery_date,s.time AS delivery_time,u.email FROM orders o JOIN delivery_slots s ON s.id=o.slot_id JOIN users u ON u.id=o.user_id'
        params = ()
        if not admin:
            sql += ' WHERE o.user_id=?'
            params = (session['user_id'],)
        rows = db().execute(sql + ' ORDER BY o.id DESC', params).fetchall()
        orders = []
        for row in rows:
            order = dict(row)
            order.pop('checkout_token', None)
            order['items'] = [dict(r) for r in db().execute('SELECT * FROM order_items WHERE order_id=?', (row['id'],)).fetchall()]
            orders.append(order)
        return orders

    @app.get('/api/orders')
    @auth()
    def my_orders():
        return jsonify(orders=order_list())

    @app.get('/api/admin/orders')
    @auth(admin=True)
    def admin_orders():
        return jsonify(orders=order_list(True))

    @app.patch('/api/admin/orders/<int:order_id>')
    @auth(admin=True)
    def order_status(order_id):
        status = body().get('status')
        row = db().execute('SELECT status FROM orders WHERE id=?', (order_id,)).fetchone()
        if not row:
            return fail('Order not found.', 404)
        current = STATUSES.index(row['status'])
        if current == len(STATUSES) - 1 or status != STATUSES[current + 1]:
            raise ValueError('Orders must progress one step at a time.')
        cursor = db().execute('UPDATE orders SET status=? WHERE id=? AND status=?', (status, order_id, row['status']))
        db().commit()
        if not cursor.rowcount:
            return fail('The order was updated elsewhere. Refresh and try again.', 409)
        return jsonify(success=True)

    @app.get('/api/admin/summary')
    @auth(admin=True)
    def summary():
        totals = dict(db().execute('SELECT COUNT(*) AS orders,COALESCE(SUM(total_cents),0) AS revenue_cents,COALESCE(SUM(CASE WHEN status != \'Delivered\' THEN 1 ELSE 0 END),0) AS pending FROM orders').fetchone())
        totals['low_stock'] = db().execute('SELECT COUNT(*) FROM products WHERE active=1 AND stock<10').fetchone()[0]
        best = db().execute('SELECT name,SUM(quantity) AS quantity,SUM(price_cents*quantity) AS revenue_cents FROM order_items GROUP BY product_id,name ORDER BY quantity DESC LIMIT 5').fetchall()
        daily = db().execute('SELECT substr(created_at,1,10) AS date,SUM(total_cents) AS revenue_cents FROM orders GROUP BY date ORDER BY date DESC LIMIT 7').fetchall()
        return jsonify(**totals, bestsellers=[dict(r) for r in best], daily=[dict(r) for r in reversed(daily)])

    with app.app_context():
        init_db(db(), seed_demo=app.config['SEED_DEMO_PRODUCTS'])
        if app.config['AUTO_IMPORT_CATALOG'] and not app.config.get('TESTING') and not db().execute('SELECT id FROM products WHERE active=1 LIMIT 1').fetchone():
            try:
                sync_catalog(db(), fetch_catalog())
            except (requests.RequestException, ValueError, TypeError, KeyError, InvalidOperation):
                app.logger.warning('Initial DummyJSON import unavailable; use Dashboard > Import products to retry.')
    return app


def init_db(conn, seed_demo=False):
    conn.executescript('''
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('admin','customer')));
    CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY,name TEXT NOT NULL,category TEXT NOT NULL,unit TEXT NOT NULL,image TEXT NOT NULL,price_cents INTEGER NOT NULL CHECK(price_cents>0),old_price_cents INTEGER NOT NULL DEFAULT 0,stock INTEGER NOT NULL CHECK(stock>=0),description TEXT NOT NULL DEFAULT '',source_id TEXT DEFAULT '',source_price_cents INTEGER,source_currency TEXT DEFAULT '',active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS delivery_slots(id INTEGER PRIMARY KEY,date TEXT NOT NULL,time TEXT NOT NULL,capacity INTEGER NOT NULL CHECK(capacity>=0),UNIQUE(date,time));
    CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),name TEXT NOT NULL,address TEXT NOT NULL,phone TEXT NOT NULL,slot_id INTEGER NOT NULL REFERENCES delivery_slots(id),substitution TEXT NOT NULL,subtotal_cents INTEGER NOT NULL,delivery_cents INTEGER NOT NULL,total_cents INTEGER NOT NULL,status TEXT NOT NULL,checkout_token TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(user_id,checkout_token));
    CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id),product_id INTEGER NOT NULL REFERENCES products(id),name TEXT NOT NULL,unit TEXT NOT NULL,image TEXT NOT NULL,price_cents INTEGER NOT NULL,quantity INTEGER NOT NULL CHECK(quantity>0));
    CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id);
    CREATE INDEX IF NOT EXISTS orders_slot ON orders(slot_id);
    ''')
    if not conn.execute('SELECT id FROM users WHERE role="admin"').fetchone():
        conn.execute('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)', ('FreshCart Admin', os.getenv('ADMIN_EMAIL', 'admin@freshcart.local').lower(), generate_password_hash(os.getenv('ADMIN_PASSWORD', 'FreshCart123!')), 'admin'))
    if seed_demo and not conn.execute('SELECT id FROM products LIMIT 1').fetchone():
        seeds = [
            ('Organic Hass Avocados','Fresh fruits','2 pieces','avocado',349,449,32,'Rich, creamy avocados. Perfect on toast, in salads, or blended into your favorite dip.'),
            ('Fresh Strawberries','Fresh fruits','250 g','strawberry',399,499,24,'Sweet, juicy strawberries. Rinse before enjoying. Keep refrigerated for lasting freshness.'),
            ('Vine-Ripened Tomatoes','Vegetables','500 g','tomato',249,299,40,'Bright, flavorful tomatoes for everyday salads, sauces, and sandwiches.'),
            ('Organic Bananas','Fresh fruits','1 bunch · approx. 1 kg','banana',199,249,55,'A naturally sweet everyday staple, ideal for breakfast, snacks, and smoothies.'),
            ('Farm Fresh Brown Eggs','Dairy & eggs','6 eggs','eggs',329,399,18,'A half-dozen fresh brown eggs. Store refrigerated and cook thoroughly.'),
            ('Fresh Broccoli','Vegetables','1 head · approx. 400 g','broccoli',229,0,28,'Crisp green broccoli, delicious roasted, steamed, or added to your favorite stir-fry.'),
            ('Whole Fresh Milk','Dairy & eggs','1 litre','milk',289,329,20,'Smooth whole milk for your morning coffee, cereal, and baking. Keep refrigerated.'),
            ('Artisan Sourdough','Bakery','1 loaf · 500 g','bread',459,549,9,'A golden crust and soft, tangy center. Baked for everyday toast and sandwiches.'),
            ('Sweet Red Apples','Fresh fruits','4 pieces','apple',379,449,36,'Crisp red apples with a naturally sweet finish. A lunchbox favorite.'),
            ('Fresh Atlantic Salmon','Meat & seafood','250 g','salmon',899,999,8,'A portion of fresh salmon for easy weeknight meals. Keep refrigerated and cook thoroughly.'),
            ('Baby Carrots','Vegetables','500 g','carrot',189,249,25,'Crunchy carrots for roasting, snacking, and simple home-cooked meals.'),
            ('Fresh Orange Juice','Drinks','1 litre','orange',449,549,16,'Bright, refreshing orange juice. Shake well and serve chilled.'),
            ('Rolled Oats','Pantry','500 g','oats',299,0,30,'A breakfast essential for warm porridge, overnight oats, and homemade granola.'),
            ('Roasted Almonds','Snacks','200 g','almond',549,649,12,'Crunchy roasted almonds. Enjoy as a snack or sprinkle over breakfast bowls. Contains nuts.'),
            ('Fresh Blueberries','Fresh fruits','125 g','blueberry',429,499,15,'Little bursts of sweetness for pancakes, yogurt, or a fresh fruit bowl.'),
            ('Garden Lettuce','Vegetables','1 head','lettuce',149,199,22,'Fresh leafy lettuce for crisp salads and loaded sandwiches.'),
        ]
        for name, category, unit, image, price, old, stock, desc in seeds:
            conn.execute('INSERT INTO products(name,category,unit,image,price_cents,old_price_cents,stock,description) VALUES(?,?,?,?,?,?,?,?)',
                         (name, category, unit, f'/static/images/{image}.jpg', price, old, stock, desc))
    if not seed_demo:
        sample_names = ['Organic Hass Avocados','Fresh Strawberries','Vine-Ripened Tomatoes','Organic Bananas','Farm Fresh Brown Eggs','Fresh Broccoli','Whole Fresh Milk','Artisan Sourdough','Sweet Red Apples','Fresh Atlantic Salmon','Baby Carrots','Fresh Orange Juice','Rolled Oats','Roasted Almonds','Fresh Blueberries','Garden Lettuce']
        placeholders = ','.join('?' for _ in sample_names)
        conn.execute(f"UPDATE products SET active=0 WHERE source_id='' AND image LIKE '/static/images/%.jpg' AND id BETWEEN 1 AND 16 AND name IN ({placeholders})", sample_names)
    conn.commit()


if __name__ == '__main__':
    create_app().run(host='127.0.0.1', port=int(os.getenv('PORT', '5050')), debug=False)
