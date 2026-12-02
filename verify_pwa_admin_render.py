"""Vérification de bout en bout : PWA rend le contenu DB avec le compte admin."""
import os
import sys

# Forcer la base dev pour ce test
os.environ["FPH_DATABASE_URL"] = "sqlite:///./server/fph_dev.db"
os.environ["FPH_BOOTSTRAP_ADMIN_USERNAME"] = "Admin"
os.environ["FPH_BOOTSTRAP_ADMIN_PASSWORD"] = "AdminFphConnect2026"
os.environ["FPH_BOOTSTRAP_FORCE_CHANGE"] = "0"
os.environ["FPH_ENV"] = "dev"

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "server"))
sys.path.insert(0, os.path.dirname(__file__))

from fastapi.testclient import TestClient
from app.main import app, seed
from app.db import Base, SessionLocal, engine
from pwa.app import create_app as create_pwa_app
from unittest.mock import patch
from urllib.parse import urlsplit

# (Re)créer les tables et re-seeder depuis la base dev existante
Base.metadata.create_all(engine)
with SessionLocal() as db:
    seed(db)


class APIResponse:
    def __init__(self, response):
        self.status = response.status_code
        self.payload = response.content

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return None

    def read(self):
        return self.payload


def _pwa_client_to_api(api_client):
    def send(request, timeout):
        url = urlsplit(request.full_url)
        path = url.path + (f"?{url.query}" if url.query else "")
        response = api_client.request(
            request.method,
            path,
            headers=dict(request.header_items()),
            content=request.data,
        )
        return APIResponse(response)

    return send


def main():
    api_client = TestClient(app)

    # 1. Login admin
    login = api_client.post(
        "/api/v1/auth/login",
        json={"identifier": "Admin", "password": "AdminFphConnect2026"},
    )
    assert login.status_code == 200, f"Login échoué: {login.text}"
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 2. Rôle de l'utilisateur connecté
    me = api_client.get("/api/v1/users/me", headers=headers)
    assert me.status_code == 200, me.text
    user = me.json()
    print(f"Utilisateur : {user['full_name']} ({user['email']}) — rôle : {user['role']}")
    assert user["role"] == "superadmin", "Le compte doit être superadmin pour voir tout le contenu admin"

    # 3. PWA : proxy admin churches
    pwa = create_pwa_app().test_client()
    with patch("pwa.app.urlopen", side_effect=_pwa_client_to_api(api_client)):
        plogin = pwa.post(
            "/api/login",
            json={"identifier": "Admin", "password": "AdminFphConnect2026"},
        )
        assert plogin.status_code == 200, plogin.json
        pheaders = {"Authorization": f"Bearer {plogin.json['access_token']}"}

        # Churches (admin voit toutes, y compris draft/pending)
        churches = pwa.get("/api/admin/churches", headers=pheaders)
        assert churches.status_code == 200, churches.json
        noms = {c["official_name"] for c in churches.json}
        print(f"\nÉglises visibles par l'admin ({len(churches.json)}):")
        for c in churches.json:
            print(f"  - {c['official_name']} | {c['department']}/{c['commune']} | {c['validation_status']} | {c['affiliation_status']}")

        # Événements
        events = pwa.get("/api/admin/events", headers=pheaders)
        assert events.status_code == 200, events.json
        titres = {e["title"] for e in events.json}
        print(f"\nÉvénements visibles par l'admin ({len(events.json)}):")
        for e in events.json:
            print(f"  - {e['title']} | {e['department'] or 'national'} | {e['validation_status']}")

        # Utilisateurs
        users = pwa.get("/api/admin/users", headers=pheaders)
        assert users.status_code == 200, users.json
        print(f"\nUtilisateurs visibles par l'admin ({len(users.json)}):")
        for u in users.json:
            print(f"  - {u['full_name']} ({u['email']}) — rôle: {u['role']}")

        # Vérifier que le contenu seed_extra est bien présent
        assert "Église de la Rédemption" in noms, "Église de la Rédemption absente"
        assert "Tabernacle de Louange" in noms, "Tabernacle de Louange absente"
        assert "Mission de l'Espoir" in noms, "Mission de l'Espoir absente"
        assert "Grande Convention Nationale 2026" in titres, "Grande Convention Nationale 2026 absente"

    print("\n✅ Rendu PWA admin OK : le compte admin voit tout le contenu de la base.")


if __name__ == "__main__":
    main()
