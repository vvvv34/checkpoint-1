import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import Mock, patch

from app import create_app


class FreshCartTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = str(Path(self.temp.name) / 'test.sqlite')
        self.app = create_app({'TESTING': True, 'DATABASE': self.path, 'SECRET_KEY': 'test-only', 'SEED_DEMO_PRODUCTS': True})
        self.client = self.app.test_client()
        self.csrf = self.client.get('/api/session').json['csrf']

    def tearDown(self):
        self.temp.cleanup()

    def post(self, path, data, client=None, csrf=None):
        return (client or self.client).post(path, json=data, headers={'X-CSRF-Token': csrf or self.csrf})

    def register(self, email='buyer@example.com', client=None):
        client = client or self.client
        csrf = client.get('/api/session').json['csrf']
        response = self.post('/api/auth/register', {'name': 'Test Buyer', 'email': email, 'password': 'BuyerPass123!'}, client, csrf)
        self.assertEqual(response.status_code, 201)
        if client is self.client:
            self.csrf = response.json['csrf']
        return response.json['csrf']

    def admin(self):
        response = self.post('/api/auth/login', {'email': 'admin@freshcart.local', 'password': 'FreshCart123!'})
        self.assertEqual(response.status_code, 200)
        self.csrf = response.json['csrf']

    def query(self, sql, params=()):
        conn = sqlite3.connect(self.path)
        try:
            conn.row_factory = sqlite3.Row
            result = conn.execute(sql, params).fetchall()
            conn.commit()
            return result
        finally:
            conn.close()

    def payload(self, **overrides):
        slot = self.client.get('/api/delivery-slots').json['slots'][0]
        data = {'name': 'Test Buyer', 'address': '10 Test Street, Test City', 'phone': '+84 900 123 456',
                'slot_id': slot['id'], 'substitution': 'refund', 'checkout_token': 'checkout-test-1',
                'items': [{'product_id': 1, 'quantity': 2}]}
        data.update(overrides)
        return data

    def test_seed_and_home_assets(self):
        self.assertEqual(self.client.get('/').status_code, 200)
        products = self.client.get('/api/products').json['products']
        self.assertEqual(len(products), 16)
        for product in products:
            response = self.client.get(product['image'])
            self.assertEqual(response.status_code, 200, product['name'])
            response.close()
        for path in ['/static/css/bootstrap.min.css', '/static/js/chart.umd.js', '/static/js/app.js']:
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            response.close()

    def test_csrf_and_admin_access(self):
        self.assertEqual(self.client.post('/api/auth/login', json={}).status_code, 403)
        self.assertEqual(self.client.get('/api/admin/orders').status_code, 401)
        self.register()
        self.assertEqual(self.client.get('/api/admin/orders').status_code, 403)
        self.assertEqual(self.post('/api/admin/products', {}).status_code, 403)

    def test_registration_never_accepts_admin_role(self):
        response = self.post('/api/auth/register', {'name': 'Buyer', 'email': 'buyer@example.com', 'password': 'BuyerPass123!', 'role': 'admin'})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json['user']['role'], 'customer')
        self.assertNotIn('password', response.json['user'])

    def test_checkout_uses_server_prices_and_updates_stock(self):
        self.register()
        original = self.query('SELECT price_cents, stock FROM products WHERE id=1')[0]
        data = self.payload()
        data['items'][0]['price_cents'] = 1
        data['total_cents'] = 1
        response = self.post('/api/orders', data)
        self.assertEqual(response.status_code, 201)
        order = self.client.get('/api/orders').json['orders'][0]
        self.assertEqual(order['subtotal_cents'], original['price_cents'] * 2)
        self.assertEqual(order['delivery_cents'], 399)
        self.assertEqual(order['total_cents'], original['price_cents'] * 2 + 399)
        self.assertEqual(self.query('SELECT stock FROM products WHERE id=1')[0]['stock'], original['stock'] - 2)
        self.assertNotIn('checkout_token', order)

    def test_free_delivery_and_idempotency(self):
        self.register()
        data = self.payload(items=[{'product_id': 1, 'quantity': 11}])
        original = self.query('SELECT stock FROM products WHERE id=1')[0]['stock']
        first = self.post('/api/orders', data)
        second = self.post('/api/orders', data)
        self.assertEqual(first.json['id'], second.json['id'])
        self.assertTrue(second.json['repeated'])
        self.assertEqual(len(self.query('SELECT id FROM orders')), 1)
        self.assertEqual(self.query('SELECT stock FROM products WHERE id=1')[0]['stock'], original - 11)
        self.assertEqual(self.client.get('/api/orders').json['orders'][0]['delivery_cents'], 0)

    def test_insufficient_stock_rolls_back_all_items(self):
        self.register()
        stock = self.query('SELECT stock FROM products WHERE id=1')[0]['stock']
        data = self.payload(items=[{'product_id': 1, 'quantity': 1}, {'product_id': 2, 'quantity': 99}])
        self.assertEqual(self.post('/api/orders', data).status_code, 409)
        self.assertEqual(self.query('SELECT stock FROM products WHERE id=1')[0]['stock'], stock)
        self.assertEqual(len(self.query('SELECT id FROM orders')), 0)

    def test_slot_capacity_and_past_dates(self):
        self.register()
        data = self.payload()
        self.query('UPDATE delivery_slots SET capacity=0 WHERE id=?', (data['slot_id'],))
        self.assertEqual(self.post('/api/orders', data).status_code, 409)
        self.query('UPDATE delivery_slots SET date="2000-01-01",capacity=8 WHERE id=?', (data['slot_id'],))
        self.assertEqual(self.post('/api/orders', data).status_code, 409)

    def test_invalid_quantities_and_empty_cart(self):
        self.register()
        for quantity in [-1, 0, True, 1.5, 100, '2']:
            self.assertEqual(self.post('/api/orders', self.payload(items=[{'product_id': 1, 'quantity': quantity}])).status_code, 400)
        self.assertEqual(self.post('/api/orders', self.payload(items=[])).status_code, 400)
        data = self.payload(items=[{'product_id': 1, 'quantity': 60}, {'product_id': 1, 'quantity': 60}])
        self.assertEqual(self.post('/api/orders', data).status_code, 400)

    def test_order_ownership_and_status_progression(self):
        self.register()
        order_id = self.post('/api/orders', self.payload()).json['id']
        other = self.app.test_client()
        self.register('other@example.com', other)
        self.assertEqual(other.get('/api/orders').json['orders'], [])
        self.admin()
        headers = {'X-CSRF-Token': self.csrf}
        self.assertEqual(self.client.patch(f'/api/admin/orders/{order_id}', json={'status': 'Delivered'}, headers=headers).status_code, 400)
        for status in ['Preparing', 'Out for delivery', 'Delivered']:
            self.assertEqual(self.client.patch(f'/api/admin/orders/{order_id}', json={'status': status}, headers=headers).status_code, 200)
        self.assertEqual(self.client.patch(f'/api/admin/orders/{order_id}', json={'status': 'Placed'}, headers=headers).status_code, 400)

    def test_product_edit_preserves_historical_order_price(self):
        self.register()
        self.post('/api/orders', self.payload())
        before = self.client.get('/api/orders').json['orders'][0]['items'][0]['price_cents']
        self.admin()
        p = self.client.get('/api/products').json['products'][0]
        data = {**p, 'price': '9.99', 'old_price': 0, 'stock': 20}
        self.assertEqual(self.client.patch(f'/api/admin/products/{p["id"]}', json=data, headers={'X-CSRF-Token': self.csrf}).status_code, 200)
        self.assertEqual(self.client.get('/api/admin/orders').json['orders'][0]['items'][0]['price_cents'], before)
        self.assertEqual(self.client.delete(f'/api/admin/products/{p["id"]}', headers={'X-CSRF-Token': self.csrf}).status_code, 200)
        self.assertNotIn(p['id'], [r['id'] for r in self.client.get('/api/products').json['products']])
        self.assertEqual(len(self.client.get('/api/admin/orders').json['orders'][0]['items']), 1)

    def test_product_prices_and_images_validated(self):
        self.admin()
        data = {'name': 'Test product', 'category': 'Pantry', 'unit': '1 pack', 'image': '/static/images/placeholder.svg', 'price': '1.99', 'stock': 5}
        for price in ['NaN', 'Infinity', '-1', '0', '1.001']:
            self.assertEqual(self.post('/api/admin/products', {**data, 'price': price}).status_code, 400)
        self.assertEqual(self.post('/api/admin/products', {**data, 'image': 'javascript:alert(1)'}).status_code, 400)
        self.assertEqual(self.post('/api/admin/products', data).status_code, 201)

    def test_import_invalid_source(self):
        self.admin()
        for identifier in ['https://example.com/16', 'https://dummyjson.com.evil.test/products/16', 'https://dummyjson.com/products/not-a-number', 'https://www.walmart.com/ip/123']:
            self.assertEqual(self.post('/api/admin/import-preview', {'identifier': identifier}).status_code, 400)

    @patch('catalog.requests.get')
    def test_import_preview_and_failure_handling(self, mock_get):
        self.admin()
        response = Mock(status_code=200)
        response.json.return_value = {'id': 16, 'title': 'Apple', 'category': 'groceries', 'price': 3.99, 'stock': 20, 'images': ['https://cdn.dummyjson.com/product-images/groceries/apple/1.webp'], 'description': 'Fresh apples'}
        mock_get.return_value = response
        result = self.post('/api/admin/import-preview', {'identifier': 'https://dummyjson.com/products/16'})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json['product']['description'], 'Fresh apples')
        self.assertEqual(result.json['product']['stock'], 20)
        self.assertEqual(result.json['product']['source_id'], 'dummyjson:16')
        self.assertEqual(mock_get.call_args.args[0], 'https://dummyjson.com/products/16')
        response.status_code = 404
        self.assertEqual(self.post('/api/admin/import-preview', {'identifier': '999999'}).status_code, 400)

    def test_auth_errors_and_relogin(self):
        self.register()
        duplicate = self.post('/api/auth/register', {'name': 'Buyer', 'email': 'buyer@example.com', 'password': 'BuyerPass123!'})
        self.assertEqual(duplicate.status_code, 409)
        logout = self.post('/api/auth/logout', {})
        self.csrf = logout.json['csrf']
        wrong = self.post('/api/auth/login', {'email': 'buyer@example.com', 'password': 'incorrect'})
        self.assertEqual(wrong.status_code, 401)
        correct = self.post('/api/auth/login', {'email': 'buyer@example.com', 'password': 'BuyerPass123!'})
        self.assertEqual(correct.status_code, 200)
        self.assertEqual(correct.json['user']['email'], 'buyer@example.com')

    @patch('catalog.requests.get')
    def test_import_save_keeps_provider_image(self, mock_get):
        self.admin()
        image_url = 'https://cdn.dummyjson.com/product-images/groceries/apple/1.webp'
        response = Mock(status_code=200)
        response.json.return_value = {'id': 16, 'title': 'Apple', 'category': 'groceries', 'price': 3.99, 'stock': 20, 'images': [image_url], 'description': 'Fresh apples'}
        mock_get.return_value = response
        preview = self.post('/api/admin/import-preview', {'identifier': '16'}).json['product']
        saved = self.post('/api/admin/products', {**preview, 'price': '4.99', 'stock': 12})
        self.assertEqual(saved.status_code, 201)
        product = next(p for p in self.client.get('/api/products').json['products'] if p['id'] == saved.json['id'])
        self.assertEqual(product['image'], image_url)
        self.assertEqual(product['source_price_cents'], 399)
        self.assertEqual(product['price_cents'], 499)
        self.assertEqual(product['source_id'], 'dummyjson:16')
        self.assertEqual(self.post('/api/admin/products', {**preview, 'price': '4.99', 'stock': 12}).status_code, 409)

    @patch('catalog.requests.get')
    def test_catalog_sync_preserves_inventory_and_price(self, mock_get):
        self.admin()
        response = Mock(status_code=200)
        response.json.return_value = {'products': [{'id': 16, 'title': 'Apple', 'category': 'groceries', 'price': 3.99, 'stock': 20, 'images': ['https://cdn.dummyjson.com/product-images/groceries/apple/1.webp'], 'description': 'Fresh apples'}]}
        mock_get.return_value = response
        first = self.post('/api/admin/catalog-sync', {})
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json['created'], 1)
        self.query("UPDATE products SET price_cents=499,stock=7 WHERE source_id='dummyjson:16'")
        second = self.post('/api/admin/catalog-sync', {})
        self.assertEqual(second.json['created'], 0)
        self.assertEqual(second.json['updated'], 1)
        rows = self.query("SELECT * FROM products WHERE source_id='dummyjson:16'")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['price_cents'], 499)
        self.assertEqual(rows[0]['stock'], 7)
        response.json.return_value = {'products': []}
        self.assertEqual(self.post('/api/admin/catalog-sync', {}).status_code, 502)
        self.assertEqual(self.query("SELECT stock FROM products WHERE source_id='dummyjson:16'")[0]['stock'], 7)

    def test_default_store_has_no_mock_catalog(self):
        path = str(Path(self.temp.name) / 'empty.sqlite')
        app = create_app({'TESTING': True, 'DATABASE': path, 'SECRET_KEY': 'test-empty'})
        client = app.test_client()
        self.assertEqual(client.get('/api/products').json['products'], [])

    def test_capacity_cannot_drop_below_bookings(self):
        self.register()
        data = self.payload()
        self.post('/api/orders', data)
        self.admin()
        response = self.client.patch(f'/api/admin/delivery-slots/{data["slot_id"]}', json={'capacity': 0}, headers={'X-CSRF-Token': self.csrf})
        self.assertEqual(response.status_code, 400)

    def test_concurrent_buyers_cannot_oversell(self):
        first = self.app.test_client()
        second = self.app.test_client()
        first_csrf = self.register('first@example.com', first)
        second_csrf = self.register('second@example.com', second)
        self.query('UPDATE products SET stock=1 WHERE id=1')
        data = self.payload(items=[{'product_id': 1, 'quantity': 1}])
        def order(pair):
            client, csrf = pair
            return self.post('/api/orders', data, client, csrf).status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(order, [(first, first_csrf), (second, second_csrf)]))
        self.assertEqual(sorted(statuses), [201, 409])
        self.assertEqual(self.query('SELECT stock FROM products WHERE id=1')[0]['stock'], 0)
        self.assertEqual(len(self.query('SELECT id FROM orders')), 1)


if __name__ == '__main__':
    unittest.main()
