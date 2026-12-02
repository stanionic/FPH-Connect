$env:FPH_DATABASE_URL="sqlite:///./fph_dev.db"
$env:FPH_BOOTSTRAP_ADMIN_USERNAME="Admin"
$env:FPH_BOOTSTRAP_ADMIN_PASSWORD="AdminFphConnect2026"
$env:FPH_BOOTSTRAP_FORCE_CHANGE="0"
$env:FPH_ENV="dev"
$env:FPH_ACCESS_TTL_MINUTES="30"
$env:FPH_SERVER_NAME="FPH Connect"
python -m uvicorn server.app.main:app --host 127.0.0.1 --port 8000
