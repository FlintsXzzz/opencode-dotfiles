# Security Policy

This is a personal OpenCode configuration bundle, not a versioned library -
there are no releases to support, only the current main branch.

## Reporting a Vulnerability

Report security issues privately via GitHub's "Report a vulnerability"
(Security Advisories) on this repository, or open an issue that contains no
sensitive details and ask for a private channel.

You can expect an initial acknowledgement as soon as the maintainer sees the
report, and an update once the issue is triaged (accepted, needs info, or
declined with reasoning).

## Scope and expectations

- Never commit real credentials. This bundle references secrets through
  `{file:...}` / `{env:...}` only; anything else is a bug worth reporting.
- `permissions` in `opencode.jsonc` denies reads of env files and secret
  stores. A rule that fails to match an actual secret location is a
  security-relevant bug.
- MCP servers, plugins and skills execute third-party code with your user
  privileges. Prefer pinned versions and review `@latest` entries before
  connecting a server to a real account.
- Out of scope: issues in upstream OpenCode itself, in third-party MCP
  servers/skills, or caused by deliberately disabling the permission rules.
