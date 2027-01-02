> Capy note: sections below marked OpenCode / opencode-rag / CodeGraph / claude-mem / session-reflection are instructions for other CLIs; in Capy use the standard shell tools (`bash`, `read`, `rg`) instead.

<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->

<claude-mem-context>
# Memory Context from Past Sessions

*No context yet. Complete your first session and context will appear here.*

Use claude-mem search tools for manual memory queries.
</claude-mem-context>

<!-- SESSION-REFLECTION-START -->
## Cross-session reflection (latest 2026-12-31; prior 2026-12-24)

Full audit + failed-session rerun playbook is the **`session-forensics` skill** (`~/.config/opencode/skills/session-forensics/`, with reference scripts; source copy in this repo's `skills/session-forensics/`); memory entities `opencode-session-forensics`, `failure-mode-lessons`, `session-audit-rerun-2026-12-31`.

- **Session truth:** read-only DB `~/.local/share/opencode/opencode.db` (`session_v2/session_message/session_part/job/automation/session_inbox`). Status = `idle_outcome` + last message/tool state. NEVER use `time_updated` for staleness — bulk touches refresh it without messages (use last message time / `time_idle`). `automation.failures=0` can coexist with every child `ses_aut_*` run failed — always join child outcomes.
- **Re-running failures:** extract original prompts from first user message or synthetic automation text; dedupe identical scheduled runs into sequential queue tasks; give parallel lanes disjoint write scopes and let the parent alone edit shared `queue.md`/`_log.md`; when a lane dies on 429, salvage its evidence from DB `session_part.state.content` / synthetic messages before re-researching; verify every deliverable, parse scripts, and re-scrape counts.
- **Environment repairs proven 2026-12-31:** (1) spawn error `Model "<id>" has no variants` = bad model/variant pin in `oh-my-opencode-slim.json` (fix pin or pass explicit `model`; canary-test; live config can drift from this repo because entries are not symlinked until `link.sh` runs). (2) webfetch `Cannot find package 'lru-cache' imported from @asamuzakjp/css-color` = partial plugin install — rename/reinstall `lru-cache` in `~/.cache/opencode/npm/oh-my-opencode-slim@*/<hash>/node_modules`, verify `dist/esm/node/index.min.js`, then restart OpenCode (agent JSON hot-reloads, plugin node_modules do not). (3) websearch HTTP 402 → `parallel` MCP `web_search` via `execute`, direct `fetch`, exa/firecrawl. (4) FreeUsageLimit 429 (~60–75 min retry) → switch model pool/family; write deliverables incrementally.
- **Standing 2026-12-24 rules still apply:** no PowerShell heredocs (write `.py` files); run `preflight.py` for GNU tools; separate tooling errors from real test failures; re-read before stale `edit`; delegate deep exploration and checkpoint long sessions; run verification-before-completion with exact commands/exit codes.

Reports: `%TEMP%\opencode\session-audit-2026-12-31\` (`FINAL-REPORT.md`, `RERUN-REPORT.md`, `RETRO-2026-12-31.md`); prior `session-analysis-2026-12-24.md`.
<!-- SESSION-REFLECTION-END -->

## Verifying

Run from the repo root:

```bash
npx --yes markdownlint-cli2 README.md SECURITY.md AGENTS.md profiles/README.md snapshot/README.md
```

Link smoke test (same as the project Setup's `link-smoke` command, links into a throwaway HOME):

```bash
bash -n link.sh && SMOKE_HOME="$(mktemp -d)" && XDG_CONFIG_HOME="$SMOKE_HOME/.config" HOME="$SMOKE_HOME" ./link.sh --yes && test -L "$SMOKE_HOME/.config/opencode/opencode.jsonc" && echo link.sh smoke OK
```

`node link.mjs --dry-run` shows the linker plan without touching `~/.config/opencode`.

## Reviews

- Markdown lint must pass for the five tracked docs (`README.md`, `SECURITY.md`, `AGENTS.md`, `profiles/README.md`, `snapshot/README.md`); the lenient rules are only those in `.markdownlint.yaml`.
- Installers stay portable and idempotent: `link.mjs` must run on Linux, macOS, and Windows (junctions, copy fallback), never delete existing config entries (they are backed up as `<name>.bak.<timestamp>`), and refuse to link the bundle into itself.
- Never commit secrets or machine-specific values: secrets belong in `~/.secrets/` or environment variables, `env.sh` and `.env` stay gitignored, and `permissions` in `opencode.jsonc` must keep denying env files and secret stores.
- Config must stay in OpenCode V2 shapes (`permissions`, `agents`, `commands`, `providers`, `mcp.servers`); V1 cannot read them.
- `snapshot/` and `profiles/` are reference provenance, not active config, and `*.disabled` plugins are inert — don't treat them as live configuration.
- Keep `skills/*-category-pointer/` skills as thin routers that point at `skill-libraries/`; don't inline full skill bodies there.
