from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import require
from ..documents import files as fs
from ..models import GalleryImage, User, new_id

public = APIRouter(prefix="/api/v1/public/gallery", tags=["Gallery"])
admin = APIRouter(prefix="/api/v1/admin/gallery", tags=["Admin gallery"])
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_VIDEO_BYTES = 50 * 1024 * 1024
MEDIA_TYPES = {
    ".jpg": ("image/jpeg", b"\xff\xd8\xff", MAX_IMAGE_BYTES),
    ".jpeg": ("image/jpeg", b"\xff\xd8\xff", MAX_IMAGE_BYTES),
    ".png": ("image/png", b"\x89PNG\r\n\x1a\n", MAX_IMAGE_BYTES),
    ".webp": ("image/webp", b"RIFF", MAX_IMAGE_BYTES),
    ".mp4": ("video/mp4", None, MAX_VIDEO_BYTES),
    ".webm": ("video/webm", b"\x1a\x45\xdf\xa3", MAX_VIDEO_BYTES),
    ".ogg": ("video/ogg", b"OggS", MAX_VIDEO_BYTES),
    ".ogv": ("video/ogg", b"OggS", MAX_VIDEO_BYTES),
}


def _valid_media_header(mime: str, signature: bytes | None, header: bytes) -> bool:
    if mime == "image/webp":
        return header.startswith(b"RIFF") and header[8:12] == b"WEBP"
    if mime == "video/mp4":
        return len(header) >= 8 and header[4:8] == b"ftyp"
    return bool(signature) and header.startswith(signature)


class GalleryUpdate(BaseModel):
    title: str = Field(min_length=2, max_length=250)
    caption: str | None = Field(default=None, max_length=1000)
    is_published: bool


def _out(item: GalleryImage) -> dict:
    return {
        "id": item.id,
        "title": item.title,
        "caption": item.caption,
        "mime": item.mime,
        "media_type": "video" if item.mime.startswith("video/") else "image",
        "is_published": item.is_published,
        "is_deleted": item.is_deleted,
        "created_at": item.created_at.isoformat(),
        "image_url": f"/api/v1/public/gallery/{item.id}/image",
    }


def _gallery_path(item: GalleryImage) -> Path:
    return fs.safe_path(item.storage_path)


@public.get("")
def list_public_gallery(db: Session = Depends(get_db)):
    items = db.scalars(
        select(GalleryImage)
        .where(GalleryImage.is_published.is_(True), GalleryImage.is_deleted.is_(False))
        .order_by(GalleryImage.created_at.desc(), GalleryImage.id)
    ).all()
    return [_out(item) for item in items]


@public.get("/{image_id}/image")
def public_gallery_image(image_id: str, db: Session = Depends(get_db)):
    item = db.get(GalleryImage, image_id)
    if item is None or item.is_deleted or not item.is_published:
        raise HTTPException(404, "Visuel introuvable")
    path = _gallery_path(item)
    if not path.is_file():
        raise HTTPException(410, "Visuel indisponible")
    return FileResponse(path, media_type=item.mime)


@admin.get("")
def list_admin_gallery(_user: User = Depends(require("user:manage")),
                       db: Session = Depends(get_db)):
    items = db.scalars(select(GalleryImage).order_by(
        GalleryImage.created_at.desc(), GalleryImage.id
    )).all()
    return [_out(item) for item in items]


@admin.post("", status_code=201)
async def upload_gallery_image(
    file: UploadFile = File(...),
    title: str = Form(..., min_length=2, max_length=250),
    caption: str | None = Form(default=None, max_length=1000),
    is_published: bool = Form(default=True),
    user: User = Depends(require("user:manage")),
    db: Session = Depends(get_db),
):
    suffix = Path(file.filename or "").suffix.lower()
    media_type = MEDIA_TYPES.get(suffix)
    if media_type is None:
        raise HTTPException(422, "Formats acceptés : JPEG, PNG, WebP, MP4, WebM et Ogg.")
    mime, signature, max_bytes = media_type
    max_mb = max_bytes // (1024 * 1024)
    clean_title = title.strip()
    if len(clean_title) < 2:
        raise HTTPException(422, "Le titre doit contenir au moins deux caractères.")
    image_id = new_id()
    destination = fs.safe_path("gallery", f"{image_id}{suffix}")
    destination.parent.mkdir(parents=True, exist_ok=True)
    size = 0
    header = b""
    try:
        with destination.open("wb") as target:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > max_bytes:
                    raise HTTPException(413, f"Le fichier dépasse la limite de {max_mb} Mo.")
                if len(header) < 12:
                    header += chunk[: 12 - len(header)]
                target.write(chunk)
        if not size:
            raise HTTPException(422, "Le fichier est vide.")
        if not _valid_media_header(mime, signature, header):
            raise HTTPException(422, "Le contenu du fichier ne correspond pas à son format.")
        item = GalleryImage(
            id=image_id,
            title=clean_title,
            caption=(caption or "").strip() or None,
            mime=mime,
            storage_path=str(destination.relative_to(fs.root())),
            is_published=is_published,
            created_by=user.id,
        )
        db.add(item)
        db.commit()
        db.refresh(item)
        return _out(item)
    except Exception:
        db.rollback()
        destination.unlink(missing_ok=True)
        raise
    finally:
        await file.close()


@admin.patch("/{image_id}")
def update_gallery_image(image_id: str, update: GalleryUpdate,
                         _user: User = Depends(require("user:manage")),
                         db: Session = Depends(get_db)):
    item = db.get(GalleryImage, image_id)
    if item is None:
        raise HTTPException(404, "Visuel introuvable")
    if item.is_deleted:
        raise HTTPException(409, "Restaurez le visuel avant de le modifier.")
    clean_title = update.title.strip()
    if len(clean_title) < 2:
        raise HTTPException(422, "Le titre doit contenir au moins deux caractères.")
    item.title = clean_title
    item.caption = (update.caption or "").strip() or None
    item.is_published = update.is_published
    db.commit()
    db.refresh(item)
    return _out(item)


@admin.delete("/{image_id}", status_code=204)
def delete_gallery_image(image_id: str, _user: User = Depends(require("user:manage")),
                         db: Session = Depends(get_db)):
    item = db.get(GalleryImage, image_id)
    if item is None:
        raise HTTPException(404, "Visuel introuvable")
    item.is_published = False
    item.is_deleted = True
    db.commit()


@admin.post("/{image_id}/restore")
def restore_gallery_image(image_id: str, _user: User = Depends(require("user:manage")),
                          db: Session = Depends(get_db)):
    item = db.get(GalleryImage, image_id)
    if item is None:
        raise HTTPException(404, "Visuel introuvable")
    if not _gallery_path(item).is_file():
        raise HTTPException(410, "Le fichier du visuel est indisponible.")
    item.is_deleted = False
    db.commit()
    db.refresh(item)
    return _out(item)
