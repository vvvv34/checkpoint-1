"""Small maintenance commands: python manage.py sync-catalog."""
import argparse
import sqlite3
from app import create_app
from catalog import fetch_catalog, sync_catalog

parser = argparse.ArgumentParser(description='FreshCart store maintenance')
parser.add_argument('command', choices=['sync-catalog'])
args = parser.parse_args()
app = create_app({'AUTO_IMPORT_CATALOG': False})
if args.command == 'sync-catalog':
    products = fetch_catalog()
    conn = sqlite3.connect(app.config['DATABASE'])
    try:
        result = sync_catalog(conn, products)
        print(f"Imported {result['created']} and refreshed {result['updated']} grocery products from {result['provider']}.")
        print('Product names, photos, descriptions, and source prices came from the API. Existing orders are preserved.')
    finally:
        conn.close()
