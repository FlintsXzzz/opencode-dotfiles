import sqlite3, json, collections, datetime, os, csv, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
DB = r"C:\Users\Nur\.local\share\opencode\opencode.db"
OUTDIR = r"C:\Users\Nur\AppData\Local\Temp\opencode\session-audit-2026-12-31"
con = sqlite3.connect("file:"+DB.replace("\\","/")+"?mode=ro", uri=True)
con.row_factory = sqlite3.Row
cur = con.cursor()
NOW = datetime.datetime.now().astimezone()
def ts(ms):
    if ms is None: return ""
    return datetime.datetime.fromtimestamp(int(ms)/1000, datetime.timezone.utc).astimezone().strftime("%Y-%m-%d %H:%M")
def age_days(ms):
    if ms is None: return None
    return round((NOW - datetime.datetime.fromtimestamp(int(ms)/1000, datetime.timezone.utc).astimezone()).total_seconds()/86400, 2)

running_jobs = {}
for r in cur.execute("SELECT * FROM job"):
    running_jobs.setdefault(r["session_id"], []).append(dict(r))
    if r["child_session_id"]: running_jobs.setdefault(r["child_session_id"], []).append(dict(r))
inbox_sessions = {r[0] for r in cur.execute("SELECT session_id FROM session_inbox")}
dir_exists = {}
def exists(d):
    if d not in dir_exists:
        dir_exists[d] = os.path.isdir(d.replace("/", "\\")) if d else False
    return dir_exists[d]

sessions = cur.execute("SELECT * FROM session_v2 ORDER BY time_created").fetchall()
rows = []
for s in sessions:
    sid = s["id"]
    msgs = cur.execute("SELECT type,seq,time_created,data FROM session_message WHERE session_id=? ORDER BY seq", (sid,)).fetchall()
    parts = cur.execute("SELECT type,time_created,time_updated,data FROM session_part WHERE session_id=? ORDER BY time_created", (sid,)).fetchall()
    msg_types = collections.Counter(m["type"] for m in msgs)
    tool_total = tool_err = tool_run = 0
    last_tool_status = ""; last_tool_err = ""
    err_sigs = collections.Counter()
    for p in parts:
        if p["type"] != "tool": continue
        tool_total += 1
        try: j = json.loads(p["data"])
        except: continue
        st = j.get("state") or {}
        status = st.get("status") or ""
        last_tool_status = status
        if status == "error":
            tool_err += 1
            e = st.get("error") or {}
            msg = e.get("message","") if isinstance(e, dict) else str(e)
            err_sigs[(j.get("name") or "?", msg[:110])] += 1
            last_tool_err = msg[:160].replace("\n"," ")
        if status in ("running","streaming"): tool_run += 1
    # last meaningful message (user/assistant)
    meaningful = [m for m in msgs if m["type"] in ("user","assistant")]
    last = meaningful[-1] if meaningful else None
    last_type = last["type"] if last else ""
    last_finish = ""; last_msg_err = ""; last_assistant_err = ""
    for m in reversed(msgs):
        if m["type"] == "assistant":
            try: j = json.loads(m["data"])
            except: j = {}
            last_finish = j.get("finish") or ""
            if j.get("error"):
                e = j["error"]; last_assistant_err = (e.get("message","") if isinstance(e,dict) else str(e))[:160].replace("\n"," ")
            break
    last_msg_time = msgs[-1]["time_created"] if msgs else None
    last_activity = max([x for x in [last_msg_time, s["time_idle"], s["time_created"]] if x])
    job_statuses = [j["status"] for j in running_jobs.get(sid, [])]
    # primary status
    if s["idle_outcome"] is None or "running" in job_statuses:
        primary = "LIVE"
    elif s["idle_outcome"] == "failed":
        primary = "FAILED"
    elif s["idle_outcome"] == "succeeded":
        primary = "DONE"
    else:
        primary = "UNKNOWN:"+str(s["idle_outcome"])
    flags = []
    if "running" in job_statuses: flags.append("JOB_RUNNING")
    if sid in inbox_sessions: flags.append("INBOX_PENDING")
    if last_assistant_err or last_finish == "error": flags.append("LAST_TURN_ERROR")
    if last_tool_status == "error": flags.append("LAST_TOOL_ERROR")
    if tool_err: flags.append(f"TOOL_ERRORS={tool_err}")
    if tool_run: flags.append(f"RUNNING_TOOL_PARTS={tool_run}")
    if last_type == "user": flags.append("USER_LAST_NO_REPLY")
    ad = age_days(last_activity)
    if primary != "LIVE" and ad is not None and ad > 30: flags.append("STALE_30D")
    elif primary != "LIVE" and ad is not None and ad > 7: flags.append("STALE_7D")
    if not exists(s["directory"]): flags.append("DIR_MISSING")
    if s["time_archived"]: flags.append("ARCHIVED")
    if s["time_suspended"] and primary != "LIVE": flags.append("SUSPENDED")
    rows.append({
        "id": sid, "primary": primary, "flags": ";".join(flags),
        "title": (s["title"] or "").replace("\n"," ")[:90],
        "parent": s["parent_id"] or "", "agent": s["agent"] or "", "version": s["version"] or "",
        "directory": s["directory"] or "", "dir_exists": exists(s["directory"]),
        "created": ts(s["time_created"]), "updated": ts(s["time_updated"]), "idle": ts(s["time_idle"]),
        "idle_outcome": s["idle_outcome"] or "", "last_activity": ts(last_activity), "age_days": ad,
        "msgs": len(msgs), "user_msgs": msg_types.get("user",0), "assistant_msgs": msg_types.get("assistant",0),
        "parts": len(parts), "tool_calls": tool_total, "tool_errors": tool_err,
        "last_msg_type": last_type, "last_finish": last_finish,
        "last_error": (last_assistant_err or last_tool_err)[:160],
        "tok_in": s["tokens_input"] or 0, "tok_out": s["tokens_output"] or 0,
    })

