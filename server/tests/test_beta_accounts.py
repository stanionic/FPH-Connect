from app.config import settings
from app.db import SessionLocal
from app.main import seed

import pytest

from .conftest import login


@pytest.fixture()
def demo_client(client, monkeypatch):
    """Active le remplissage des comptes beta, désactivé par défaut dans conftest."""
    monkeypatch.setattr(settings, "seed_demo_accounts", True)
    with SessionLocal() as db:
        seed(db)
    return client


def test_demo_accounts_are_seeded_and_can_login(demo_client):
    admin = login(demo_client, "admin", "AdminFphConnect2026")
    me = demo_client.get("/api/v1/auth/me", headers=admin).json()
    assert me["role"] == "superadmin"
    assert me["must_change_password"] is False

    tester = login(demo_client, "crudtest2026@gmail.com", "TestCrud2026!")
    me = demo_client.get("/api/v1/auth/me", headers=tester).json()
    assert me["role"] == "public"


def test_demo_seed_is_idempotent(demo_client):
    with SessionLocal() as db:
        seed(db)
        seed(db)
    headers = login(demo_client, "admin", "AdminFphConnect2026")
    users = demo_client.get("/api/v1/users?limit=200", headers=headers).json()
    assert sum(u["username"] == "admin" for u in users) == 1
    assert sum(u["username"] == "crudtest" for u in users) == 1


def test_archived_demo_account_is_reactivated(demo_client):
    headers = login(demo_client, "admin", "AdminFphConnect2026")
    users = demo_client.get("/api/v1/users?limit=200", headers=headers).json()
    tester = next(u for u in users if u["username"] == "crudtest")
    archived = demo_client.delete(f"/api/v1/users/{tester['id']}", headers=headers)
    assert archived.status_code == 200
    assert archived.json()["is_active"] is False
    assert demo_client.post("/api/v1/auth/login",
                            json={"identifier": "crudtest", "password": "TestCrud2026!"}
                            ).status_code == 401
    with SessionLocal() as db:
        seed(db)
    login(demo_client, "crudtest", "TestCrud2026!")


def test_demo_seed_can_be_disabled(client, monkeypatch):
    monkeypatch.setattr(settings, "seed_demo_accounts", False)
    with SessionLocal() as db:
        seed(db)
    headers = login(client, "test-admin", "Root-Password-123")
    users = client.get("/api/v1/users?limit=200", headers=headers).json()
    assert all(u["username"] not in {"admin", "crudtest"} for u in users)
