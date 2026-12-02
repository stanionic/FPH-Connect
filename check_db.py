import sqlite3
conn = sqlite3.connect(r'c:\Users\Ops\OneDrive\Desktop\dev\fph-connect\server\fph_dev.db')
tables = conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
print("Tables:", [t[0] for t in tables])
conn.close()
