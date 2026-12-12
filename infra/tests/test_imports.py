import importlib
import os
import sys
from pathlib import Path

import pytest

# Set fake values BEFORE any Lambda module is imported.
os.environ.setdefault("AWS_DEFAULT_REGION", "eu-central-1")
os.environ.setdefault("BOOKINGS_TABLE", "test-bookings")
os.environ.setdefault("MENU_TABLE", "test-menu")
os.environ.setdefault("TABLE_NAME", "test-menu")

# Make infra/lambda importable, e.g. "import bookings"
LAMBDA_DIR = Path(__file__).resolve().parents[1] / "lambda"
sys.path.insert(0, str(LAMBDA_DIR))


@pytest.mark.parametrize("module", ["bookings", "menu", "menu_admin"])
def test_module_imports(module):
    importlib.import_module(module)