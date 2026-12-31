---
name: session-forensics
description: Audit ALL local OpenCode sessions from the SQLite DB (status taxonomy, errors, stale, pending), swarm read-only lanes, and re-run failed sessions with transcript salvage. Use when the user asks "is everything done across sessions", "scrape all sessions", "report all errors/stale sessions", or "re-run failed sessions". Windows/PowerShell-safe.
---

# Session Forensics & Failed-Session Re-run

Proven end-to-end on 2026-12-31 (52 sessions audited; all 10 failed tasks re-run;
post-rerun 61 sessions). Reference scripts in `reference-scripts/` are the exact
scripts used (edit the `OUTDIR`/constants at top before reuse).

## 0. Environment rules (hard-won)

- Shell is PowerShell: **never use bash heredocs** (`python - <<'PY'`). Write a `.py`
  file with the write tool, then `python file.py`. Set `$env:PYTHONIOENCODING='utf-8'`
  for scripts printing Unicode, or call `sys.stdout.reconfigure(encoding="utf-8", errors="replace")`.
- Prefer Python + sqlite3 over `sed/grep/head` (not on PATH). Preflight:
  `python C:\Users\Nur\.config\opencode\preflight.py`.
- DB path (Windows): `C:\Users\Nur\.local\share\opencode\opencode.db` (42 MB+, WAL active).
  Open **read-only**: `sqlite3.connect("file:C:/Users/Nur/.local/share/opencode/opencode.db?mode=ro", uri=True)`.
  Never write to the live DB. Expect ±few-row drift while live lanes write.

## 1. Schema map (verified 2026-12-31, OpenCode 2.6.4–2.7.0)

- `session_v2`: `id, parent_id, title, directory, agent, model(json), idle_outcome
  ('succeeded'|'failed'|NULL), time_created/updated/idle/busy/viewed/archived/suspended
  (epoch ms), resume_attempts, doorbell, tokens_*, cost`.
- `session_message`: `id, session_id, type, seq, time_created, data(JSON)`.
  Types: `user, assistant, idle, synthetic, system, model-switched, compaction, agent-switched`.
  - assistant `data`: `finish` (`stop|tool-calls|error|length|content-filter`), `error.{type,message}`, `content[]`.
  - user `data.text`; automation prompts live in **synthetic** messages
    (`data.metadata.source == "automation"`, `data.text`).
  - idle message `data.outcome` mirrors terminal state.
- `session_part`: `message_id, session_id, ordinal, type(tool|reasoning|text), call_id, data(JSON)`.
  - tool: `data.name`, `data.state.status` (`completed|error|running|streaming`),
    `data.state.error.message`, `data.state.content[].text` (captured tool output),
    `data.state.input`.
- `job`: live subagent jobs (`status running/...`, child_session_id).
- `automation`: schedule rows; **its `status='done', failures=0` is NOT trustworthy** —
  reconcile against child `ses_aut_*` session outcomes.
- `session_inbox`: undelivered steer messages; compare `enqueued_seq` to max message seq.
- Other useful tables: `project`, `worktree`, `permission`, `event_sequence`.

## 2. Taxonomy (authoritative rules)

- **DONE** = `idle_outcome='succeeded'` AND last meaningful (user/assistant) turn has no error.
- **FAILED** = `idle_outcome='failed'` (terminal assistant `finish='error'|'content-filter'`
  or last idle outcome failed). List the exact last error message.
- **LIVE** = `idle_outcome IS NULL` or a `job` row `status='running'`.
- **Stale** = last activity (max(last message time, `time_idle`)) older than 7/30 days.
  **Do NOT use `time_updated`**: bulk touch events refresh it without messages
  (observed Dec-25 cluster and a Dec-31 no-message touch). Report both when they diverge.
- Separate flags: archived (`time_archived`), suspended (`time_suspended`),
  unfinished tool parts (`status running/streaming`), user-last-no-reply,
  inbox-pending, missing directory, `resume_attempts>0`.
- Roots (`parent_id IS NULL`) vs children. Every session had messages in the sample;
  still check zero-message sessions explicitly.

## 3. Audit workflow (swarm)

1. Parent runs the authoritative scrape first (`reference-scripts/parent_final_scrape.py`):
   per-session CSV + printed sections (LIVE/FAILED/stale/errors/jobs/automations/inbox).
