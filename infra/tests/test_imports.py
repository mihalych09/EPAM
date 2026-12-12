import importlib
import sys
from pathlib import Path

import pytest

# Make infra/lambda importable, e.g. "import bookings"
LAMBDA_DIR = Path(__file__).resolve().parents[1] / "lambda"
sys.path.insert(0, str(LAMBDA_DIR))


@pytest.fixture(autouse=True)
def fake_env(monkeypatch):
    monkeypatch.setenv("AWS_DEFAULT_REGION", "eu-central-1")
    monkeypatch.setenv("BOOKINGS_TABLE", "test-bookings")
    monkeypatch.setenv("MENU_TABLE", "test-menu")
    monkeypatch.setenv("TABLE_NAME", "test-menu")


@pytest.mark.parametrize("module", ["bookings", "menu", "menu_admin"])
def test_module_imports(module):
    importlib.import_module(module)

@pytest.fixture(autouse=True)
def fake_env(monkeypatch):
    monkeypatch.setenv("AWS_DEFAULT_REGION", "eu-central-1")
    monkeypatch.setenv("BOOKINGS_TABLE", "test-bookings")
    monkeypatch.setenv("MENU_TABLE", "test-menu")