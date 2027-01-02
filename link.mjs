#!/usr/bin/env node
// Universal opencode-dotfiles linker (portable, zero external dependencies)
// Manifest-driven allowlist installer supporting OpenCode, ~/.agents/skills,
// Claude Code, Codex, and multi-target installs across Linux, macOS, and Windows.

import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import {
  InstallerError,
  VALID_MODES,
  VALID_TARGETS,
  applyPlan,
  formatResult,
  planOperations,
  readManagedState,
  resolveTargetSpecs,
  uninstallTarget,
} from "./lib/installer.mjs";

const BUNDLE_DIR = path.dirname(fileURLToPath(import.meta.url));

export function usage() {
  return `Usage: node link.mjs [options]

Install or uninstall opencode-dotfiles entries from dotfiles.manifest.json.

Options:
  --target <name>   Install target: ${VALID_TARGETS.join(" | ")} (default: opencode)
  --config-dir DIR  Override target directory (cannot be combined with --target all)
  --with-vault      Include the 111 category-pointer skills + skill-libraries vault
                    for non-OpenCode targets (agents, claude, codex)
  --mode <mode>     Install mode: ${VALID_MODES.join(" | ")} (default: auto)
  --uninstall       Remove only entries tracked in .dotfiles-managed.json
  --dry-run         Preview the plan without creating or modifying anything on disk
  --yes             Skip confirmation prompt (required in non-interactive shells)
  --json            Emit machine-readable JSON only to stdout
  -h, --help        Show this help and exit

Targets:
  opencode  \${XDG_CONFIG_HOME:-$HOME/.config}/opencode (full OpenCode config + skills + vault)
  agents    $HOME/.agents/skills (9 portable skills; add --with-vault for vault)
  claude    $HOME/.claude/skills (9 portable skills; add --with-vault for vault)
  codex     $HOME/.agents/skills (alias of agents; prevents duplicate installs)
  all       9 portable skills in $HOME/.agents/skills + OpenCode native/vault in
            \${XDG_CONFIG_HOME:-$HOME/.config}/opencode without duplicating portable skills

Examples:
  node link.mjs --dry-run
  node link.mjs --dry-run --json --target all
  node link.mjs --yes
  node link.mjs --yes --target agents
  node link.mjs --yes --target claude --with-vault
  node link.mjs --yes --target opencode --config-dir ./test-config --mode copy
  node link.mjs --yes --uninstall --target agents`;
}

export function parseLinkArgs(argv) {
  const opts = {
    help: false,
    yes: false,
    dryRun: false,
    json: false,
    withVault: false,
    uninstall: false,
    target: "opencode",
    configDir: "",
    mode: "auto",
  };

  const requireValue = (flag, idx) => {
    if (idx + 1 >= argv.length || !argv[idx + 1]) {
      throw new InstallerError(`Error: ${flag} requires a value`, {
        exitCode: 2,
        code: "MISSING_ARG_VALUE",
      });
    }
    return argv[idx + 1];
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "--yes") {
      opts.yes = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--json") {
      opts.json = true;
    } else if (arg === "--with-vault") {
      opts.withVault = true;
    } else if (arg === "--uninstall") {
      opts.uninstall = true;
    } else if (arg === "--target") {
      opts.target = requireValue("--target", i);
      i++;
    } else if (arg.startsWith("--target=")) {
      opts.target = arg.slice("--target=".length);
    } else if (arg === "--config-dir") {
      opts.configDir = requireValue("--config-dir", i);
      i++;
    } else if (arg.startsWith("--config-dir=")) {
      opts.configDir = arg.slice("--config-dir=".length);
    } else if (arg === "--mode") {
      opts.mode = requireValue("--mode", i);
      i++;
    } else if (arg.startsWith("--mode=")) {
      opts.mode = arg.slice("--mode=".length);
    } else {
      throw new InstallerError(`Unknown option: ${arg}`, {
        exitCode: 2,
        code: "UNKNOWN_OPTION",
      });
    }
  }

  if (!VALID_TARGETS.includes(opts.target)) {
    throw new InstallerError(
      `Invalid --target "${opts.target}". Valid targets: ${VALID_TARGETS.join(", ")}.`,
      { exitCode: 2, code: "INVALID_TARGET" }
    );
  }

  if (!VALID_MODES.includes(opts.mode)) {
    throw new InstallerError(
      `Invalid --mode "${opts.mode}". Valid modes: ${VALID_MODES.join(", ")}.`,
      { exitCode: 2, code: "INVALID_MODE" }
    );
  }

  return opts;
}

async function promptConfirm(promptText) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await new Promise((resolve) => rl.question(promptText, resolve));
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

