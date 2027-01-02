import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  MANAGED_STATE_FILE,
  applyPlan,
  assertSafeTarget,
  isSensitivePath,
  loadManifest,
  planOperations,
  readManagedState,
  resolveTargetSpecs,
  uninstallTarget,
} from "../lib/installer.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LINK_CLI = path.join(REPO_ROOT, "link.mjs");
const BOOTSTRAP_CLI = path.join(REPO_ROOT, "bootstrap.mjs");
const IS_WIN = process.platform === "win32";

const tempRoots = [];

function makeTempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempRoots.push(dir);
  return dir;
}

function canCreateFileSymlink(scratchDir) {
  if (!IS_WIN) return true;
  const src = path.join(scratchDir, "__sym_src.txt");
  const dst = path.join(scratchDir, "__sym_dst.txt");
  fs.writeFileSync(src, "probe", "utf8");
  try {
    fs.symlinkSync(src, dst, "file");
    return true;
  } catch {
    return false;
  } finally {
    try {
      fs.rmSync(dst, { force: true });
    } catch {}
    try {
      fs.rmSync(src, { force: true });
    } catch {}
  }
}

function runNode(scriptPath, args, { env = {}, cwd = REPO_ROOT } = {}) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd,
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
}

function createMinimalBundle(rootDir) {
  const bundleDir = path.join(rootDir, "bundle");
  fs.mkdirSync(bundleDir, { recursive: true });

  const portableSkills = [
    "clonedeps",
    "cloudflare",
    "codemap",
    "context7",
    "deepwork",
    "simplify",
    "task-management",
    "verification-planning",
    "worktrees",
  ];
  const opencodeSkills = ["oh-my-opencode-slim", "reflect", "session-forensics"];
  const vaultPointers = ["backend-category-pointer", "frontend-category-pointer"];

  for (const s of [...portableSkills, ...opencodeSkills, ...vaultPointers]) {
    const dir = path.join(bundleDir, "skills", s);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "SKILL.md"), `# ${s}\n`, "utf8");
  }

  fs.mkdirSync(path.join(bundleDir, "skill-libraries", "backend", "api"), { recursive: true });
  fs.writeFileSync(
    path.join(bundleDir, "skill-libraries", "backend", "api", "SKILL.md"),
    "# api\n",
    "utf8"
  );

  for (const dirName of ["agents", "agent", "command", "context", "plugins", "tool", "config"]) {
    const d = path.join(bundleDir, dirName);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "README.txt"), `${dirName}\n`, "utf8");
  }

  fs.writeFileSync(path.join(bundleDir, "AGENTS.md"), "# Agents\n", "utf8");
  fs.writeFileSync(path.join(bundleDir, "opencode.jsonc"), '{ "version": 2 }\n', "utf8");
  fs.writeFileSync(path.join(bundleDir, "oh-my-opencode-slim.json"), '{ "preset": "default" }\n', "utf8");
  fs.writeFileSync(path.join(bundleDir, "cli.json"), '{ "theme": "dark" }\n', "utf8");

  // Repo-internal excluded entries and an untracked stray file
  for (const exDir of [".github", ".opencode", ".slim", "snapshot", "profiles"]) {
    fs.mkdirSync(path.join(bundleDir, exDir), { recursive: true });
    fs.writeFileSync(path.join(bundleDir, exDir, "meta.txt"), "internal\n", "utf8");
  }
  fs.writeFileSync(path.join(bundleDir, "README.md"), "# Readme\n", "utf8");
  fs.writeFileSync(path.join(bundleDir, "SECURITY.md"), "# Security\n", "utf8");
  fs.writeFileSync(path.join(bundleDir, "preflight.py"), "print('ok')\n", "utf8");
  fs.writeFileSync(path.join(bundleDir, "UNTRACKED_TEMP.tmp"), "stray\n", "utf8");

  const manifest = {
    version: 1,
    tiers: {
      "portable-skills": { sourceDir: "skills", skills: portableSkills },
      "vault-pointers": {
        sourceDir: "skills",
        vault: "skill-libraries",
        skills: vaultPointers,
      },
      "opencode-native": {
        entries: [
          "AGENTS.md",
          "opencode.jsonc",
          "oh-my-opencode-slim.json",
          "cli.json",
          "agents",
          "agent",
          "command",
          "context",
          "plugins",
          "tool",
          "config",
        ],
        skillsSourceDir: "skills",
        skills: opencodeSkills,
      },
    },
    targets: {
      opencode: {
        defaultDir: "${XDG_CONFIG_HOME:-$HOME/.config}/opencode",
        includeNative: true,
        includePortableSkills: true,
        includeOpencodeSkills: true,
        includeVaultByDefault: true,
        skillsSubdir: "skills",
      },
      agents: {
        defaultDir: "$HOME/.agents/skills",
        includeNative: false,
        includePortableSkills: true,
        includeOpencodeSkills: false,
        includeVaultByDefault: false,
        skillsSubdir: "",
      },
      claude: {
        defaultDir: "$HOME/.claude/skills",
        includeNative: false,
        includePortableSkills: true,
        includeOpencodeSkills: false,
        includeVaultByDefault: false,
        skillsSubdir: "",
      },
      codex: {
        aliasOf: "agents",
        defaultDir: "$HOME/.agents/skills",
      },
      all: {
        composes: [
          { target: "agents", includePortableSkills: true, includeVault: false },
          {
            target: "opencode",
            includeNative: true,
            includePortableSkills: false,
            includeOpencodeSkills: true,
            includeVault: true,
          },
        ],
      },
    },
    excluded: [
      ".git",
      ".github",
      ".opencode",
      ".slim",
      "snapshot",
      "profiles",
      "preflight.py",
      "README.md",
      "SECURITY.md",
      "BOOTSTRAP.md",
      "package.json",
      "package-lock.json",
      ".gitignore",
      ".gitattributes",
      ".markdownlint.yaml",
      ".pre-commit-config.yaml",
      "link.mjs",
      "link.sh",
      "bootstrap.mjs",
      "dotfiles.manifest.json",
      "lib",
      "tests",
      ".env.example",
      "env.example",
      "env.sh.template",
      "tui.json",
      "node_modules",
    ],
  };

  fs.writeFileSync(
    path.join(bundleDir, "dotfiles.manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf8"
  );

  return bundleDir;
}

