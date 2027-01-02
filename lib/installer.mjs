// Universal opencode-dotfiles installer engine (zero external dependencies)

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const MANAGED_STATE_FILE = ".dotfiles-managed.json";
export const VALID_TARGETS = Object.freeze(["opencode", "agents", "claude", "codex", "all"]);
export const VALID_MODES = Object.freeze(["auto", "link", "copy"]);

export class InstallerError extends Error {
  constructor(message, { exitCode = 1, code = "INSTALLER_ERROR" } = {}) {
    super(message);
    this.name = "InstallerError";
    this.exitCode = exitCode;
    this.code = code;
  }
}

function stripWinLongPrefix(p, platform = process.platform) {
  if (platform === "win32" && typeof p === "string" && p.startsWith("\\\\?\\")) {
    return p.slice(4);
  }
  return p;
}

export function normalizePath(p, platform = process.platform) {
  const cleaned = stripWinLongPrefix(p, platform);
  const pathImpl = platform === "win32" ? path.win32 : path.posix;
  // Use native path.resolve when matching host platform so relative paths resolve against cwd;
  // otherwise resolve with the target platform's path module for cross-platform unit tests.
  let resolved =
    platform === process.platform
      ? path.resolve(cleaned)
      : pathImpl.resolve(cleaned);
  const sep = platform === "win32" ? "\\" : "/";
  if (platform === "win32") {
    if (resolved.length > 3 && resolved.endsWith(sep)) {
      resolved = resolved.slice(0, -1);
    }
    return resolved.toLowerCase();
  }
  if (resolved.length > 1 && resolved.endsWith(sep)) {
    resolved = resolved.slice(0, -1);
  }
  return resolved;
}

function withTrailingSep(normPath, platform = process.platform) {
  const sep = platform === "win32" ? "\\" : "/";
  return normPath.endsWith(sep) ? normPath : normPath + sep;
}

function lstatOrNull(p) {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
}

function realpathOrNull(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}

function readlinkResolved(dest, platform = process.platform) {
  const raw = stripWinLongPrefix(fs.readlinkSync(dest), platform);
  return path.resolve(path.dirname(dest), raw);
}

function removeSymlinkOrEntry(targetPath, platform = process.platform) {
  const st = lstatOrNull(targetPath);
  if (!st) return;
  if (st.isSymbolicLink()) {
    try {
      fs.unlinkSync(targetPath);
    } catch (err) {
      // On Windows, directory junctions may require rmdirSync depending on runtime/FS.
      if (platform === "win32" && (err.code === "EPERM" || err.code === "EISDIR")) {
        fs.rmdirSync(targetPath);
      } else {
        throw err;
      }
    }
    return;
  }
  if (st.isDirectory()) {
    fs.rmSync(targetPath, { recursive: true, force: true });
  } else {
    fs.unlinkSync(targetPath);
  }
}

/**
 * Hard guard rejecting sensitive paths:
 * .env, *.env.* (except *.example), *env.sh, auth.json, *.pem, id_rsa*, .secrets, .aws, .ssh
 */
export function isSensitivePath(relPath) {
  if (typeof relPath !== "string" || !relPath.trim()) return false;
  const normalized = relPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!normalized) return false;

  const segments = normalized.split("/").filter(Boolean);
  for (const seg of segments) {
    const lower = seg.toLowerCase();
    if (lower === ".secrets" || lower === ".aws" || lower === ".ssh") {
      return true;
    }
  }

  const base = segments[segments.length - 1].toLowerCase();
  if (base === "auth.json") return true;
  if (base.endsWith(".pem")) return true;
  if (base.startsWith("id_rsa")) return true;
  if (base === "env.sh" || base.endsWith("env.sh")) return true;
  if (base === ".env") return true;
  if (base.endsWith(".env")) return true;
  if (base.startsWith(".env.") || base.includes(".env.")) {
    if (base.endsWith(".example")) return false;
    return true;
  }
  return false;
}

/**
 * Rejects target === bundle, target inside bundle, and bundle inside target.
 * Case-insensitive on Windows. Throws InstallerError with exitCode 2.
 */
