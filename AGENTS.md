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
## Cross-session reflection (2026-12-24)

All 47 local OpenCode sessions (2026-12-19 → 2026-12-24) were mined read-only from `~/.local/share/opencode/opencode.db` (tables `session_v2`, `session_message`, `session_part`).

- 249 user turns, 3,357 tool calls, 290 tool errors (8.6%); 31/47 sessions had ≥1 error.
- Task mix: setup/optimization/implementation dominate; research and network troubleshooting recur.
- Main error buckets: PowerShell lacks GNU `sed`/`grep`/`head`; heredocs (`python - <<'PY'`) are invalid in PowerShell; `websearch`/`webfetch` empty-output outages; stale `edit` `oldString`; a few real test failures and path typos.
- Long sessions scale with context (raven-scope: ~11.4M input tokens, 58 user turns, 1,206 tool calls); delegate deep exploration and checkpoint to memory.
- Reusable rules: never use heredocs in the shell tool (write script files); preflight for GNU tools or use PowerShell equivalents/Git Bash; retry web tools with backoff; separate tooling errors from real test failures; use the verification-before-completion skill before claiming completion.

Preflight before shell work: run `python C:\Users\Nur\.config\opencode\preflight.py` (or the repo's `preflight.py`) — it flags missing GNU tools and repeats the heredoc/no-heredoc rules. The memory `mistake-register` records specific anti-patterns and their residual risk; it is a guardrail, not a guarantee, so re-verify results before claiming completion.

Memory entities: `session-reflection-playbook`, `failure-mode-lessons`, `cross-session-analysis`, `raven-scope-session`, `mistake-register`.
Report: `%TEMP%\opencode\session-analysis-2026-12-24.md`
<!-- SESSION-REFLECTION-END -->
