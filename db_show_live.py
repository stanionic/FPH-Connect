import json
import urllib.request

def get(url):
    try:
        with urllib.request.urlopen(url, timeout=8) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="replace")
    except Exception as e:
        return None, str(e)

print("=== public churches ===")
st, d = get("http://127.0.0.1:8000/api/v1/public/churches")
print("HTTP", st, "| count:", len(d) if isinstance(d, list) else d)
if isinstance(d, list):
    for x in d:
        print("   ", x.get("official_name"), "|", x.get("department"), "|", x.get("commune"), "|", x.get("validation_status"), x.get("affiliation_status"))

print("\n=== public events ===")
st, d = get("http://127.0.0.1:8000/api/v1/public/events")
print("HTTP", st, "| count:", len(d) if isinstance(d, list) else d)
if isinstance(d, list):
    for x in d:
        print("   ", x.get("title"), "|", x.get("starts_at"), "| reg open:", x.get("registration_open"), "| spots_left:", x.get("spots_left"))
