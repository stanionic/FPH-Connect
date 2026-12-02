import subprocess
import os
import time

# Start Backend
backend = subprocess.Popen(
    ["python", "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"],
    cwd="server"
)

# Wait for backend
time.sleep(5)

# Start PWA
env = os.environ.copy()
env["FPH_API_URL"] = "http://127.0.0.1:8000"
env["FLASK_DEBUG"] = "1"
pwa = subprocess.Popen(
    ["python", "app.py"],
    cwd="pwa",
    env=env
)

print(f"Backend PID: {backend.pid}")
print(f"PWA PID: {pwa.pid}")

try:
    while True:
        time.sleep(1)
except KeyboardInterrupt:
    backend.terminate()
    pwa.terminate()