# CSV
csv_path = os.path.join(OUTDIR, "parent-sessions.csv")
with open(csv_path, "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)

prim = collections.Counter(r["primary"] for r in rows)
print(f"SCRAPE_TIME {NOW.isoformat()} TOTAL {len(rows)} PRIMARY {dict(prim)}")
print(f"roots={sum(1 for r in rows if not r['parent'])} children={sum(1 for r in rows if r['parent'])}")
print(f"db_bytes={os.path.getsize(DB)} wal={os.path.getsize(DB+'-wal') if os.path.exists(DB+'-wal') else 'none'}")
print(f"earliest_created={min(r['created'] for r in rows)} latest_activity={max(r['last_activity'] for r in rows)}")
print("\n=== LIVE ===")
for r in rows:
    if r["primary"]=="LIVE": print(r["id"], "|", r["title"], "| flags:", r["flags"], "| msgs:", r["msgs"])
print("\n=== FAILED (idle_outcome=failed): last error ===")
for r in rows:
    if r["primary"]=="FAILED": print(r["id"], "|", r["title"], "| last_activity:", r["last_activity"], "| last_finish:", r["last_finish"], "| err:", r["last_error"][:130])
print("\n=== DONE but LAST_TURN_ERROR or USER_LAST ===")
for r in rows:
    if r["primary"]=="DONE" and ("LAST_TURN_ERROR" in r["flags"] or "USER_LAST" in r["flags"]):
        print(r["id"], "|", r["title"], "| flags:", r["flags"], "| err:", r["last_error"][:130])
print("\n=== RUNNING_TOOL_PARTS ===")
for r in rows:
    if "RUNNING_TOOL_PARTS" in r["flags"]: print(r["id"], r["primary"], r["flags"], r["title"])
print("\n=== INBOX_PENDING ===")
for r in rows:
    if "INBOX_PENDING" in r["flags"]: print(r["id"], r["primary"], r["title"])
print("\n=== DIR_MISSING ===")
for r in rows:
    if not r["dir_exists"]: print(r["id"], r["directory"], r["title"])
print("\n=== STALE counts (non-live) ===")
stale7 = [r for r in rows if "STALE_7D" in r["flags"]]; stale30 = [r for r in rows if "STALE_30D" in r["flags"]]
print(f"STALE_7D={len(stale7)} STALE_30D={len(stale30)}")
for r in sorted(stale7, key=lambda x: x["age_days"] or 0, reverse=True)[:60]:
    print(f"age={r['age_days']}d {r['primary']} {r['id']} {r['title']}")
print("\n=== TOOL ERROR sessions (tool_errors>0) top ===")
for r in sorted([x for x in rows if x["tool_errors"]], key=lambda x: x["tool_errors"], reverse=True)[:25]:
    print(r["tool_errors"], r["primary"], r["id"], r["title"])

print("\n=== JOBS ===")
for r in cur.execute("SELECT id,session_id,child_session_id,kind,title,status,error FROM job"):
    print(dict(r))
print("\n=== AUTOMATIONS ===")
for r in cur.execute("SELECT id,name,status,run_count,failures,last_outcome FROM automation"):
    print(dict(r))
print("\n=== INBOX ===")
for r in cur.execute("SELECT id,session_id,type,delivery,wake_on_restart,time_created FROM session_inbox"):
    print(dict(r), ts(r["time_created"]))
print("\n=== PROJECTS/WORKTREES ===")
for r in cur.execute("SELECT id,worktree,time_archived FROM project"): print("project", dict(r))
for r in cur.execute("SELECT project_id,directory FROM worktree"): print("worktree", dict(r))
print("\n=== GLOBAL tool state.status / assistant finish ===")
# cheap recount via SQL on types only for msg finish needs json; do parts state via python quickly counts already known from explore3; recompute tool errors signatures top10
sig = collections.Counter()
for (data,) in cur.execute("SELECT data FROM session_part WHERE type='tool'"):
    try: j=json.loads(data)
    except: continue
    st=j.get("state") or {}
    if st.get("status")=="error":
        e=st.get("error") or {}; m=e.get("message","") if isinstance(e,dict) else str(e)
        sig[(j.get("name") or "?", m[:100].replace("\n"," "))]+=1
for (tool,m),c in sig.most_common(12): print(c, tool, "|", m)
print("\nCSV written:", csv_path, os.path.getsize(csv_path))
con.close()
