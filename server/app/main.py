import uuid
import shutil
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import select

from .config import settings
from .db import Base, SessionLocal, engine
from .documents import files as document_files
from .models import GalleryImage, Role, User, new_id
from .permissions import ROLE_SEED
from .routers import (agent, audit_api, auth, churches, devices, documents, events, gallery, integrations,
                      leaders, meol, messages, organizations, print_folder, printing, public, register, users)
from .security import hash_password


# Comptes de démonstration de la version beta (voir TEST_CREDENTIALS.md).
# Ils ne sont créés que s'ils n'existent pas encore : un mot de passe changé
# n'est pas écrasé, sauf si FPH_SEED_DEMO_FORCE_UPDATE=1. Désactiver avec
# FPH_SEED_DEMO_ACCOUNTS=0.
DEMO_ACCOUNTS = (
    {
        "email": "admin@fph.local",
        "username": "admin",
        "full_name": "Superadministrateur",
        "password": "AdminFphConnect2026",
        "role_code": "superadmin",
    },
    {
        "email": "crudtest2026@gmail.com",
        "username": "crudtest",
        "full_name": "Compte test CRUD",
        "password": "TestCrud2026!",
        "role_code": "public",
    },
)


def seed(db) -> None:
    for code, label, level, perms in ROLE_SEED:
        if db.scalar(select(Role).where(Role.code == code)) is None:
            db.add(Role(code=code, label=label, level=level, permissions=perms))
    db.flush()
    ident = settings.bootstrap_username or settings.bootstrap_email
    if ident and settings.bootstrap_password:
        role = db.scalar(select(Role).where(Role.code == "superadmin"))
        username = settings.bootstrap_username.lower() if settings.bootstrap_username else None
        email = (settings.bootstrap_email or f"{username}@fph.local").lower()
        existing = db.scalar(select(User).where(
            (User.username == username) | (User.email == email)
        ))
        if existing is None:
            db.add(User(email=email, username=username, full_name="Superadministrateur",
                        password_hash=hash_password(settings.bootstrap_password), role_id=role.id,
                        must_change_password=settings.bootstrap_force_change))
        elif settings.bootstrap_force_update:
            existing.password_hash = hash_password(settings.bootstrap_password)
            existing.must_change_password = settings.bootstrap_force_change
            existing.is_active = True
    if settings.seed_demo_accounts:
        seed_demo_accounts(db)
    seed_gallery(db)
    db.commit()


def seed_demo_accounts(db) -> None:
    """Crée les comptes de test beta absents de la base (idempotent)."""
    for account in DEMO_ACCOUNTS:
        role = db.scalar(select(Role).where(Role.code == account["role_code"]))
        if role is None:
            continue
        existing = db.scalar(select(User).where(
            (User.username == account["username"]) | (User.email == account["email"])
        ))
        if existing is not None:
            # Un compte de démonstration archivé (is_active=False) est réactivé
            # pour que les identifiants documentés restent utilisables.
            existing.is_active = True
            if settings.seed_demo_force_update:
                existing.password_hash = hash_password(account["password"])
                existing.must_change_password = False
            continue
        db.add(User(
            email=account["email"],
            username=account["username"],
            full_name=account["full_name"],
            password_hash=hash_password(account["password"]),
            role_id=role.id,
            must_change_password=False,
            is_active=True,
        ))


def seed_gallery(db) -> None:
    source_dir = Path(__file__).resolve().parent / "seed_gallery"
    if not source_dir.is_dir():
        return
    for source in sorted(source_dir.glob("*.jpeg")):
        if db.scalar(select(GalleryImage.id).where(GalleryImage.source_name == source.name)):
            continue
        image_id = new_id()
        destination = document_files.safe_path("gallery", f"{image_id}.jpeg")
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
        db.add(GalleryImage(
            id=image_id,
            title="Activité de la FPH — 23 novembre 2026",
            caption="Visuel des activités de la Fédération Protestante d’Haïti.",
            mime="image/jpeg",
            storage_path=str(destination.relative_to(document_files.root())),
            source_name=source.name,
            is_published=True,
        ))


def create_app(create_tables: bool = False) -> FastAPI:
    app = FastAPI(title="FPH Core Server", version="0.1.0",
                  description="API centrale de FPH Connect (prototype phase 1-2).")

    @app.middleware("http")
    async def add_request_id(request: Request, call_next):
        rid = request.headers.get("X-Request-ID") or uuid.uuid4().hex
        request.state.request_id = rid
        response = await call_next(request)
        response.headers["X-Request-ID"] = rid
        return response

    @app.on_event("startup")
    def _startup():
        if create_tables:  # dev/tests seulement ; en production : alembic upgrade head
            Base.metadata.create_all(engine)
        with SessionLocal() as db:
            seed(db)

    @app.get("/health", tags=["Système"])
    def health():
        return {"status": "ok"}

    @app.get("/", include_in_schema=False)
    def root():
        """Racine conviviale : ouvre directement la documentation interactive."""
        return RedirectResponse("/docs")

    for r in (auth.router, register.router, users.router, churches.router, public.router, audit_api.router,
              integrations.router, devices.router, devices.network, messages.router, documents.router,
              leaders.router, organizations.router, events.router, events.reg_router, events.inbound,
              printing.router, printing.admin, agent.router, meol.router, meol.PUBLIC,
              print_folder.router, gallery.public, gallery.admin):
        app.include_router(r)
    return app


import os  # noqa: E402

app = create_app(create_tables=os.environ.get("FPH_CREATE_TABLES", "0") == "1")
