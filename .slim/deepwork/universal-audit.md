# Deepwork: universal opencode-dotfiles audit

## Goal
Deep research + hardening pass over the opencode-dotfiles project: local correctness,
cross-platform behavior, upstream-doc alignment, docs truth, security posture.
Fix in place what is verified; report the rest.

## Interpretation of "use all skills, mcp, plugins and everything"
Use every resource that adds value to the task; do NOT literally enable all MCP servers
(that would re-create the RAM problem fixed in the previous session). Available in this
session: exa, firecrawl, github, opencode_console, rune + explorer/review/fixer/oracle
subagents + skills (deepwork, dispatching-parallel-agents, verification-before-completion,
writing-plans, executing-plans, subagent-driven-development).

## Scope
Root scripts/configs, plugins/, tool/, agent/, agents/, command/, config/,
.oh-my-opencode-slim/, README.md, GLOBAL-MANIFEST.md. Out of scope: skill-libraries/,
snapshot/ content (provenance only), skills/* content.

## Phases, owners, gates
| Phase | Work | Owner | Gate |
| --- | --- | --- | --- |
| 1 Recon+Research | local audit lane; upstream-docs lane; orchestrator reads remaining root files | explorer x2 (parallel), orchestrator | Oracle gate 1 on consolidated findings + fix plan |
| 2 Fixes | apply verified fixes; mechanical edits via fixer | orchestrator (+fixer) | Oracle gate 2 on the diff |
| 3 Validation+Report | bash -n, config parse, sandbox install test, summary | orchestrator | final validation only |

## Findings
(Phase 1 complete.)

### Lane reports
- Local audit `ses_d73b49fcbffe127EL1Y7QtrkeP`: 30 findings (1 high schema mix, 2 high Windows PATH,
  3 high secret denies, 4 CRLF template, 5 supply chain, 6 json stub, 7 missing skills, 8 stale
  manifest, 9 dead plugins, 10 link.sh macOS, 11 link.sh not equivalent, 12 dependabot YAML,
  13 filesystem MCP env, 14 94MB copied, 15 uninstall --restore bug, 16 purge without --yes,
  17 bash version, 18 PS quoting, 19 hook removal, 20 tool/env dead, 21 agent frontmatter,
  22 GH token env claim, 23 subagent_depth, 24 SECURITY.md template, 25 identifiers, 26 README,
  27 link.sh edge cases, 28 lock semantics, 29 pre-commit drift, 30 version drift).
- Upstream docs `ses_d73b49fc5ffecfRHiaeNGtMALG`: app is V2 (verified 2.6.4 in log). V2 canonical:
  `plugins` (dir paths), `mcp.servers.<name>` + `disabled`, `agents`, permissions ARRAY confirmed,
  `experimental.subagent_depth`, `agent`/`plugin`/direct-mcp-map deprecated-but-normalized,
  `lsp` accepted but inert, auth in SQLite not auth.json, JSONC supported, skills discovery
  includes ~/.agents/skills, Windows specifics UNDOCUMENTED.

### Verified by orchestrator
- env.sh.template: index LF, working tree CRLF (finding 4 real).
- 7 preset skills missing everywhere (skills/, skills-user/, ~/.agents/skills*).
- opencode.json = 3-line stub; tool/env/index.ts has no default export and is not re-exported.
- 4 of 6 preset models retired (see below).

### Fix plan (Phase 2)
| ID | Fix | Files |
| --- | --- | --- |
| F1 | Migrate bundle config to V2 canonical shape (`plugins`, `agents`, `mcp.servers` + `disabled`, `experimental.subagent_depth`); wrap claude-mem.js as a plugin DIRECTORY | opencode.jsonc, plugins/claude-mem/ |
| F2 | Installer rewrites MCP PATH template `:` -> `;` on Windows | install.sh |
| F3 | Add secret denies (`*auth.json`, `*mcp-auth.json`, `*opencode.db*`, `*.netrc`, `*.npmrc`, `*.git-credentials`, `*.secrets/*`) | opencode.jsonc |
| F4 | CRLF-proof env.sh: `*.template text eol=lf` + `tr -d '\r'` when generating | .gitattributes, install.sh |
| F5 | Delete stub opencode.json | repo root |
| F6 | Preset: prune 7 missing skills; fix 4 retired model mappings (verified variants) | oh-my-opencode-slim.json |
| F7 | link.sh: portable resolve (no `readlink -f`), aligned excludes, env.sh generation, stdin guard | link.sh |
| F8 | uninstall --restore: array-based backup pick, exclude just-created backup; --purge-skills without --yes = error | uninstall.sh |
| F9 | install.sh: BASH_VERSINFO, PowerShell value via env var, exact hook removal, looser placeholder sentinel | install.sh, uninstall.sh |
| F10 | Add excludes (skill-libraries, snapshot, .github, .slim) | install.sh |
| F11 | filesystem MCP disabled by default (VOLTRA_ROOT may be unset) | opencode.jsonc |
| F12 | dependabot.yml: single valid doc, correct paths | .github/dependabot.yml |
| F13 | Docs truth: README counts/platforms/link.sh caveat/mcp list cmd; GLOBAL-MANIFEST header as historical + PAT path; SECURITY.md real text | README.md, GLOBAL-MANIFEST.md, SECURITY.md |
| F14 | Delete dead tool/env | tool/env/ |

### Deferred (reported, not fixed now)
- Supply-chain pinning (needs live registry versions; do with network next pass).
- 36 agent frontmatter files to V2 (V2 reads V1 files; large mechanical change, do after F1 settles).
- Full GLOBAL-MANIFEST regeneration (historical snapshot kept; header added).
- snapshot/ identifier scrubbing (provenance dir, not installed after F10).
- pre-commit vs CI drift, lock backup rotation.


## Round 2 - swarm ("mega cook", 2026-12-19)
| Lane | Work | Owner | Write scope |
| --- | --- | --- | --- |
| A | Regenerate GLOBAL-MANIFEST counts from tree; align pre-commit markdownlint globs with CI | fixer | GLOBAL-MANIFEST.md, .pre-commit-config.yaml |
| B | Inventory agent frontmatter fields (36 files) vs V2 AgentConfig schema; migration mapping | explorer | read-only |
| C | claude-mem plugin: determine V1/V2 API style from bundle; keep/port/remove recommendation | explorer | read-only |
| E | CI hardening: resolve actions/checkout SHA via GitHub MCP; pin markdownlint-cli2 | orchestrator | .github/workflows/ci.yml |

After reconciliation: apply B's migration via fixer, decide C, final validation.

## Validation evidence
- All fixes F1-F14 applied (see plan). F1 verified against the official V2 schema.
- `bash -n install.sh uninstall.sh link.sh`: OK.
- opencode.jsonc: JSONC parses; top-level keys and all 14 mcp.servers entries match the
  official schema key sets (0 problems). plugins/agents/experimental/permissions shapes verified.
- Sandboxed HOME suite (install, re-run preserve, hooks once, dry-run byte-identical,
  uninstall --restore, default uninstall, fail-closed restore): 15/15 PASS
  (`C:\Users\Nur\AppData\Local\Temp\opencode\test-installer.sh`).
- Windows PATH rewrite: 7 occurrences in installed copy. --purge-skills without --yes: exit 2.
- link.sh: symlink probe refuses on this Windows box (no Developer Mode); happy path left to Linux CI.
- Gate 1 verdict: approve with changes - folded in (F1 schema proof, F2 installed-copy only,
  link.sh secret excludes, arduino disabled, exact hook removal, PS env passing).
- Gate 2 verdict: no unsafe regression in the V2 migration; 2 medium findings in the remediation
  pass: (1) post-install validator still read V1 `mcp.<name>.enabled` - fixed to `mcp.servers` +
  `disabled`, verified in re-run (correct enabled/disabled lists); (2) Windows link-mode PATH
  rewrite gap - link.sh now warns when the linked config keeps the ':' separator; (3) README tree
  count fixed. No re-review needed (mechanical, verified).
- Final: sandbox suite 15/15 PASS after remediation.

## Open questions / follow-ups
- Supply-chain pinning (plugins/@latest, npx -y unpinned MCPs, unpinned schema URL) - deferred.
- 36 agent/subagent frontmatter files still V1-style (V2 reads them; migrate later) - deferred.
- GLOBAL-MANIFEST full regeneration - deferred (marked historical instead).
- claude-mem plugin runtime compatibility on V2 unknown (V1-style hooks?); worker not running.