after(() => {
  for (const dir of tempRoots) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("AC1: Allowlist & --dry-run", () => {
  it("--dry-run --json performs zero disk writes and excludes repo-internal and untracked files", () => {
    const tmp = makeTempDir("dotfiles-ac1-");
    const targetDir = path.join(tmp, "opencode-dry");

    const res = runNode(LINK_CLI, ["--dry-run", "--json", "--config-dir", targetDir]);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(fs.existsSync(targetDir), false, "dry-run must not create targetDir");

    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.dryRun, true);
    assert.equal(parsed.targets.length, 1);

    const plannedLinks = new Set(parsed.targets[0].actions.link);
    assert.ok(plannedLinks.has("opencode.jsonc"));
    assert.ok(plannedLinks.has("skills/codemap"));
    assert.ok(plannedLinks.has("skills/backend-category-pointer"));
    assert.ok(plannedLinks.has("skill-libraries"));

    const forbidden = [
      ".github",
      ".slim",
      ".opencode",
      "snapshot",
      "profiles",
      "preflight.py",
      "README.md",
      "SECURITY.md",
      "BOOTSTRAP.md",
      "package.json",
      "lib",
      "tests",
      "tui.json",
      "UNTRACKED_TEMP.tmp",
    ];
    for (const item of forbidden) {
      assert.equal(plannedLinks.has(item), false, `excluded entry leaked: ${item}`);
    }
  });

  it("ignores untracked files added to bundle root and skills/", () => {
    const tmp = makeTempDir("dotfiles-ac1-bundle-");
    const bundleDir = createMinimalBundle(tmp);
    fs.mkdirSync(path.join(bundleDir, "skills", "stray-skill"), { recursive: true });
    const targetDir = path.join(tmp, "out");

    const specs = resolveTargetSpecs(bundleDir, { target: "opencode", configDir: targetDir });
    const plan = planOperations(bundleDir, specs[0], null, "auto");
    applyPlan(plan, { dryRun: false, mode: "auto" });

    assert.equal(fs.existsSync(path.join(targetDir, "UNTRACKED_TEMP.tmp")), false);
    assert.equal(fs.existsSync(path.join(targetDir, "README.md")), false);
    assert.equal(fs.existsSync(path.join(targetDir, ".github")), false);
    assert.equal(fs.existsSync(path.join(targetDir, "skills", "stray-skill")), false);
    assert.equal(fs.existsSync(path.join(targetDir, "opencode.jsonc")), true);
    assert.equal(fs.existsSync(path.join(targetDir, "skills", "backend-category-pointer")), true);
  });
});

describe("AC2: Multi-target isolation", () => {
  it("agents and claude install only 9 portable skills by default and support --with-vault", () => {
    const tmp = makeTempDir("dotfiles-ac2-");
    const agentsDir = path.join(tmp, "agents");
    const claudeDir = path.join(tmp, "claude");
    const claudeVaultDir = path.join(tmp, "claude-vault");

    const r1 = runNode(LINK_CLI, ["--target", "agents", "--config-dir", agentsDir, "--yes", "--json"]);
    assert.equal(r1.status, 0, r1.stderr);
    const agentsEntries = fs.readdirSync(agentsDir).filter((n) => n !== MANAGED_STATE_FILE).sort();
    assert.equal(agentsEntries.length, 9);
    assert.ok(agentsEntries.includes("codemap"));
    assert.equal(fs.existsSync(path.join(agentsDir, "opencode.jsonc")), false);
    assert.equal(fs.existsSync(path.join(agentsDir, "plugins")), false);
    assert.equal(fs.existsSync(path.join(agentsDir, "tool")), false);
    assert.equal(fs.existsSync(path.join(agentsDir, "synced")), false);
    assert.equal(fs.existsSync(path.join(agentsDir, "session-forensics")), false);

    const r2 = runNode(LINK_CLI, ["--target", "claude", "--config-dir", claudeDir, "--yes", "--json"]);
    assert.equal(r2.status, 0, r2.stderr);
    const claudeEntries = fs.readdirSync(claudeDir).filter((n) => n !== MANAGED_STATE_FILE).sort();
    assert.deepEqual(claudeEntries, agentsEntries);

    const r3 = runNode(LINK_CLI, [
      "--target",
      "claude",
      "--with-vault",
      "--config-dir",
      claudeVaultDir,
      "--yes",
      "--json",
    ]);
    assert.equal(r3.status, 0, r3.stderr);
    assert.equal(fs.existsSync(path.join(claudeVaultDir, "codemap")), true);
    assert.equal(fs.existsSync(path.join(claudeVaultDir, "backend-category-pointer")), true);
    assert.equal(fs.existsSync(path.join(claudeVaultDir, "skill-libraries", "backend")), true);
    assert.equal(fs.existsSync(path.join(claudeVaultDir, "opencode.jsonc")), false);
  });

  it("codex aliases ~/.agents/skills and --target all avoids duplicating portable skills in OpenCode", () => {
    const tmp = makeTempDir("dotfiles-ac2-all-");
    const fakeHome = path.join(tmp, "home");
    const fakeXdg = path.join(fakeHome, ".config");
    fs.mkdirSync(fakeHome, { recursive: true });

    const env = { HOME: fakeHome, USERPROFILE: fakeHome, XDG_CONFIG_HOME: fakeXdg };

    const codexDry = runNode(LINK_CLI, ["--target", "codex", "--dry-run", "--json"], { env });
    assert.equal(codexDry.status, 0, codexDry.stderr);
    const codexJson = JSON.parse(codexDry.stdout);
    assert.equal(
      path.resolve(codexJson.targets[0].targetDir),
      path.resolve(path.join(fakeHome, ".agents", "skills"))
    );

    const allRes = runNode(LINK_CLI, ["--target", "all", "--yes", "--json"], { env });
    assert.equal(allRes.status, 0, allRes.stderr);

    const agentsDir = path.join(fakeHome, ".agents", "skills");
    const opencodeDir = path.join(fakeXdg, "opencode");

    // 9 portable skills live in ~/.agents/skills
    const portable = loadManifest(REPO_ROOT).tiers["portable-skills"].skills;
    for (const s of portable) {
      assert.equal(fs.existsSync(path.join(agentsDir, s)), true, `missing portable skill ${s} in agents`);
      assert.equal(
        fs.existsSync(path.join(opencodeDir, "skills", s)),
        false,
        `portable skill ${s} should NOT be duplicated in opencode/skills under --target all`
      );
    }

    // OpenCode still gets native entries, OpenCode-only skills, and vault
    assert.equal(fs.existsSync(path.join(opencodeDir, "opencode.jsonc")), true);
    assert.equal(fs.existsSync(path.join(opencodeDir, "skills", "session-forensics")), true);
    assert.equal(fs.existsSync(path.join(opencodeDir, "skills", "backend-category-pointer")), true);
    assert.equal(fs.existsSync(path.join(opencodeDir, "skill-libraries", "backend")), true);
  });

  it("rejects --target all combined with --config-dir", () => {
    const tmp = makeTempDir("dotfiles-ac2-fail-");
    const res = runNode(LINK_CLI, ["--target", "all", "--config-dir", path.join(tmp, "x"), "--dry-run"]);
    assert.equal(res.status, 2);
    assert.match(res.stderr, /--config-dir.*--target all/i);
  });
});

describe("AC3: Idempotence, backup, broken bundle symlink relink, external symlink guard", () => {
  it("is idempotent on 2nd run, backs up user files once, relinks broken bundle symlinks, and backs up external symlinks even with identical bytes", () => {
    const tmp = makeTempDir("dotfiles-ac3-");
    const bundleDir = createMinimalBundle(tmp);
    const targetDir = path.join(tmp, "target");
    fs.mkdirSync(targetDir, { recursive: true });

    // 1) Pre-existing user file with different content -> should be backed up once
    fs.writeFileSync(path.join(targetDir, "cli.json"), '{ "custom": true }\n', "utf8");

    // 2) Broken symlink pointing inside bundle -> should relink cleanly (NOT backed up)
    fs.mkdirSync(path.join(targetDir, "skills"), { recursive: true });
    const tempVictim = path.join(bundleDir, "skills", "temp-broken-target");
    fs.mkdirSync(tempVictim, { recursive: true });
    fs.symlinkSync(
      tempVictim,
      path.join(targetDir, "skills", "codemap"),
      IS_WIN ? "junction" : "dir"
    );
    fs.rmSync(tempVictim, { recursive: true, force: true });

    // 3) External symlink pointing outside bundle with IDENTICAL content -> MUST NOT be skipped!
    const externalDir = path.join(tmp, "external");
    fs.mkdirSync(externalDir, { recursive: true });
    const externalFile = path.join(externalDir, "opencode.jsonc");
    fs.copyFileSync(path.join(bundleDir, "opencode.jsonc"), externalFile);

    const fileSymSupported = canCreateFileSymlink(tmp);
    if (fileSymSupported) {
      fs.symlinkSync(externalFile, path.join(targetDir, "opencode.jsonc"), "file");
    }

    // Also test external directory symlink/junction with identical contents (works on all Windows hosts)
    const externalSkill = path.join(externalDir, "deepwork");
    fs.cpSync(path.join(bundleDir, "skills", "deepwork"), externalSkill, { recursive: true });
    fs.symlinkSync(
      externalSkill,
      path.join(targetDir, "skills", "deepwork"),
      IS_WIN ? "junction" : "dir"
    );

    const specs = resolveTargetSpecs(bundleDir, { target: "opencode", configDir: targetDir });
    const plan1 = planOperations(bundleDir, specs[0], readManagedState(targetDir), "auto");

    assert.ok(plan1.actions.backup.some((e) => e.relDest === "cli.json"));
    assert.ok(
      plan1.actions.relink.some((e) => e.relDest === "skills/codemap"),
      "broken symlink into bundle must be classified as relink, not backup"
    );
    assert.ok(
      plan1.actions.backup.some((e) => e.relDest === "skills/deepwork"),
      "external directory symlink with identical content must be backed up, not skipped"
    );
    if (fileSymSupported) {
      assert.ok(
        plan1.actions.backup.some((e) => e.relDest === "opencode.jsonc"),
        "external file symlink with identical bytes must be backed up, not skipped"
      );
    }

    const applied1 = applyPlan(plan1, { dryRun: false, mode: "auto" });
    assert.ok(applied1.backups.some((b) => b.from.endsWith("cli.json")));
    assert.equal(
      applied1.backups.some((b) => b.from.endsWith("codemap")),
      false,
      "broken bundle symlink must not create a .bak.*"
    );

    // 2nd run: 100% idempotent, 0 new backups
    const backupsBefore = fs
      .readdirSync(targetDir)
      .filter((n) => n.includes(".bak."));
    const plan2 = planOperations(bundleDir, specs[0], readManagedState(targetDir), "auto");
    assert.equal(plan2.counts.link, 0);
    assert.equal(plan2.counts.relink, 0);
    assert.equal(plan2.counts["update-copy"], 0);
    assert.equal(plan2.counts.backup, 0);
    applyPlan(plan2, { dryRun: false, mode: "auto" });
    const backupsAfter = fs
      .readdirSync(targetDir)
      .filter((n) => n.includes(".bak."));
    assert.deepEqual(backupsAfter, backupsBefore);
  });
});

describe("AC4: --mode copy & Windows fallback hash-tracked updates", () => {
  it("updates unmodified managed copies without .bak.* spam and backs up user-edited copies", () => {
    const tmp = makeTempDir("dotfiles-ac4-");
    const bundleDir = createMinimalBundle(tmp);
    const targetDir = path.join(tmp, "copy-target");

    const specs = resolveTargetSpecs(bundleDir, { target: "opencode", configDir: targetDir });

    // Initial copy install
    const plan1 = planOperations(bundleDir, specs[0], readManagedState(targetDir), "copy");
    applyPlan(plan1, { dryRun: false, mode: "copy" });
    assert.equal(fs.lstatSync(path.join(targetDir, "cli.json")).isSymbolicLink(), false);
    assert.ok(readManagedState(targetDir).entries["cli.json"].sha256);

    // Re-run unchanged -> all skip
    const plan2 = planOperations(bundleDir, specs[0], readManagedState(targetDir), "copy");
    assert.equal(plan2.counts.skip, plan2.counts.total);

    // Bundle changes while local copy is unmodified -> update-copy, 0 backups
    fs.writeFileSync(path.join(bundleDir, "cli.json"), '{ "theme": "light" }\n', "utf8");
    const plan3 = planOperations(bundleDir, specs[0], readManagedState(targetDir), "copy");
    assert.ok(plan3.actions["update-copy"].some((e) => e.relDest === "cli.json"));
    assert.equal(plan3.counts.backup, 0);
    applyPlan(plan3, { dryRun: false, mode: "copy" });
    assert.equal(fs.readFileSync(path.join(targetDir, "cli.json"), "utf8"), '{ "theme": "light" }\n');
    assert.equal(
      fs.readdirSync(targetDir).filter((n) => n.includes(".bak.")).length,
      0
    );

    // User edits local copy -> backup first, then replace
    fs.writeFileSync(path.join(targetDir, "cli.json"), '{ "theme": "user-custom" }\n', "utf8");
    const plan4 = planOperations(bundleDir, specs[0], readManagedState(targetDir), "copy");
    assert.ok(plan4.actions.backup.some((e) => e.relDest === "cli.json"));
    const res4 = applyPlan(plan4, { dryRun: false, mode: "copy" });
    assert.equal(res4.backups.length, 1);
    assert.equal(fs.readFileSync(res4.backups[0].to, "utf8"), '{ "theme": "user-custom" }\n');
    assert.equal(fs.readFileSync(path.join(targetDir, "cli.json"), "utf8"), '{ "theme": "light" }\n');
  });

  if (IS_WIN) {
    it("uses directory junctions on Windows in auto mode", () => {
      const tmp = makeTempDir("dotfiles-ac4-win-");
      const bundleDir = createMinimalBundle(tmp);
      const targetDir = path.join(tmp, "win-agents");
      const specs = resolveTargetSpecs(bundleDir, { target: "agents", configDir: targetDir });
      const plan = planOperations(bundleDir, specs[0], null, "auto", "win32");
      applyPlan(plan, { dryRun: false, mode: "auto", platform: "win32" });

      const codemapDest = path.join(targetDir, "codemap");
      assert.equal(fs.lstatSync(codemapDest).isSymbolicLink(), true);
      assert.equal(fs.existsSync(path.join(codemapDest, "SKILL.md")), true);
    });
  }
});

describe("AC5: Safety guards & non-TTY confirmation", () => {
  it("rejects target === bundle (including Windows casing), target inside bundle, and bundle inside target", () => {
    const tmp = makeTempDir("dotfiles-ac5-");
    const bundleDir = path.join(tmp, "MyBundle");
    fs.mkdirSync(bundleDir, { recursive: true });

    assert.throws(() => assertSafeTarget(bundleDir, bundleDir), /bundle directory itself/i);
    assert.throws(
      () => assertSafeTarget("C:\\Users\\Test\\Bundle", "c:\\users\\test\\bundle", "win32"),
      /bundle directory itself/i
    );
    assert.throws(
      () => assertSafeTarget(bundleDir, path.join(bundleDir, "nested")),
      /inside the bundle/i
    );
    assert.throws(() => assertSafeTarget(bundleDir, tmp), /inside the target/i);
  });

  it("refuses non-TTY execution without --yes and performs zero disk writes", () => {
    const tmp = makeTempDir("dotfiles-ac5-tty-");
    const targetDir = path.join(tmp, "no-tty-target");

    const res = runNode(LINK_CLI, ["--target", "agents", "--config-dir", targetDir]);
    assert.equal(res.status, 1);
    assert.match(res.stderr, /--yes/);
    assert.equal(fs.existsSync(targetDir), false);
  });

  it("blocks sensitive file patterns while allowing *.example templates", () => {
    for (const bad of [
      ".env",
      ".env.local",
      "config/.env.production",
      "app.env.prod",
      "env.sh",
      "local-env.sh",
      "auth.json",
      "nested/auth.json",
      "cert.pem",
      "id_rsa",
      "id_rsa.pub",
      ".secrets/gh-token",
      ".aws/credentials",
      ".ssh/config",
    ]) {
      assert.equal(isSensitivePath(bad), true, `expected sensitive: ${bad}`);
    }

    for (const safe of [
      ".env.example",
      "app.env.example",
      "env.example",
      "env.sh.template",
      "opencode.jsonc",
      "skills/codemap",
    ]) {
      assert.equal(isSensitivePath(safe), false, `expected allowed: ${safe}`);
    }
  });
});

describe("AC6: Safe --uninstall", () => {
  it("removes only tracked managed entries and preserves unmanaged files & user-edited copies", () => {
    const tmp = makeTempDir("dotfiles-ac6-");
    const bundleDir = createMinimalBundle(tmp);
    const targetDir = path.join(tmp, "uninstall-target");

    // Install in copy mode so we can test both unmodified removal and user-edited preservation
    const specs = resolveTargetSpecs(bundleDir, { target: "opencode", configDir: targetDir });
    const plan = planOperations(bundleDir, specs[0], null, "copy");
    applyPlan(plan, { dryRun: false, mode: "copy" });

    // Add unmanaged user file and modify one managed copy
    const userFile = path.join(targetDir, "my-notes.txt");
    fs.writeFileSync(userFile, "keep me\n", "utf8");
    fs.writeFileSync(path.join(targetDir, "cli.json"), '{ "edited": true }\n', "utf8");

    // Uninstall dry-run modifies nothing
    const dryRes = uninstallTarget(targetDir, { dryRun: true, bundleDir });
    assert.ok(dryRes.removed.includes("opencode.jsonc"));
    assert.ok(dryRes.kept.some((k) => k.entry === "cli.json" && k.reason === "modified-copy"));
    assert.equal(fs.existsSync(path.join(targetDir, "opencode.jsonc")), true);

    // Apply uninstall
    const applied = uninstallTarget(targetDir, { dryRun: false, bundleDir });
    assert.equal(fs.existsSync(path.join(targetDir, "opencode.jsonc")), false);
    assert.equal(fs.existsSync(path.join(targetDir, "skills", "codemap")), false);
    assert.equal(fs.existsSync(userFile), true, "unmanaged user file must be preserved");
    assert.equal(
      fs.readFileSync(path.join(targetDir, "cli.json"), "utf8"),
      '{ "edited": true }\n',
      "user-edited managed copy must be preserved"
    );
    assert.ok(applied.kept.some((k) => k.entry === "cli.json"));

    // Clean uninstall on a fresh target deletes .dotfiles-managed.json cleanly
    const cleanTarget = path.join(tmp, "clean-uninstall");
    const cleanSpecs = resolveTargetSpecs(bundleDir, { target: "agents", configDir: cleanTarget });
    applyPlan(planOperations(bundleDir, cleanSpecs[0], null, "auto"), { dryRun: false, mode: "auto" });
    assert.equal(fs.existsSync(path.join(cleanTarget, MANAGED_STATE_FILE)), true);
    const cleanRes = uninstallTarget(cleanTarget, { dryRun: false, bundleDir });
    assert.equal(cleanRes.removed.length, 9);
    assert.equal(cleanRes.stateRemoved, true);
    assert.equal(fs.existsSync(path.join(cleanTarget, MANAGED_STATE_FILE)), false);
  });
});

describe("AC7: bootstrap.mjs against a temporary local Git repository", () => {
  it("supports dry-run with zero writes, clone + install, ff-only pull updates, and fails safely on dirty checkout", () => {
    const tmp = makeTempDir("dotfiles-ac7-");
    const upstreamRepo = createMinimalBundle(tmp);
    const checkoutDir = path.join(tmp, "checkout");
    const targetDir = path.join(tmp, "agents-target");

    const git = (cwd, args) =>
      execFileSync("git", args, {
        cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });

    git(upstreamRepo, ["init", "-b", "main"]);
    git(upstreamRepo, ["config", "user.email", "test@example.com"]);
    git(upstreamRepo, ["config", "user.name", "Test User"]);
    git(upstreamRepo, ["add", "."]);
    git(upstreamRepo, ["commit", "-m", "initial bundle"]);

    // 1) --dry-run creates nothing on disk
    const dryRes = runNode(BOOTSTRAP_CLI, [
      "--from",
      upstreamRepo,
      "--dir",
      checkoutDir,
      "--target",
      "agents",
      "--config-dir",
      targetDir,
      "--dry-run",
      "--json",
    ]);
    assert.equal(dryRes.status, 0, dryRes.stderr);
    assert.equal(fs.existsSync(checkoutDir), false, "bootstrap --dry-run must not clone");
    assert.equal(fs.existsSync(targetDir), false, "bootstrap --dry-run must not create target");
    const dryJson = JSON.parse(dryRes.stdout);
    assert.equal(dryJson.plannedClone, true);

    // 2) Clone + install
    const cloneRes = runNode(BOOTSTRAP_CLI, [
      "--from",
      upstreamRepo,
      "--dir",
      checkoutDir,
      "--target",
      "agents",
      "--config-dir",
      targetDir,
      "--yes",
      "--json",
    ]);
    assert.equal(cloneRes.status, 0, cloneRes.stderr);
    assert.equal(fs.existsSync(path.join(checkoutDir, "dotfiles.manifest.json")), true);
    assert.equal(fs.existsSync(path.join(targetDir, "codemap", "SKILL.md")), true);

    // 3) Add upstream commit -> fast-forward pull updates cleanly
    fs.writeFileSync(
      path.join(upstreamRepo, "skills", "codemap", "SKILL.md"),
      "# codemap v2\n",
      "utf8"
    );
    git(upstreamRepo, ["add", "skills/codemap/SKILL.md"]);
    git(upstreamRepo, ["commit", "-m", "update codemap skill"]);

    const pullRes = runNode(BOOTSTRAP_CLI, [
      "--from",
      upstreamRepo,
      "--dir",
      checkoutDir,
      "--target",
      "agents",
      "--config-dir",
      targetDir,
      "--yes",
      "--json",
    ]);
    assert.equal(pullRes.status, 0, pullRes.stderr);
    const pullJson = JSON.parse(pullRes.stdout);
    assert.equal(pullJson.gitAction, "ff-pulled");
    assert.equal(
      fs.readFileSync(path.join(checkoutDir, "skills", "codemap", "SKILL.md"), "utf8").trim(),
      "# codemap v2"
    );

    // 4) Dirty checkout fails safely without resetting changes
    const dirtyFile = path.join(checkoutDir, "skills", "codemap", "SKILL.md");
    fs.writeFileSync(dirtyFile, "# local dirty edit\n", "utf8");
    const dirtyRes = runNode(BOOTSTRAP_CLI, [
      "--from",
      upstreamRepo,
      "--dir",
      checkoutDir,
      "--target",
      "agents",
      "--config-dir",
      targetDir,
      "--yes",
    ]);
    assert.equal(dirtyRes.status, 1);
    assert.match(dirtyRes.stderr, /uncommitted changes/i);
    assert.equal(fs.readFileSync(dirtyFile, "utf8"), "# local dirty edit\n");
  });
});
