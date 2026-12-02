@echo off
cd /d %~dp0\server
set FPH_DATABASE_URL=sqlite:///./fph_dev.db
set FPH_ENV=dev
set FPH_SECRET_KEY=dev-only-insecure-key-change-me-0123456789
set FPH_BOOTSTRAP_ADMIN_USERNAME=Admin
set FPH_BOOTSTRAP_ADMIN_PASSWORD=AdminFphConnect2026
set FPH_BOOTSTRAP_FORCE_CHANGE=0
python -m alembic upgrade head
