import json, urllib.request

def get(url):
    with urllib.request.urlopen(url, timeout=8) as r:
        return r.status, json.load(r)

for name, url in [("public/churches", "http://127.0.0.1:8000/api/v1/public/churches"),
                  ("public/events", "http://127.0.0.1:8000/api/v1/public/events")]:
    print("=" * 50, name, "=" * 50)
    st, d = get(url)
    print("HTTP", st)
    print(json.dumps(d, indent=2, ensure_ascii=False)[:2500])
