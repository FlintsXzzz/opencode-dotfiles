import sqlite3, os, sys, re, subprocess
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
KIT = r"C:\Users\Nur\dev\overnight-agent-kit"
AUD = r"C:\Users\Nur\AppData\Local\Temp\opencode\session-audit-2026-12-31"
DB = r"C:\Users\Nur\.local\share\opencode\opencode.db"

print("=== DB session totals (live, read-only) ===")
c = sqlite3.connect("file:"+DB.replace("\\","/")+"?mode=ro", uri=True)
total = c.execute("SELECT COUNT(*) FROM session_v2").fetchone()[0]
print("total sessions:", total)
for r in c.execute("SELECT idle_outcome, COUNT(*) FROM session_v2 GROUP BY 1"):
    print(" outcome", r)
print("\n=== retry-window sessions (created after audit start 1798706200000) ===")
for r in c.execute("""SELECT id, agent, idle_outcome, title FROM session_v2
                      WHERE time_created > 1798706200000 ORDER BY time_created"""):
    print(" ", r[2], "|", r[1], "|", r[0], "|", (r[3] or "")[:70])
print("\n=== original 10 failed still failed (history immutable) ===")
orig = ["ses_d720967e4ffesWsX8r2lLofODQ","ses_aut_294bedccc001rfkPcobhBLxfdl_1",
"ses_aut_294bedccc001rfkPcobhBLxfdl_2","ses_aut_294bedccc001rfkPcobhBLxfdl_3",
"ses_aut_294bedccc001rfkPcobhBLxfdl_4","ses_aut_294bedccc001rfkPcobhBLxfdl_5",
"ses_aut_294bef78a001wFvcHgfbVDFbE5_1","ses_aut_294bedccc001rfkPcobhBLxfdl_6",
"ses_d59b28c09ffeK80EPAVqdBjmYq","ses_d582d2d9dffesNO27zkaInyBeN"]
q = ",".join("?"*len(orig))
for r in c.execute(f"SELECT id, idle_outcome FROM session_v2 WHERE id IN ({q})", orig):
    print(" ", r[1], r[0])
c.close()

print("\n=== deliverable files ===")
files = [
 (AUD, "rerun/audit-12-24-changes.md"),
 (AUD, "rerun/user-behavior-findings.md"),
 (AUD, "rerun/free-llm-providers.md"),
 (KIT, "done/q1-evidence-index.md"),
 (KIT, "done/q2-isp-packet-v2.md"),
 (KIT, "done/q3-bridge-plan.md"),
 (KIT, "done/q4-qos-hardening.md"),
 (KIT, "network/qos-workaround-v2.ps1"),
 (KIT, "done/q5-downloads-plan.md"),
 (KIT, "done/q6-research-round2.md"),
 (KIT, "done/q7-prompt-improvements.md"),
 (KIT, "done/q8-memory-sync.md"),
 (KIT, "done/q9-pending-items.md"),
 (KIT, "morning-report.md"),
]
for base, rel in files:
    p = os.path.join(base, rel.replace("/", os.sep))
    if os.path.exists(p):
        print(f"  OK  {os.path.getsize(p):>7} B  {rel}")
    else:
        print(f"  MISSING        {rel}")

print("\n=== queue.md statuses ===")
for line in open(os.path.join(KIT,"queue.md"), encoding="utf-8"):
    m = re.match(r"\|\s*(Q\d)\s*\|\s*\d+\s*\|\s*([A-Z]+[^\|]*?)\s*\|", line)
    if m:
        print(" ", m.group(1), "->", m.group(2)[:110])

print("\n=== _log.md entries ===")
for line in open(os.path.join(KIT,"done","_log.md"), encoding="utf-8"):
    if line.startswith("- "):
        print(" ", line[:200].rstrip())

ps1 = os.path.join(KIT,"network","qos-workaround-v2.ps1")
if os.path.exists(ps1):
    print("\n=== q4 ps1 parse check ===")
    cmd = ["powershell","-NoProfile","-Command",
      f"$e=$null; [void][System.Management.Automation.Language.Parser]::ParseFile('{ps1}',[ref]$null,[ref]$e); if($e){{$e|ForEach-Object{{$_.Message}}; exit 1}} else {{'PARSE OK'}}"]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    print(" exit", r.returncode, (r.stdout or "").strip()[:500], (r.stderr or "").strip()[:300])