export function assertSafeTarget(bundleDir, targetDir, platform = process.platform) {
  const checks = [[bundleDir, targetDir]];
  const realBundle = realpathOrNull(bundleDir);
  const realTarget = realpathOrNull(targetDir);
  if (realBundle && realTarget) {
    checks.push([realBundle, realTarget]);
  } else if (realBundle) {
    checks.push([realBundle, targetDir]);
  } else if (realTarget) {
    checks.push([bundleDir, realTarget]);
  }

  for (const [b, t] of checks) {
    const normB = normalizePath(b, platform);
    const normT = normalizePath(t, platform);
    if (normT === normB) {
      throw new InstallerError(
        `Refusing to install: target directory (${targetDir}) is the bundle directory itself.`,
        { exitCode: 2, code: "UNSAFE_TARGET_SELF" }
      );
    }
    if (normT.startsWith(withTrailingSep(normB, platform))) {
      throw new InstallerError(
        `Refusing to install: target directory (${targetDir}) is inside the bundle directory (${bundleDir}).`,
        { exitCode: 2, code: "UNSAFE_TARGET_INSIDE_BUNDLE" }
      );
    }
    if (normB.startsWith(withTrailingSep(normT, platform))) {
      throw new InstallerError(
        `Refusing to install: bundle directory (${bundleDir}) is inside the target directory (${targetDir}).`,
        { exitCode: 2, code: "UNSAFE_BUNDLE_INSIDE_TARGET" }
      );
    }
  }
}

export function loadManifest(bundleDir) {
  const manifestPath = path.join(bundleDir, "dotfiles.manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new InstallerError(
      `Manifest not found at ${manifestPath}. Ensure you are pointing at a valid opencode-dotfiles bundle.`,
      { exitCode: 2, code: "MANIFEST_MISSING" }
    );
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (err) {
    throw new InstallerError(
      `Failed to parse ${manifestPath}: ${err.message}`,
      { exitCode: 2, code: "MANIFEST_INVALID_JSON" }
    );
  }

  if (manifest.version !== 1) {
    throw new InstallerError(
      `Unsupported manifest version: ${manifest.version} (expected 1).`,
      { exitCode: 2, code: "MANIFEST_UNSUPPORTED_VERSION" }
    );
  }

  const requiredTiers = ["portable-skills", "vault-pointers", "opencode-native"];
  for (const tierName of requiredTiers) {
    if (!manifest.tiers || typeof manifest.tiers[tierName] !== "object") {
      throw new InstallerError(
        `Manifest is missing required tier "${tierName}".`,
        { exitCode: 2, code: "MANIFEST_MISSING_TIER" }
      );
    }
  }

  if (!Array.isArray(manifest.excluded)) {
    throw new InstallerError(
      `Manifest is missing required "excluded" array.`,
      { exitCode: 2, code: "MANIFEST_MISSING_EXCLUDED" }
    );
  }

  const excludedSet = new Set(manifest.excluded);
  const checkEntry = (relPath) => {
    if (isSensitivePath(relPath)) {
      throw new InstallerError(
        `Manifest contains sensitive path "${relPath}"; refusing to proceed.`,
        { exitCode: 2, code: "SENSITIVE_PATH" }
      );
    }
    const top = relPath.split("/")[0];
    if (excludedSet.has(top)) {
      throw new InstallerError(
        `Manifest entry "${relPath}" overlaps with excluded entry "${top}".`,
        { exitCode: 2, code: "MANIFEST_EXCLUDED_OVERLAP" }
      );
    }
  };

  for (const entry of manifest.tiers["opencode-native"].entries || []) {
    checkEntry(entry);
  }
  for (const skill of manifest.tiers["opencode-native"].skills || []) {
    checkEntry(`${manifest.tiers["opencode-native"].skillsSourceDir || "skills"}/${skill}`);
  }
  for (const skill of manifest.tiers["portable-skills"].skills || []) {
    checkEntry(`${manifest.tiers["portable-skills"].sourceDir || "skills"}/${skill}`);
  }
  for (const skill of manifest.tiers["vault-pointers"].skills || []) {
    checkEntry(`${manifest.tiers["vault-pointers"].sourceDir || "skills"}/${skill}`);
  }
  if (manifest.tiers["vault-pointers"].vault) {
    checkEntry(manifest.tiers["vault-pointers"].vault);
  }

  return manifest;
}

