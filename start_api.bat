@echo off
set FPH_DATABASE_URL=sqlite:///./fph_dev.db
set FPH_BOOTSTRAP_ADMIN_USERNAME=Admin
set FPH_BOOTSTRAP_ADMIN_PASSWORD=AdminFphConnect2026
set FPH_BOOTSTRAP_FORCE_CHANGE=0
set FPH_ENV=dev
set FPH_ACCESS_TTL_MINUTES=30
set FPH_SERVER_NAME=FPH Connect

python -m uvicorn server.app.main:app --host 127.0.0.1 --port 8000