export async function runLink(opts, { bundleDir = BUNDLE_DIR, env = process.env, platform = process.platform, isTTY = Boolean(process.stdin.isTTY) } = {}) {
  const specs = resolveTargetSpecs(
    bundleDir,
    {
      target: opts.target,
      configDir: opts.configDir,
      withVault: opts.withVault,
    },
    env,
    platform
  );

  if (opts.uninstall) {
    const dryResults = specs.map((spec) =>
      uninstallTarget(spec.targetDir, { dryRun: true, bundleDir, platform })
    );
    const totalToRemove = dryResults.reduce((acc, r) => acc + r.removed.length, 0);
    const anyStateToRemove = dryResults.some((r) => r.stateRemoved);

    if (opts.dryRun || (totalToRemove === 0 && !anyStateToRemove)) {
      return {
        ok: true,
        command: "link",
        operation: "uninstall",
        bundleDir: path.resolve(bundleDir),
        target: opts.target,
        dryRun: opts.dryRun,
        targets: dryResults,
      };
    }

    if (!opts.yes) {
      if (!isTTY) {
        throw new InstallerError(
          "No terminal available for confirmation; refusing to uninstall without --yes. Re-run with --yes to proceed or --dry-run to preview.",
          { exitCode: 1, code: "NON_TTY_NO_YES" }
        );
      }
      if (!opts.json) {
        console.log(
          formatResult(
            {
              ok: true,
              command: "link",
              operation: "uninstall",
              bundleDir: path.resolve(bundleDir),
              target: opts.target,
              dryRun: false,
              targets: dryResults,
            },
            { json: false }
          )
        );
      }
      const ok = await promptConfirm("Proceed with uninstall? [y/N] ");
      if (!ok) {
        throw new InstallerError("Aborted.", { exitCode: 1, code: "ABORTED" });
      }
    }

    const applied = specs.map((spec) =>
      uninstallTarget(spec.targetDir, { dryRun: false, bundleDir, platform })
    );
    return {
      ok: true,
      command: "link",
      operation: "uninstall",
      bundleDir: path.resolve(bundleDir),
      target: opts.target,
      dryRun: false,
      targets: applied,
    };
  }

  const plans = specs.map((spec) => {
    const state = readManagedState(spec.targetDir);
    return planOperations(bundleDir, spec, state, opts.mode, platform);
  });

  if (opts.dryRun) {
    const preview = plans.map((plan) => applyPlan(plan, { dryRun: true, mode: opts.mode, platform }));
    return {
      ok: true,
      command: "link",
      operation: "install",
      bundleDir: path.resolve(bundleDir),
      target: opts.target,
      mode: opts.mode,
      withVault: opts.withVault,
      dryRun: true,
      targets: preview,
    };
  }

  const totalChanges = plans.reduce(
    (acc, p) =>
      acc +
      p.parentActions.length +
      p.counts.link +
      p.counts.relink +
      p.counts["update-copy"] +
      p.counts.backup,
    0
  );

  if (totalChanges === 0) {
    const skipped = plans.map((plan) => applyPlan(plan, { dryRun: true, mode: opts.mode, platform }));
    for (const t of skipped) t.dryRun = false;
    return {
      ok: true,
      command: "link",
      operation: "install",
      bundleDir: path.resolve(bundleDir),
      target: opts.target,
      mode: opts.mode,
      withVault: opts.withVault,
      dryRun: false,
      targets: skipped,
    };
  }

  if (!opts.yes) {
    if (!isTTY) {
      throw new InstallerError(
        "No terminal available for confirmation; refusing to modify disk without --yes. Re-run with --yes to apply or --dry-run to preview.",
        { exitCode: 1, code: "NON_TTY_NO_YES" }
      );
    }
    if (!opts.json) {
      const preview = plans.map((plan) => applyPlan(plan, { dryRun: true, mode: opts.mode, platform }));
      console.log(
        formatResult(
          {
            ok: true,
            command: "link",
            operation: "install",
            bundleDir: path.resolve(bundleDir),
            target: opts.target,
            mode: opts.mode,
            withVault: opts.withVault,
            dryRun: false,
            targets: preview,
          },
          { json: false }
        )
      );
    }
    const ok = await promptConfirm("Proceed? [y/N] ");
    if (!ok) {
      throw new InstallerError("Aborted.", { exitCode: 1, code: "ABORTED" });
    }
  }

  const applied = plans.map((plan) => applyPlan(plan, { dryRun: false, mode: opts.mode, platform }));
  return {
    ok: true,
    command: "link",
    operation: "install",
    bundleDir: path.resolve(bundleDir),
    target: opts.target,
    mode: opts.mode,
    withVault: opts.withVault,
    dryRun: false,
    targets: applied,
  };
}

async function main() {
  let opts;
  try {
    opts = parseLinkArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(err.exitCode || 2);
  }

  if (opts.help) {
    console.log(usage());
    process.exit(0);
  }

  try {
    const result = await runLink(opts);
    console.log(formatResult(result, { json: opts.json }));
    process.exit(0);
  } catch (err) {
    if (opts.json) {
      console.error(
        JSON.stringify(
          {
            ok: false,
            error: err.message,
            code: err.code || "INSTALLER_ERROR",
          },
          null,
          2
        )
      );
    } else {
      console.error(`Error: ${err.message}`);
    }
    process.exit(err.exitCode || 1);
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  await main();
}