export function computeEntryHash(entryPath) {
  const st = lstatOrNull(entryPath);
  if (!st || st.isSymbolicLink()) return null;

  const hash = crypto.createHash("sha256");
  if (st.isFile()) {
    hash.update("file\0");
    hash.update(fs.readFileSync(entryPath));
    return hash.digest("hex");
  }

  if (st.isDirectory()) {
    hash.update("dir\0");
    const walk = (dir, relPrefix) => {
      const names = fs.readdirSync(dir).sort();
      for (const name of names) {
        const full = path.join(dir, name);
        const rel = relPrefix ? `${relPrefix}/${name}` : name;
        const childStat = fs.lstatSync(full);
        if (childStat.isSymbolicLink()) {
          hash.update(`link\0${rel}\0${fs.readlinkSync(full)}\0`);
        } else if (childStat.isDirectory()) {
          hash.update(`dir\0${rel}\0`);
          walk(full, rel);
        } else if (childStat.isFile()) {
          hash.update(`file\0${rel}\0`);
          hash.update(fs.readFileSync(full));
          hash.update("\0");
        }
      }
    };
    walk(entryPath, "");
    return hash.digest("hex");
  }

  return null;
}

export function readManagedState(targetDir) {
  const statePath = path.join(targetDir, MANAGED_STATE_FILE);
  if (!fs.existsSync(statePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, "utf8"));
    if (parsed && typeof parsed === "object" && parsed.entries && typeof parsed.entries === "object") {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function resolveHomeDir(env = process.env) {
  return env.HOME || env.USERPROFILE || os.homedir();
}

function resolveDefaultTargetDir(targetName, env = process.env) {
  const home = resolveHomeDir(env);
  if (targetName === "opencode") {
    const xdg = env.XDG_CONFIG_HOME || path.join(home, ".config");
    return path.join(xdg, "opencode");
  }
  if (targetName === "agents" || targetName === "codex") {
    return path.join(home, ".agents", "skills");
  }
  if (targetName === "claude") {
    return path.join(home, ".claude", "skills");
  }
  throw new InstallerError(`Unknown target: ${targetName}`, {
    exitCode: 2,
    code: "UNKNOWN_TARGET",
  });
}

function buildTargetSpec(bundleDir, manifest, cfg, targetDir, requestedTarget, platform) {
  const resolvedTargetDir = path.resolve(targetDir);
  assertSafeTarget(bundleDir, resolvedTargetDir, platform);

  const entries = [];
  const seenDest = new Set();

  const addEntry = (relSrc, relDest, tier) => {
    const posixSrc = relSrc.replace(/\\/g, "/");
    const posixDest = relDest.replace(/\\/g, "/");
    if (isSensitivePath(posixSrc) || isSensitivePath(posixDest)) {
      throw new InstallerError(
        `Refusing to include sensitive path "${posixSrc}" -> "${posixDest}".`,
        { exitCode: 2, code: "SENSITIVE_PATH" }
      );
    }
    if (seenDest.has(posixDest)) return;
    seenDest.add(posixDest);

    const src = path.join(bundleDir, ...posixSrc.split("/"));
    const srcStat = lstatOrNull(src);
    if (!srcStat) {
      throw new InstallerError(
        `Manifest source entry does not exist in bundle: ${posixSrc}`,
        { exitCode: 2, code: "MISSING_SOURCE_ENTRY" }
      );
    }
    const entryKind = srcStat.isDirectory() ? "dir" : "file";
    const dest = path.join(resolvedTargetDir, ...posixDest.split("/"));
    entries.push({
      name: posixDest,
      relSrc: posixSrc,
      relDest: posixDest,
      src,
      dest,
      tier,
      entryKind,
    });
  };

  const nativeTier = manifest.tiers["opencode-native"];
  const portableTier = manifest.tiers["portable-skills"];
  const vaultTier = manifest.tiers["vault-pointers"];
  const skillsPrefix = cfg.skillsSubdir ? `${cfg.skillsSubdir}/` : "";

  if (cfg.includeNative) {
    for (const entry of nativeTier.entries) {
      addEntry(entry, entry, "opencode-native");
    }
  }

  if (cfg.includePortableSkills) {
    const srcBase = portableTier.sourceDir || "skills";
    for (const skill of portableTier.skills) {
      addEntry(`${srcBase}/${skill}`, `${skillsPrefix}${skill}`, "portable-skills");
    }
  }

  if (cfg.includeOpencodeSkills) {
    const srcBase = nativeTier.skillsSourceDir || "skills";
    for (const skill of nativeTier.skills) {
      addEntry(`${srcBase}/${skill}`, `${skillsPrefix}${skill}`, "opencode-native");
    }
  }

  if (cfg.includeVault) {
    const srcBase = vaultTier.sourceDir || "skills";
    for (const skill of vaultTier.skills) {
      addEntry(`${srcBase}/${skill}`, `${skillsPrefix}${skill}`, "vault-pointers");
    }
    if (vaultTier.vault) {
      addEntry(vaultTier.vault, vaultTier.vault, "vault-pointers");
    }
  }

  entries.sort((a, b) => a.relDest.localeCompare(b.relDest));

  return {
    target: cfg.targetName,
    requestedTarget,
    targetDir: resolvedTargetDir,
    entries,
  };
}

export function resolveTargetSpecs(
  bundleDir,
  options = {},
  env = process.env,
  platform = process.platform
) {
  const manifest = loadManifest(bundleDir);
  const requestedTarget = options.target || "opencode";
  const configDir = options.configDir || "";
  const withVault = Boolean(options.withVault);

  if (!VALID_TARGETS.includes(requestedTarget)) {
    throw new InstallerError(
      `Invalid --target "${requestedTarget}". Valid targets: ${VALID_TARGETS.join(", ")}.`,
      { exitCode: 2, code: "INVALID_TARGET" }
    );
  }

  if (requestedTarget === "all" && configDir) {
    throw new InstallerError(
      `--config-dir cannot be combined with --target all because --target all installs to multiple target directories (${resolveDefaultTargetDir("agents", env)} and ${resolveDefaultTargetDir("opencode", env)}). Run separate commands with --target <name> --config-dir <dir> instead.`,
      { exitCode: 2, code: "CONFIG_DIR_WITH_ALL" }
    );
  }

  if (requestedTarget === "all") {
    const allCfg = manifest.targets.all;
    return allCfg.composes.map((part) => {
      const baseCfg = manifest.targets[part.target];
      const targetDir = resolveDefaultTargetDir(part.target, env);
      return buildTargetSpec(
        bundleDir,
        manifest,
        {
          targetName: part.target,
          skillsSubdir: baseCfg.skillsSubdir || "",
          includeNative: Boolean(part.includeNative),
          includePortableSkills: Boolean(part.includePortableSkills),
          includeOpencodeSkills: Boolean(part.includeOpencodeSkills),
          includeVault: Boolean(part.includeVault),
        },
        targetDir,
        requestedTarget,
        platform
      );
    });
  }

  const rawCfg = manifest.targets[requestedTarget];
  const canonicalTarget = rawCfg.aliasOf || requestedTarget;
  const targetCfg = manifest.targets[canonicalTarget];
  const targetDir = configDir || resolveDefaultTargetDir(canonicalTarget, env);

  return [
    buildTargetSpec(
      bundleDir,
      manifest,
      {
        targetName: canonicalTarget,
        skillsSubdir: targetCfg.skillsSubdir || "",
        includeNative: Boolean(targetCfg.includeNative),
        includePortableSkills: Boolean(targetCfg.includePortableSkills),
        includeOpencodeSkills: Boolean(targetCfg.includeOpencodeSkills),
        includeVault: Boolean(targetCfg.includeVaultByDefault || withVault),
      },
      targetDir,
      requestedTarget,
      platform
    ),
  ];
}

function getBundlePrefixes(bundleDir, platform = process.platform) {
  const prefixes = [withTrailingSep(normalizePath(bundleDir, platform), platform)];
  const realBundle = realpathOrNull(bundleDir);
  if (realBundle) {
    const realPrefix = withTrailingSep(normalizePath(realBundle, platform), platform);
    if (!prefixes.includes(realPrefix)) prefixes.push(realPrefix);
  }
  return prefixes;
}

export function symlinkPointsIntoBundle(linkPath, bundleDir, platform = process.platform) {
  const st = lstatOrNull(linkPath);
  if (!st || !st.isSymbolicLink()) return false;
  const prefixes = getBundlePrefixes(bundleDir, platform);

  try {
    const resolvedFromReadlink = normalizePath(readlinkResolved(linkPath, platform), platform);
    for (const prefix of prefixes) {
      if (resolvedFromReadlink.startsWith(prefix) || withTrailingSep(resolvedFromReadlink, platform) === prefix) {
        return true;
      }
    }
  } catch {
    // Fall through to realpath check
  }

  const realTarget = realpathOrNull(linkPath);
  if (realTarget) {
    const normReal = normalizePath(realTarget, platform);
    for (const prefix of prefixes) {
      if (normReal.startsWith(prefix) || withTrailingSep(normReal, platform) === prefix) {
        return true;
      }
    }
  }

  return false;
}

function isExactLink(dest, src, platform = process.platform) {
  const st = lstatOrNull(dest);
  if (!st || !st.isSymbolicLink()) return false;
  const realDest = realpathOrNull(dest);
  const realSrc = realpathOrNull(src);
  if (!realDest || !realSrc) return false;
  return normalizePath(realDest, platform) === normalizePath(realSrc, platform);
}

function sameRegularFileContent(dest, src) {
  const destStat = lstatOrNull(dest);
  const srcStat = lstatOrNull(src);
  if (!destStat || !srcStat) return false;
  if (destStat.isSymbolicLink() || srcStat.isSymbolicLink()) return false;
  if (!destStat.isFile() || !srcStat.isFile()) return false;
  if (destStat.size !== srcStat.size) return false;
  return fs.readFileSync(dest).equals(fs.readFileSync(src));
}

export function planOperations(
  bundleDir,
  targetSpec,
  state = null,
  mode = "auto",
  platform = process.platform
) {
  if (!VALID_MODES.includes(mode)) {
    throw new InstallerError(
      `Invalid --mode "${mode}". Valid modes: ${VALID_MODES.join(", ")}.`,
      { exitCode: 2, code: "INVALID_MODE" }
    );
  }

  assertSafeTarget(bundleDir, targetSpec.targetDir, platform);

  const actions = {
    link: [],
    relink: [],
    "update-copy": [],
    skip: [],
    backup: [],
  };

  // Detect intermediate parent directories (e.g., <targetDir>/skills) that are symlinks or files.
  // If <targetDir>/skills is a symlink into bundleDir (from legacy whole-dir linking),
  // we must NOT stat through it into bundleDir; instead we schedule replacing that parent symlink.
  const parentActions = [];
  const replacedParents = new Set();
  const checkedParents = new Set();

  for (const entry of targetSpec.entries) {
    const parts = entry.relDest.split("/");
    for (let i = 1; i < parts.length; i++) {
      const parentRel = parts.slice(0, i).join("/");
      if (checkedParents.has(parentRel)) continue;
      checkedParents.add(parentRel);
      const parentPath = path.join(targetSpec.targetDir, ...parts.slice(0, i));
      const parentStat = lstatOrNull(parentPath);
      if (!parentStat) continue;
      if (parentStat.isSymbolicLink()) {
        if (symlinkPointsIntoBundle(parentPath, bundleDir, platform)) {
          parentActions.push({
            parentRel,
            parentPath,
            action: "replace-bundle-symlink",
          });
        } else {
          parentActions.push({
            parentRel,
            parentPath,
            action: "backup-parent",
          });
        }
        replacedParents.add(parentRel);
      } else if (!parentStat.isDirectory()) {
        parentActions.push({
          parentRel,
          parentPath,
          action: "backup-parent",
        });
        replacedParents.add(parentRel);
      }
    }
  }

  const isUnderReplacedParent = (relDest) => {
    for (const parentRel of replacedParents) {
      if (relDest.startsWith(`${parentRel}/`)) return true;
    }
    return false;
  };

  const managedEntries = state?.entries || {};

  for (const entry of targetSpec.entries) {
    if (isSensitivePath(entry.relSrc) || isSensitivePath(entry.relDest)) {
      throw new InstallerError(
        `Refusing to plan sensitive path "${entry.relSrc}".`,
        { exitCode: 2, code: "SENSITIVE_PATH" }
      );
    }

    if (isUnderReplacedParent(entry.relDest)) {
      actions.link.push(entry);
      continue;
    }

    const destStat = lstatOrNull(entry.dest);
    const managed = managedEntries[entry.relDest] || null;

    if (!destStat) {
      actions.link.push(entry);
      continue;
    }

    if (destStat.isSymbolicLink()) {
      if (mode === "copy") {
        if (symlinkPointsIntoBundle(entry.dest, bundleDir, platform)) {
          actions.relink.push(entry);
        } else {
          actions.backup.push(entry);
        }
      } else if (isExactLink(entry.dest, entry.src, platform)) {
        actions.skip.push(entry);
      } else if (symlinkPointsIntoBundle(entry.dest, bundleDir, platform)) {
        actions.relink.push(entry);
      } else {
        // External symlink pointing outside bundle: never skip even if target bytes match!
        actions.backup.push(entry);
      }
      continue;
    }

    // Destination exists as a regular file or real directory (NOT a symlink).
    if (managed && managed.mode === "copy" && managed.sha256) {
      const currentHash = computeEntryHash(entry.dest);
      const srcHash = computeEntryHash(entry.src);

      if (mode === "link") {
        if (currentHash === managed.sha256) {
          actions.relink.push(entry);
        } else {
          actions.backup.push(entry);
        }
        continue;
      }

      if (currentHash === srcHash) {
        if (mode === "copy" || managed.fallback || platform === "win32") {
          actions.skip.push(entry);
        } else {
          actions.relink.push(entry);
        }
        continue;
      }

      if (currentHash === managed.sha256) {
        actions["update-copy"].push(entry);
        continue;
      }

      // User modified the managed copy -> back up first!
      actions.backup.push(entry);
      continue;
    }

    // Unmanaged regular file or real directory.
    if (
      (mode === "copy" || (mode === "auto" && platform === "win32")) &&
      sameRegularFileContent(entry.dest, entry.src)
    ) {
      actions.skip.push(entry);
    } else {
      actions.backup.push(entry);
    }
  }

  return {
    bundleDir: path.resolve(bundleDir),
    target: targetSpec.target,
    requestedTarget: targetSpec.requestedTarget,
    targetDir: targetSpec.targetDir,
    mode,
    parentActions,
    actions,
    counts: {
      link: actions.link.length,
      relink: actions.relink.length,
      "update-copy": actions["update-copy"].length,
      skip: actions.skip.length,
      backup: actions.backup.length,
      total: targetSpec.entries.length,
    },
  };
}

function makeBackupPath(targetPath) {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace("T", "-")
    .slice(0, 15);
  let candidate = `${targetPath}.bak.${stamp}`;
  let suffix = 2;
  while (lstatOrNull(candidate)) {
    candidate = `${targetPath}.bak.${stamp}-${suffix++}`;
  }
  return candidate;
}

function copyEntry(src, dest, entryKind) {
  if (entryKind === "dir") {
    fs.cpSync(src, dest, { recursive: true });
  } else {
    fs.copyFileSync(src, dest);
  }
}

function installEntry(src, dest, entryKind, mode, platform = process.platform) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });

  if (mode === "copy") {
    copyEntry(src, dest, entryKind);
    return {
      mode: "copy",
      fallback: false,
      sha256: computeEntryHash(dest),
    };
  }

  const linkType = entryKind === "dir" ? (platform === "win32" ? "junction" : "dir") : "file";
  try {
    fs.symlinkSync(src, dest, linkType);
    return {
      mode: "link",
      linkType,
      fallback: false,
    };
  } catch (err) {
    if (
      mode === "auto" &&
      platform === "win32" &&
      entryKind === "file" &&
      (err.code === "EPERM" || err.code === "EACCES" || err.code === "EINVAL")
    ) {
      fs.copyFileSync(src, dest);
      return {
        mode: "copy",
        fallback: true,
        sha256: computeEntryHash(dest),
      };
    }
    throw err;
  }
}

