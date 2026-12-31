import sqlite3, json, sys, os, re
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
OUT = r"C:\Users\Nur\AppData\Local\Temp\opencode\session-audit-2026-12-31\rerun"
c = sqlite3.connect("file:C:/Users/Nur/.local/share/opencode/opencode.db?mode=ro", uri=True)
for sid, name in [("ses_d34b2fd23ffefuBLmKlPw0kXFy","free-llm-salvage"),
                  ("ses_d34b2fd29ffe5LJhUOyYCwatF2","user-behavior-salvage")]:
    parts = c.execute("SELECT ordinal,type,data FROM session_part WHERE session_id=? ORDER BY ordinal", (sid,)).fetchall()
    urls = []
    tool_log = []
    texts = []
    for ord_, typ, data in parts:
        try: j = json.loads(data)
        except: continue
        if typ == "tool":
            nm = j.get("name"); st = j.get("state") or {}
            inp = st.get("input") or {}
            url = inp.get("url") or inp.get("query") or ""
            if isinstance(url, str) and url:
                urls.append((nm, url[:300]))
            # capture output text
            out_txt = ""
            cont = st.get("content")
            if isinstance(cont, list):
                for b in cont:
                    if isinstance(b, dict) and b.get("text"):
                        out_txt += b["text"]
            if not out_txt:
                out_txt = str(st.get("output") or "")
            tool_log.append(f"\n### ord{ord_} {nm} status={st.get('status')} in={json.dumps(inp, ensure_ascii=False)[:400]}\nOUT({len(out_txt)}): {out_txt[:6000]}")
        elif typ == "text":
            t = j.get("text","")
            if t: texts.append(t)
        elif typ == "reasoning":
            t = j.get("text","")
            if t and len(t) > 40: texts.append("[REASONING] " + t)
    with open(os.path.join(OUT, name+"-tools.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(tool_log))
    with open(os.path.join(OUT, name+"-texts.txt"), "w", encoding="utf-8") as f:
        f.write("\n\n".join(texts))
    with open(os.path.join(OUT, name+"-urls.txt"), "w", encoding="utf-8") as f:
        for nm,u in urls: f.write(f"{nm}\t{u}\n")
    print(name, "parts=", len(parts), "urls=", len(urls), "textchars=", sum(len(t) for t in texts))
    for nm,u in urls[:40]: print("  ", nm, u[:150])
c.close()
