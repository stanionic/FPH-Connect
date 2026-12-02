import os
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..audit import audit
from ..db import get_db
from ..deps import request_id, get_current_user
from ..models import User, InboxItem
from ..permissions import has_permission
from ..documents import files as fs, classify as clf
from ..routers.documents import _file_into_library, _item_out

router = APIRouter(prefix="/api/v1/admin", tags=["Admin"])

def _admin_user(user: User = Depends(get_current_user)) -> User:
    # Require admin permission (any admin role has document:organize)
    if not has_permission(user, "document:organize"):
        raise HTTPException(403, "Admin permission required")
    return user

@router.get("/documents/pending")
def list_pending(user: User = Depends(_admin_user), db: Session = Depends(get_db)):
    pending_items = db.scalars(
        select(InboxItem).where(InboxItem.status == "needs_review")
    ).all()
    return [_item_out(i) for i in pending_items]

@router.post("/documents/{item_id}/approve")
def approve_document(item_id: str, request: Request, user: User = Depends(_admin_user), db: Session = Depends(get_db)):
    item = db.get(InboxItem, item_id)
    if not item:
        raise HTTPException(404, "Item not found")
    if item.status != "needs_review":
        raise HTTPException(400, "Item not pending approval")
    # Determine doc_type and church_id
    doc_type = item.hint_doc_type or clf.guess_type(item.original_name)
    church_id = item.hint_church_id
    # Use internal function to file into library
    try:
        doc = _file_into_library(db, item, doc_type, church_id, organizer=user, batch=os.urandom(4).hex())
    except Exception as e:
        raise HTTPException(500, f"Failed to approve: {e}")
    audit(db, user.id, "document.approve", "document", doc.id, request_id(request))
    return {"status": "approved", "document": doc.id}

@router.post("/documents/{item_id}/reject")
def reject_document(item_id: str, request: Request, user: User = Depends(_admin_user), db: Session = Depends(get_db)):
    item = db.get(InboxItem, item_id)
    if not item:
        raise HTTPException(404, "Item not found")
    if item.status != "needs_review":
        raise HTTPException(400, "Item not pending approval")
    # Delete file from inbox storage
    path = fs.inbox_path(item.id)
    if path.exists():
        path.unlink()
    db.delete(item)
    audit(db, user.id, "document.reject", "inbox_item", item_id, request_id(request))
    db.commit()
    return {"status": "rejected"}
