import uuid
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..audit import audit
from ..config import settings
from ..db import get_db
from ..deps import request_id
from ..models import Role, User, new_id
from ..schemas import UserOut
from ..security import check_password_policy, hash_password
from ..permissions import has_permission

router = APIRouter(prefix="/api/v1/auth", tags=["Authentification"])


class RegisterIn(BaseModel):
    email: str
    username: str | None = None
    full_name: str | None = None
    password: str


def _get_public_role(db: Session) -> Role:
    role = db.scalar(select(Role).where(Role.code == "public"))
    if not role:
        raise HTTPException(500, "Public role not configured")
    return role


@router.post("/register", response_model=UserOut)
def register(body: RegisterIn, request: Request, db: Session = Depends(get_db)):
    # Validate password policy
    try:
        check_password_policy(body.password)
    except ValueError as e:
        raise HTTPException(422, str(e))

    # Ensure email is unique
    if db.scalar(select(User).where(User.email == body.email)):
        raise HTTPException(409, "Email already registered")
    # Optional: ensure username uniqueness if provided
    if body.username and db.scalar(select(User).where(User.username == body.username)):
        raise HTTPException(409, "Username already taken")

    public_role = _get_public_role(db)
    user = User(
        id=new_id(),
        email=body.email,
        username=body.username,
        full_name=body.full_name or "",
        password_hash=hash_password(body.password),
        role_id=public_role.id,
        # Grant the ability to share documents without further admin action
        extra_permissions=["document:share"],
    )
    db.add(user)
    db.flush()  # generate PK before audit
    audit(
        db,
        user.id,
        "auth.register",
        "user",
        user.id,
        request_id(request),
    )
    db.commit()
    # Return the same shape as /me endpoint
    from ..routers.auth import user_out

    return user_out(user)