2. Spawn 3 read-only explorer lanes with **disjoint report files**:
   - A inventory/taxonomy from `session_v2`;
   - B errors/pending from messages/parts/inbox;
   - C live processes, logs (`~/.local/share/opencode/log`), directories, disk artifacts.
3. Reconcile: totals and the FAILED id set must match across parent + lanes.
   Lane counts can differ on live rows only. Verify lane artifact files exist and row counts.
4. Deliver `FINAL-REPORT.md` + CSV in a dated folder under
   `%LOCALAPPDATA%\Temp\opencode\session-audit-YYYY-MM-DD\`.

## 4. Re-running failed sessions

1. Extract each original task: first real user message for subagent sessions;
   `data.text` of the first synthetic automation message for `ses_aut_*`
   (`reference-scripts/rerun_extract.py`).
2. **Dedupe identical scheduled runs**: N identical hourly prompts are one queue
   procedure — execute the underlying queue tasks sequentially, not N racing copies.
3. Before spawning, verify the agent's configured model supports its configured
   variant (see Faults). If the default is broken/quota-limited, pass an explicit
   working `model` on the subagent call.
4. Give every lane a **disjoint write scope** (its own deliverable file). The parent
   alone edits shared state (`queue.md`, `_log.md`); after concurrent lanes finish,
   verify no duplicate log lines / lost queue updates.
5. **Salvage before re-researching** when a lane dies on 429: its gathered evidence is
   already in the DB — tool outputs in `session_part.data.state.content`, full
   background-shell logs in synthetic `session_message.data.text`. Use
   `reference-scripts/salvage_research.py`. Complete the deliverable in the parent.
6. Re-run verification suites in clean archives when the original task was an audit
   (e.g. `git archive <commit>` → temp dir → `python -m unittest discover`).
7. Write a `RERUN-REPORT.md` mapping every original failed id → cause → retry session
   → deliverable → verification. Old failed rows stay failed in history; completion is
   proven by new artifacts, not by rewriting the DB.

## 5. Final verification gate

Run a script like `reference-scripts/final_verify.py` and save output + exit code:
DB counts, every expected deliverable path/size, queue statuses, log entry ids,
and parse-check any `.ps1` with
`[System.Management.Automation.Language.Parser]::ParseFile(...)`.
Never claim "all done" without this evidence.

## 6. Known environment faults & repairs (2026-12-31)

- **`Model "opencode/<id>" has no variants. Omit the variant.`** — agent config
  (`~/.config/opencode/oh-my-opencode-slim.json` → `presets.*.<agent>.model/variant`)
  pins a variant the model does not support. Fix the pin (the dotfiles repo copy may
  already be correct — live config can drift; files are NOT symlinked unless `link.sh`
  was run). Verify with a no-tools canary lane; a runtime 429 after spawn means the
  config error is fixed.
- **webfetch `Cannot find package 'lru-cache' imported from .../@asamuzakjp/css-color`**
  — corrupted partial plugin install under
  `~/.cache/opencode/npm/oh-my-opencode-slim@<ver>/<hash>/node_modules`.
  Repair: rename `node_modules/lru-cache`, in the hash dir run
  `npm install lru-cache@<installed-version> --no-save`, verify
  `node_modules/lru-cache/dist/esm/node/index.min.js`, then **restart OpenCode**
  (the live host keeps the failed module resolution; agent JSON config hot-reloads,
  plugin node_modules do not).
- **websearch HTTP 402** (OpenCode gateway billing): use the `parallel` MCP
  `web_search` via `execute`, direct `fetch` to docs/APIs, or exa/firecrawl if exposed.
- **FreeUsageLimitError 429** (`retryAfterMs` ~60–75 min): switch model family/pool;
  make lanes write deliverables incrementally so late failures don't lose everything.
- **Automation counter lies**: `automation.failures=0` while child runs failed —
  always join to `session_v2` outcomes.

## 7. Memory loop

After each audit/rerun: append new failure lessons to memory entity
`failure-mode-lessons`, update `opencode-session-forensics`, create a dated session
entity, and add a compact dated block to `~/.config/opencode/AGENTS.md`
(between the SESSION-REFLECTION markers). Read the graph back to verify writes.
