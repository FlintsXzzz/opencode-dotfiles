import sqlite3, json, sys, os
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
DB = r"C:\Users\Nur\.local\share\opencode\opencode.db"
OUT = r"C:\Users\Nur\AppData\Local\Temp\opencode\session-audit-2026-12-31\rerun-plan.txt"
con = sqlite3.connect("file:"+DB.replace("\\","/")+"?mode=ro", uri=True)
con.row_factory = sqlite3.Row
cur = con.cursor()
print("total sessions:", cur.execute("SELECT COUNT(*) FROM session_v2").fetchone()[0])
print("idle_outcome:", [(r[0],r[1]) for r in cur.execute("SELECT idle_outcome,COUNT(*) FROM session_v2 GROUP BY 1")])
failed = cur.execute("SELECT * FROM session_v2 WHERE idle_outcome='failed' ORDER BY time_created").fetchall()
lines = []
for s in failed:
    sid = s["id"]
    parent_title = ""
    if s["parent_id"]:
        p = cur.execute("SELECT title FROM session_v2 WHERE id=?", (s["parent_id"],)).fetchone()
        parent_title = p[0] if p else "?"
    msgs = cur.execute("SELECT type,seq,data FROM session_message WHERE session_id=? ORDER BY seq", (sid,)).fetchall()
    user_texts = []
    tool_calls = 0
    for m in msgs:
        try: j = json.loads(m["data"])
        except: continue
        if m["type"] == "user" and j.get("text"):
            user_texts.append(j["text"])
    tool_calls = cur.execute("SELECT COUNT(*) FROM session_part WHERE session_id=? AND type='tool'", (sid,)).fetchone()[0]
    lines.append(f"\n===== {sid} | agent={s['agent']} | dir={s['directory']} | parent={s['parent_id']} ({parent_title}) | msgs={len(msgs)} toolparts={tool_calls} =====")
    lines.append(f"TITLE: {s['title']}")
    for i, t in enumerate(user_texts[:3]):
        lines.append(f"--- USER[{i}] ({len(t)} chars) ---\n{t[:3000]}")
    if not user_texts:
        lines.append("--- NO USER TEXT (synthetic-only?) ---")
        for m in msgs[:3]:
            lines.append(m["type"] + ": " + m["data"][:600])
txt = "\n".join(lines)
open(OUT, "w", encoding="utf-8").write(txt)
print(f"\nfailed={len(failed)} plan written: {OUT} bytes={len(txt.encode())}")
con.close()
# print compact preview: titles + user prompt first 400 chars each
for block in txt.split("\n===== "):
    if block.strip():
        print("\n### " + block[:900].replace("\n"," | "))
