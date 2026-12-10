import uuid
import shutil
from pathlib import Path

from fastapi import FastAPI, Request
from sqlalchemy import select

from .config import settings
from .db import Base, SessionLocal, engine
from .documents import files as document_files
from .models import GalleryImage, Role, User, new_id
from .permissions import ROLE_SEED
from .routers import (agent, audit_api, auth, churches, devices, documents, events, gallery, integrations,
                      leaders, meol, messages, organizations, print_folder, printing, public, register, users)
from .security import hash_password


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
    seed_gallery(db)
    db.commit()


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

    for r in (auth.router, register.router, users.router, churches.router, public.router, audit_api.router,
              integrations.router, devices.router, devices.network, messages.router, documents.router,
              leaders.router, organizations.router, events.router, events.reg_router, events.inbound,
              printing.router, printing.admin, agent.router, meol.router, meol.PUBLIC,
              print_folder.router, gallery.public, gallery.admin):
        app.include_router(r)
    return app


import os  # noqa: E402

app = create_app(create_tables=os.environ.get("FPH_CREATE_TABLES", "0") == "1")
