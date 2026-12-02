import subprocess
import os
import sys
import time

root = os.path.dirname(os.path.abspath(__file__))

# Start API server
api_env = os.environ.copy()
api_env.update({
    "FPH_DATABASE_URL": "sqlite:///./fph_dev.db",
    "FPH_BOOTSTRAP_ADMIN_USERNAME": "Admin",
    "FPH_BOOTSTRAP_ADMIN_PASSWORD": "AdminFphConnect2026",
    "FPH_BOOTSTRAP_FORCE_CHANGE": "0",
    "FPH_ENV": "dev",
    "FPH_ACCESS_TTL_MINUTES": "30",
    "FPH_SERVER_NAME": "FPH Connect",
})

api = subprocess.Popen(
    [sys.executable, "-m", "uvicorn", "server.app.main:app", "--host", "127.0.0.1", "--port", "8000"],
    cwd=root,
    env=api_env,
    creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
)

print(f"API server started (PID: {api.pid})")

# Wait for API to be ready
time.sleep(5)

# Start PWA
pwa_env = os.environ.copy()
pwa_env.update({
    "FPH_API_URL": "http://127.0.0.1:8000",
    "PORT": "5000",
    "FLASK_DEBUG": "0",
})

pwa = subprocess.Popen(
    [sys.executable, "-m", "pwa.app", "--host", "127.0.0.1", "--port", "5000"],
    cwd=root,
    env=pwa_env,
    creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
)

print(f"PWA started (PID: {pwa.pid})")
print()
print("FPH Connect is running:")
print("  API:  http://127.0.0.1:8000")
print("  PWA:  http://127.0.0.1:5000")
print("  Docs: http://127.0.0.1:8000/docs")
print()
print("Press Ctrl+C to stop both servers.")

try:
    api.wait()
    pwa.wait()
except KeyboardInterrupt:
    api.terminate()
    pwa.terminate()
    api.wait()
    pwa.wait()
