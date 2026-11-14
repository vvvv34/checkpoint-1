"""Disposable local server for UI checks; never writes to the demo store database."""
import sys
import tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import create_app

with tempfile.TemporaryDirectory(prefix='freshcart-ui-') as directory:
    app = create_app({'DATABASE': str(Path(directory) / 'ui.sqlite'), 'SECRET_KEY': 'ui-test-only', 'SEED_DEMO_PRODUCTS': True})
    app.run(host='127.0.0.1', port=5051, debug=False)
