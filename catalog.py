"""DummyJSON grocery catalog adapter. No credentials are needed."""
from decimal import Decimal
import requests

CATALOG_URL = 'https://dummyjson.com/products/category/groceries'
CATEGORY_MAP = {
    'Apple': ('Fresh fruits', '1 piece'), 'Strawberry': ('Fresh fruits', '250 g'),
    'Kiwi': ('Fresh fruits', '1 piece'), 'Lemon': ('Fresh fruits', '1 piece'),
    'Mulberry': ('Fresh fruits', '125 g'), 'Eggs': ('Dairy & eggs', '6 eggs'),
    'Milk': ('Dairy & eggs', '1 litre'), 'Ice Cream': ('Dairy & eggs', '1 tub'),
    'Beef Steak': ('Meat & seafood', '250 g'), 'Chicken Meat': ('Meat & seafood', '500 g'),
    'Fish Steak': ('Meat & seafood', '250 g'), 'Cucumber': ('Vegetables', '1 piece'),
    'Green Bell Pepper': ('Vegetables', '1 piece'), 'Green Chili Pepper': ('Vegetables', '100 g'),
    'Potatoes': ('Vegetables', '1 kg'), 'Red Onions': ('Vegetables', '500 g'),
    'Juice': ('Drinks', '1 bottle'), 'Soft Drinks': ('Drinks', '1 bottle'),
    'Water': ('Drinks', '1 bottle'), 'Cooking Oil': ('Pantry', '1 bottle'),
    'Honey Jar': ('Pantry', '1 jar'), 'Nescafe Coffee': ('Pantry', '1 jar'), 'Rice': ('Pantry', '1 bag'),
}


def normalize_product(item):
    if not isinstance(item, dict) or item.get('title') not in CATEGORY_MAP or item.get('category') != 'groceries':
        raise ValueError('Choose a supported grocery product from DummyJSON.')
    name = item['title']
    images = item.get('images')
    image = next((value for value in images if isinstance(value, str) and value.startswith('https://cdn.dummyjson.com/')), None) if isinstance(images, list) else None
    if not image:
        raise ValueError('The product has no usable API image.')
    amount = Decimal(str(item.get('price', 0)))
    if not amount.is_finite() or amount <= 0 or amount > 100000:
        raise ValueError('The API returned an invalid price.')
    price = int((amount * 100).quantize(Decimal('1')))
    category, unit = CATEGORY_MAP[name]
    return {'source_id': f'dummyjson:{int(item["id"])}', 'name': name,
            'category': category, 'unit': unit, 'image': image,
            'price_cents': price, 'stock': max(0, min(int(item.get('stock', 0)), 100000)),
            'description': str(item.get('description', ''))[:10000]}


def fetch_catalog():
    response = requests.get(CATALOG_URL, params={'limit': 0}, timeout=(8, 30))
    response.raise_for_status()
    payload = response.json()
    if not isinstance(payload, dict) or not isinstance(payload.get('products'), list):
        raise ValueError('The grocery API returned an invalid response.')
    products = [normalize_product(item) for item in payload['products']
                if isinstance(item, dict) and item.get('title') in CATEGORY_MAP]
    if not products:
        raise ValueError('The grocery API returned no usable grocery products.')
    return products


def fetch_product(item_id):
    response = requests.get(f'https://dummyjson.com/products/{item_id}', timeout=(8, 30))
    if response.status_code == 404:
        raise ValueError('That DummyJSON product ID does not exist.')
    response.raise_for_status()
    return normalize_product(response.json())


def sync_catalog(conn, products):
    """Import actual API fields. Existing selling prices and inventory remain under shop control."""
    created = updated = 0
    try:
        conn.execute('BEGIN IMMEDIATE')
        for p in products:
            existing = conn.execute('SELECT id FROM products WHERE source_id=?', (p['source_id'],)).fetchone()
            if existing:
                conn.execute('UPDATE products SET name=?,category=?,unit=?,image=?,description=?,source_price_cents=?,source_currency=? WHERE source_id=?',
                             (p['name'], p['category'], p['unit'], p['image'], p['description'], p['price_cents'], 'USD', p['source_id']))
                updated += 1
            else:
                conn.execute('INSERT INTO products(name,category,unit,image,price_cents,old_price_cents,stock,description,source_id,source_price_cents,source_currency) VALUES(?,?,?,?,?,0,?,?,?,?,?)',
                             (p['name'], p['category'], p['unit'], p['image'], p['price_cents'], p['stock'], p['description'], p['source_id'], p['price_cents'], 'USD'))
                created += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {'created': created, 'updated': updated, 'provider': 'DummyJSON', 'image_source': 'API images'}
