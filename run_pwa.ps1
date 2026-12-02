$env:FPH_API_URL="http://127.0.0.1:8000"
$env:PORT="5001"
$env:FLASK_DEBUG="0"
python -m pwa.app --host 127.0.0.1 --port $env:PORT
