#!/usr/bin/env node
// Universal opencode-dotfiles bootstrapper (zero external dependencies)
// Supports both "taruh link" (Git URL clone/sync) and "point it" (local bundle path).

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import {
  InstallerError,
  VALID_MODES,
  VALID_TARGETS,
  formatResult,
} from "./lib/installer.mjs";
import { runLink } from "./link.mjs";

const DEFAULT_REPO_URL = "https://github.com/FlintsXzzz/opencode-dotfiles";

function defaultCheckoutDir(env = process.env) {
  const home = env.HOME || env.USERPROFILE || os.homedir();
  const dataHome = env.XDG_DATA_HOME || path.join(home, ".local", "share");
  return path.join(dataHome, "opencode-dotfiles");
}

function usage() {
  return `Usage: node bootstrap.mjs [options]

Clone/update opencode-dotfiles from a Git URL or point directly at a local checkout,
then run the manifest-driven installer.

Bootstrap options:
  --from <url|path> Source Git URL or local path
                    (default: ${DEFAULT_REPO_URL})
  --dir <path>      Local checkout directory when cloning/updating
                    (default: \${XDG_DATA_HOME:-$HOME/.local/share}/opencode-dotfiles)
  --ref <ref>       Optional Git branch, tag, or commit SHA to check out

Installer options (forwarded):
  --target <name>   ${VALID_TARGETS.join(" | ")} (default: opencode)
  --config-dir DIR  Override target directory (cannot be combined with --target all)
  --with-vault      Include 111 category-pointer skills + skill-libraries vault
  --mode <mode>     ${VALID_MODES.join(" | ")} (default: auto)
  --uninstall       Remove only managed entries tracked in .dotfiles-managed.json
  --dry-run         Preview without cloning, pulling, or modifying disk
  --yes             Skip confirmation prompt (required in non-interactive shells)
  --json            Emit machine-readable JSON only to stdout
  -h, --help        Show this help and exit

Examples:
  # Preview cloning from GitHub and installing portable skills + OpenCode
  node bootstrap.mjs --from ${DEFAULT_REPO_URL} --target all --dry-run

  # Clone into a custom checkout dir and install for Claude Code
  node bootstrap.mjs --from ${DEFAULT_REPO_URL} --dir ~/src/opencode-dotfiles --target claude --yes

  # Point directly at an existing local checkout (no clone)
  node bootstrap.mjs --from ./opencode-dotfiles --target agents --dry-run --json`;
}