export function applyPlan(plan, options = {}) {
  const dryRun = Boolean(options.dryRun);
  const mode = options.mode || plan.mode || "auto";
  const platform = options.platform || process.platform;

  if (dryRun) {
    return {
      target: plan.target,
      targetDir: plan.targetDir,
      mode,
      dryRun: true,
      parentActions: plan.parentActions.map((p) => ({
        parentRel: p.parentRel,
        action: p.action,
      })),
      counts: { ...plan.counts },
      actions: {
        link: plan.actions.link.map((e) => e.relDest),
        relink: plan.actions.relink.map((e) => e.relDest),
        "update-copy": plan.actions["update-copy"].map((e) => e.relDest),
        skip: plan.actions.skip.map((e) => e.relDest),
        backup: plan.actions.backup.map((e) => e.relDest),
      },
      backups: [],
      fallbacks: [],
    };
  }

  const hasChanges =
    plan.parentActions.length > 0 ||
    plan.actions.link.length > 0 ||
    plan.actions.relink.length > 0 ||
    plan.actions["update-copy"].length > 0 ||
    plan.actions.backup.length > 0;

  const existingState = readManagedState(plan.targetDir);
  const nextState = {
    version: 1,
    bundleDir: plan.bundleDir,
    target: plan.target,
    updatedAt: new Date().toISOString(),
    entries: { ...(existingState?.entries || {}) },
  };

  const backups = [];
  const fallbacks = [];

  if (hasChanges) {
    fs.mkdirSync(plan.targetDir, { recursive: true });
  }

  for (const parentAct of plan.parentActions) {
    if (parentAct.action === "replace-bundle-symlink") {
      removeSymlinkOrEntry(parentAct.parentPath, platform);
      fs.mkdirSync(parentAct.parentPath, { recursive: true });
    } else if (parentAct.action === "backup-parent") {
      const backup = makeBackupPath(parentAct.parentPath);
      fs.renameSync(parentAct.parentPath, backup);
      backups.push({ from: parentAct.parentPath, to: backup });
      fs.mkdirSync(parentAct.parentPath, { recursive: true });
    }
  }

  const recordManaged = (entry, meta) => {
    nextState.entries[entry.relDest] = {
      src: entry.relSrc,
      bundleDir: plan.bundleDir,
      tier: entry.tier,
      entryKind: entry.entryKind,
      ...meta,
    };
    if (meta.fallback) {
      fallbacks.push(entry.relDest);
    }
  };

  for (const entry of plan.actions.link) {
    const meta = installEntry(entry.src, entry.dest, entry.entryKind, mode, platform);
    recordManaged(entry, meta);
  }

  for (const entry of plan.actions.relink) {
    removeSymlinkOrEntry(entry.dest, platform);
    const meta = installEntry(entry.src, entry.dest, entry.entryKind, mode, platform);
    recordManaged(entry, meta);
  }

  for (const entry of plan.actions["update-copy"]) {
    removeSymlinkOrEntry(entry.dest, platform);
    fs.mkdirSync(path.dirname(entry.dest), { recursive: true });
    copyEntry(entry.src, entry.dest, entry.entryKind);
    const prev = existingState?.entries?.[entry.relDest];
    recordManaged(entry, {
      mode: "copy",
      fallback: Boolean(prev?.fallback && mode === "auto"),
      sha256: computeEntryHash(entry.dest),
    });
  }

  for (const entry of plan.actions.backup) {
    const backup = makeBackupPath(entry.dest);
    fs.renameSync(entry.dest, backup);
    backups.push({ from: entry.dest, to: backup });
    const meta = installEntry(entry.src, entry.dest, entry.entryKind, mode, platform);
    recordManaged(entry, meta);
  }

  // Ensure skipped exact links/copies are recorded if state file already exists or changes were applied.
  if (hasChanges || existingState) {
    for (const entry of plan.actions.skip) {
      if (!nextState.entries[entry.relDest]) {
        const st = lstatOrNull(entry.dest);
        if (st && st.isSymbolicLink() && isExactLink(entry.dest, entry.src, platform)) {
          recordManaged(entry, {
            mode: "link",
            linkType: entry.entryKind === "dir" ? (platform === "win32" ? "junction" : "dir") : "file",
            fallback: false,
          });
        }
      }
    }
    if (fs.existsSync(plan.targetDir)) {
      fs.writeFileSync(
        path.join(plan.targetDir, MANAGED_STATE_FILE),
        JSON.stringify(nextState, null, 2) + "\n",
        "utf8"
      );
    }
  }

  return {
    target: plan.target,
    targetDir: plan.targetDir,
    mode,
    dryRun: false,
    parentActions: plan.parentActions.map((p) => ({
      parentRel: p.parentRel,
      action: p.action,
    })),
    counts: { ...plan.counts },
    actions: {
      link: plan.actions.link.map((e) => e.relDest),
      relink: plan.actions.relink.map((e) => e.relDest),
      "update-copy": plan.actions["update-copy"].map((e) => e.relDest),
      skip: plan.actions.skip.map((e) => e.relDest),
      backup: plan.actions.backup.map((e) => e.relDest),
    },
    backups,
    fallbacks,
  };
}

