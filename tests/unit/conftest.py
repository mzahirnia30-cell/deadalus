from pathlib import Path

import pytest


@pytest.fixture
def contract_fixtures() -> Path:
    return Path(__file__).resolve().parents[1] / "fixtures" / "contracts"
