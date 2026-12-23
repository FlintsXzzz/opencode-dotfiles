# Security Policy

## Supported versions

This repository is a rolling dotfiles bundle. Only the latest commit on `main`
is supported; there are no versioned releases.

## Reporting a vulnerability

Report privately through GitHub's security advisory form:

<https://github.com/FlintsXzzz/opencode-dotfiles/security/advisories/new>

Do not open a public issue for a vulnerability.

You can expect an initial response within 7 days. If the report is accepted, a
fix lands on `main` and the advisory records the affected paths; if it is
declined, you get the reasoning.

## In scope

- A committed secret, token, or credential (report privately so it can be
  rotated and purged from history).
- Config that lets the model read files it is meant to be denied (`.env`,
  `~/.secrets`, SSH keys, `*.pem`). The intended boundary is the `permissions`
  block in `opencode.jsonc`.
- A plugin, tool, or skill script that can execute untrusted input.
- A malicious or compromised dependency pinned in `package-lock.json`.

## Out of scope

- `snapshot/` and `profiles/` are reference material copied from a machine
  config. They are data, not active configuration, and are expected to name
  services and paths from that machine.
- `plugins/*.disabled/` and `*.disabled` files are inert copies kept for
  reference; they are not loaded.

## Hardening already in place

- Secret and env-file reads are denied in `opencode.jsonc`.
- `env.sh`, `.env`, `node_modules/` and `service.json` are git-ignored.
- Runtime dependencies are pinned through `package-lock.json`; Dependabot and
  Renovate open update PRs.