function parseBootstrapArgs(argv) {
  const opts = {
    help: false,
    from: DEFAULT_REPO_URL,
    fromExplicit: false,
    dir: "",
    dirExplicit: false,
    ref: "",
    target: "opencode",
    configDir: "",
    withVault: false,
    mode: "auto",
    uninstall: false,
    dryRun: false,
    yes: false,
    json: false,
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
    } else if (arg === "--from") {
      opts.from = requireValue("--from", i);
      opts.fromExplicit = true;
      i++;
    } else if (arg.startsWith("--from=")) {
      opts.from = arg.slice("--from=".length);
      opts.fromExplicit = true;
    } else if (arg === "--dir") {
      opts.dir = requireValue("--dir", i);
      opts.dirExplicit = true;
      i++;
    } else if (arg.startsWith("--dir=")) {
      opts.dir = arg.slice("--dir=".length);
      opts.dirExplicit = true;
    } else if (arg === "--ref") {
      opts.ref = requireValue("--ref", i);
      i++;
    } else if (arg.startsWith("--ref=")) {
      opts.ref = arg.slice("--ref=".length);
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
  if (opts.target === "all" && opts.configDir) {
    throw new InstallerError(
      "--config-dir cannot be combined with --target all. Run separate commands per target instead.",
      { exitCode: 2, code: "CONFIG_DIR_WITH_ALL" }
    );
  }
  if (opts.from.startsWith("-")) {
    throw new InstallerError(`Refusing unsafe --from value starting with "-": ${opts.from}`, {
      exitCode: 2,
      code: "UNSAFE_FROM",
    });
  }
  if (opts.ref && opts.ref.startsWith("-")) {
    throw new InstallerError(`Refusing unsafe --ref value starting with "-": ${opts.ref}`, {
      exitCode: 2,
      code: "UNSAFE_REF",
    });
  }

  return opts;
}

function isGitUrl(spec) {
  return /^(https?:\/\/|ssh:\/\/|file:\/\/|git@)/i.test(spec);
}

function isBareGitRepo(dirPath) {
  return (
    fs.existsSync(path.join(dirPath, "HEAD")) &&
    fs.existsSync(path.join(dirPath, "objects")) &&
    !fs.existsSync(path.join(dirPath, "dotfiles.manifest.json"))
  );
}

function runGit(args) {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (err) {
    const stderr = (err.stderr || err.message || "").toString().trim();
    throw new InstallerError(`git ${args.join(" ")} failed: ${stderr}`, {
      exitCode: 1,
      code: "GIT_ERROR",
    });
  }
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

async function ensureConfirmed(opts, isTTY, summaryText) {
  if (opts.yes) return;
  if (!isTTY) {
    throw new InstallerError(
      "No terminal available for confirmation; refusing to clone/update or modify disk without --yes. Re-run with --yes to proceed or --dry-run to preview.",
      { exitCode: 1, code: "NON_TTY_NO_YES" }
    );
  }
  if (!opts.json && summaryText) {
    console.log(summaryText);
  }
  const ok = await promptConfirm("Proceed? [y/N] ");
  if (!ok) {
    throw new InstallerError("Aborted.", { exitCode: 1, code: "ABORTED" });
  }
}

export async function runBootstrap(opts, { env = process.env, platform = process.platform, isTTY = Boolean(process.stdin.isTTY) } = {}) {
  const urlMode = isGitUrl(opts.from);

  // Direct local bundle ("point it") flow when --from is a local non-bare directory with manifest
  // and --dir was NOT explicitly requested for cloning into a separate checkout directory.
  if (!urlMode) {
    const resolvedFrom = path.resolve(opts.from);
    if (!fs.existsSync(resolvedFrom)) {
      throw new InstallerError(`Local --from path does not exist: ${resolvedFrom}`, {
        exitCode: 2,
        code: "LOCAL_FROM_MISSING",
      });
    }
    const stat = fs.statSync(resolvedFrom);
    if (!stat.isDirectory()) {
      throw new InstallerError(`Local --from path is not a directory: ${resolvedFrom}`, {
        exitCode: 2,
        code: "LOCAL_FROM_NOT_DIR",
      });
    }
    const hasManifest = fs.existsSync(path.join(resolvedFrom, "dotfiles.manifest.json"));
    const bare = isBareGitRepo(resolvedFrom);

    if (hasManifest && !bare && !opts.dirExplicit) {
      const linkResult = await runLink(opts, {
        bundleDir: resolvedFrom,
        env,
        platform,
        isTTY,
      });
      return {
        ...linkResult,
        command: "bootstrap",
        from: resolvedFrom,
        dir: resolvedFrom,
        ref: opts.ref || null,
        plannedClone: false,
        gitAction: "local-path",
      };
    }
  }

  // Clone / sync flow (Git URL or local git repo with explicit --dir)
  const checkoutDir = path.resolve(opts.dir || defaultCheckoutDir(env));
  const cloneSource = urlMode ? opts.from : path.resolve(opts.from);

  if (!fs.existsSync(checkoutDir)) {
    if (opts.dryRun) {
      return {
        ok: true,
        command: "bootstrap",
        operation: opts.uninstall ? "uninstall" : "install",
        from: cloneSource,
        dir: checkoutDir,
        ref: opts.ref || null,
        target: opts.target,
        mode: opts.mode,
        withVault: opts.withVault,
        dryRun: true,
        plannedClone: true,
        gitAction: "planned-clone",
        targets: [],
      };
    }

    await ensureConfirmed(
      opts,
      isTTY,
      `Will clone ${cloneSource} into ${checkoutDir} and run installer (target=${opts.target}, mode=${opts.mode}).`
    );

    fs.mkdirSync(path.dirname(checkoutDir), { recursive: true });
    runGit(["clone", "--", cloneSource, checkoutDir]);
    if (opts.ref) {
      runGit(["-C", checkoutDir, "checkout", opts.ref]);
    }

    const linkResult = await runLink(
      { ...opts, yes: true },
      { bundleDir: checkoutDir, env, platform, isTTY }
    );
    return {
      ...linkResult,
      command: "bootstrap",
      from: cloneSource,
      dir: checkoutDir,
      ref: opts.ref || null,
      plannedClone: false,
      gitAction: opts.ref ? `cloned-and-checked-out:${opts.ref}` : "cloned",
    };
  }

  // Checkout directory already exists: verify git repo & clean working tree
  let insideWorkTree = "";
  try {
    insideWorkTree = runGit(["-C", checkoutDir, "rev-parse", "--is-inside-work-tree"]);
  } catch {
    throw new InstallerError(
      `Checkout directory already exists and is not a Git repository: ${checkoutDir}`,
      { exitCode: 2, code: "DIR_NOT_GIT_REPO" }
    );
  }
  if (insideWorkTree !== "true") {
    throw new InstallerError(
      `Checkout directory is not a valid Git worktree: ${checkoutDir}`,
      { exitCode: 2, code: "DIR_NOT_GIT_REPO" }
    );
  }

  const porcelain = runGit(["-C", checkoutDir, "status", "--porcelain"]);
  if (porcelain.length > 0) {
    throw new InstallerError(
      `Checkout directory has uncommitted changes (${checkoutDir}); refusing to pull or reset. Commit, stash, or clean it first.`,
      { exitCode: 1, code: "DIRTY_CHECKOUT" }
    );
  }

  if (opts.dryRun) {
    const linkResult = await runLink(opts, {
      bundleDir: checkoutDir,
      env,
      platform,
      isTTY,
    });
    return {
      ...linkResult,
      command: "bootstrap",
      from: cloneSource,
      dir: checkoutDir,
      ref: opts.ref || null,
      plannedClone: false,
      plannedUpdate: true,
      gitAction: "planned-ff-pull",
    };
  }

  await ensureConfirmed(
    opts,
    isTTY,
    `Will fast-forward update ${checkoutDir} from origin and run installer (target=${opts.target}, mode=${opts.mode}).`
  );

  runGit(["-C", checkoutDir, "fetch", "--tags", "origin"]);
  if (opts.ref) {
    runGit(["-C", checkoutDir, "checkout", opts.ref]);
    let onBranch = false;
    try {
      runGit(["-C", checkoutDir, "symbolic-ref", "-q", "HEAD"]);
      onBranch = true;
    } catch {
      onBranch = false;
    }
    if (onBranch) {
      let hasUpstream = false;
      try {
        runGit(["-C", checkoutDir, "rev-parse", "--abbrev-ref", "@{u}"]);
        hasUpstream = true;
      } catch {
        hasUpstream = false;
      }
      if (hasUpstream) {
        runGit(["-C", checkoutDir, "pull", "--ff-only"]);
      }
    }
  } else {
    runGit(["-C", checkoutDir, "pull", "--ff-only"]);
  }

  const linkResult = await runLink(
    { ...opts, yes: true },
    { bundleDir: checkoutDir, env, platform, isTTY }
  );
  return {
    ...linkResult,
    command: "bootstrap",
    from: cloneSource,
    dir: checkoutDir,
    ref: opts.ref || null,
    plannedClone: false,
    gitAction: opts.ref ? `updated-and-checked-out:${opts.ref}` : "ff-pulled",
  };
}

async function main() {
  let opts;
  try {
    opts = parseBootstrapArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(err.exitCode || 2);
  }

  if (opts.help) {
    console.log(usage());
    process.exit(0);
  }

  try {
    const result = await runBootstrap(opts);
    console.log(formatResult(result, { json: opts.json }));
    process.exit(0);
  } catch (err) {
    if (opts.json) {
      console.error(
        JSON.stringify(
          {
            ok: false,
            error: err.message,
            code: err.code || "BOOTSTRAP_ERROR",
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
