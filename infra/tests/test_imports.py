import importlib
import sys
from pathlib import Path

import pytest

# Make infra/lambda importable, e.g. "import bookings"
LAMBDA_DIR = Path(__file__).resolve().parents[1] / "lambda"
sys.path.insert(0, str(LAMBDA_DIR))


@pytest.fixture(autouse=True)
def fake_env(monkeypatch):
    # Lambda code often reads environment variables at import time.
    # Fake values let the import succeed without real AWS access.
    monkeypatch.setenv("AWS_DEFAULT_REGION", "eu-central-1")
    monkeypatch.setenv("TABLE_NAME", "test-table")


@pytest.mark.parametrize("module", ["bookings", "menu", "menu_admin"])
def test_module_imports(module):
    importlib.import_module(module)