function cleanupEmptyParents(targetDir, relDest) {
  const parts = relDest.split("/");
  parts.pop();
  while (parts.length > 0) {
    const dirPath = path.join(targetDir, ...parts);
    const st = lstatOrNull(dirPath);
    if (!st || st.isSymbolicLink() || !st.isDirectory()) break;
    const children = fs.readdirSync(dirPath);
    if (children.length > 0) break;
    fs.rmdirSync(dirPath);
    parts.pop();
  }
}

export function uninstallTarget(targetDir, options = {}) {
  const resolvedTargetDir = path.resolve(targetDir);
  const dryRun = Boolean(options.dryRun);
  const platform = options.platform || process.platform;
  const fallbackBundleDir = options.bundleDir ? path.resolve(options.bundleDir) : null;

  const statePath = path.join(resolvedTargetDir, MANAGED_STATE_FILE);
  const state = readManagedState(resolvedTargetDir);

  if (!state) {
    return {
      targetDir: resolvedTargetDir,
      dryRun,
      removed: [],
      kept: [],
      missing: [],
      stateRemoved: false,
    };
  }

  const removed = [];
  const kept = [];
  const missing = [];
  const remainingEntries = {};

  for (const [relDest, meta] of Object.entries(state.entries || {})) {
    const dest = path.join(resolvedTargetDir, ...relDest.split("/"));
    const st = lstatOrNull(dest);
    if (!st) {
      missing.push(relDest);
      continue;
    }

    const effectiveBundle = meta.bundleDir || state.bundleDir || fallbackBundleDir;

    if (st.isSymbolicLink()) {
      if (effectiveBundle && symlinkPointsIntoBundle(dest, effectiveBundle, platform)) {
        if (!dryRun) {
          removeSymlinkOrEntry(dest, platform);
          cleanupEmptyParents(resolvedTargetDir, relDest);
        }
        removed.push(relDest);
      } else {
        kept.push({ entry: relDest, reason: "external-symlink" });
        remainingEntries[relDest] = meta;
      }
      continue;
    }

    if (meta.mode === "copy" && meta.sha256) {
      const currentHash = computeEntryHash(dest);
      if (currentHash === meta.sha256) {
        if (!dryRun) {
          removeSymlinkOrEntry(dest, platform);
          cleanupEmptyParents(resolvedTargetDir, relDest);
        }
        removed.push(relDest);
      } else {
        kept.push({ entry: relDest, reason: "modified-copy" });
        remainingEntries[relDest] = meta;
      }
      continue;
    }

    kept.push({ entry: relDest, reason: "unmanaged-replacement" });
    remainingEntries[relDest] = meta;
  }

  let stateRemoved = false;
  if (!dryRun) {
    if (Object.keys(remainingEntries).length === 0) {
      if (fs.existsSync(statePath)) {
        fs.unlinkSync(statePath);
        stateRemoved = true;
      }
    } else {
      const updatedState = {
        ...state,
        updatedAt: new Date().toISOString(),
        entries: remainingEntries,
      };
      fs.writeFileSync(statePath, JSON.stringify(updatedState, null, 2) + "\n", "utf8");
    }
  } else {
    stateRemoved = Object.keys(remainingEntries).length === 0;
  }

  return {
    targetDir: resolvedTargetDir,
    dryRun,
    removed,
    kept,
    missing,
    stateRemoved,
  };
}

