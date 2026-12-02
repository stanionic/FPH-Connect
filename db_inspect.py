import sqlite3

path = "fph_dev.db"
conn = sqlite3.connect(path)
cur = conn.cursor()
cur.execute("SELECT name, sql FROM sqlite_master WHERE type='table' ORDER BY name")
print("=== SCHEMA ===")
for name, sql in cur.fetchall():
    print(f"\n### TABLE: {name}")
    print(sql)

cur.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
tables = [r[0] for r in cur.fetchall()]
print("\n\n=== DATA ===")
for t in tables:
    if t in ("sqlite_sequence",):
        continue
    count = cur.execute(f"SELECT COUNT(*) FROM [{t}]").fetchone()[0]
    print(f"\n>>> {t}  ({count} rows)")
    cols = [d[1] for d in cur.execute(f"PRAGMA table_info([{t}])").fetchall()]
    for row in cur.execute(f"SELECT * FROM [{t}] LIMIT 5").fetchall():
        print("   ", dict(zip(cols, row)))
conn.close()
