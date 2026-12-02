import sqlite3

path = "fph_dev.db"
conn = sqlite3.connect(path)
cur = conn.cursor()
cur.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
tables = [r[0] for r in cur.fetchall()]

show = ["churches", "events", "organizations", "users", "roles", "devices"]
for t in show:
    if t not in tables:
        print(f"\n>>> {t} -- TABLE NOT FOUND")
        continue
    print(f"\n{'='*70}\n>>> {t}  ({cur.execute(f'SELECT COUNT(*) FROM [{t}]').fetchone()[0]} rows)\n{'='*70}")
    cols = [d[1] for d in cur.execute(f"PRAGMA table_info([{t}])").fetchall()]
    for row in cur.execute(f"SELECT * FROM [{t}]").fetchall():
        print("   ", dict(zip(cols, row)))
conn.close()