export function formatResult(result, { json = false } = {}) {
  if (json) {
    return JSON.stringify(result, null, 2);
  }

  const lines = [];
  if (result.command === "bootstrap") {
    lines.push(`Source: ${result.from}`);
    lines.push(`Checkout: ${result.dir}`);
    if (result.ref) lines.push(`Ref: ${result.ref}`);
    if (result.plannedClone) {
      lines.push("");
      lines.push(`Planned: clone repository into ${result.dir} and run installer (target=${result.target}, mode=${result.mode}${result.withVault ? ", with-vault" : ""}).`);
      lines.push("Dry run: nothing cloned or changed.");
      return lines.join("\n");
    }
    if (result.gitAction) {
      lines.push(`Git: ${result.gitAction}`);
    }
  }

  if (result.bundleDir) {
    lines.push(`Bundle: ${result.bundleDir}`);
  }

  if (result.operation === "uninstall") {
    for (const t of result.targets || []) {
      lines.push(`Target: ${t.targetDir}`);
      lines.push(`  removed: ${t.removed.length}`);
      lines.push(`  kept:    ${t.kept.length}`);
      lines.push(`  missing: ${t.missing.length}`);
      if (t.kept.length > 0) {
        lines.push(`  kept entries: ${t.kept.map((k) => `${k.entry} (${k.reason})`).join(", ")}`);
      }
    }
    if (result.dryRun) lines.push("Dry run: nothing removed.");
    return lines.join("\n");
  }

  for (const t of result.targets || []) {
    lines.push(`Target (${t.target}): ${t.targetDir}`);
    lines.push(`  link:        ${t.counts.link}  (plus ${t.counts.relink} relink)`);
    lines.push(`  update-copy: ${t.counts["update-copy"]}`);
    lines.push(`  skip:        ${t.counts.skip}`);
    lines.push(`  backup:      ${t.counts.backup}`);
    if (t.backups && t.backups.length > 0) {
      for (const b of t.backups) {
        lines.push(`  backed up: ${b.from} -> ${b.to}`);
      }
    }
    if (t.fallbacks && t.fallbacks.length > 0) {
      lines.push(`  copied (Windows symlink fallback): ${t.fallbacks.join(", ")}`);
    }
  }

  if (result.dryRun) {
    lines.push("Dry run: nothing changed.");
  }

  return lines.join("\n");
}
