#!/usr/bin/env node
// opencode-dotfiles linker (portable)
// Symlinks the portable dotfiles bundle into the OpenCode config directory
// (GNU-stow style). On Windows, directories use junctions (no admin needed)
// and files fall back to copies when symlinks are not permitted.
//
// Usage: node link.mjs [--yes] [--dry-run] [--config-dir DIR]

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const BUNDLE_DIR = path.dirname(fileURLToPath(import.meta.url));
const IS_WIN = process.platform === "win32";

function usage() {
  console.log(`Usage: node link.mjs [options]

Options:
  --yes             Skip the confirmation prompt (non-interactive)
  --dry-run         Show the plan without changing anything
  --config-dir DIR  Target config directory
                    (default: \${XDG_CONFIG_HOME:-$HOME/.config}/opencode)
  -h, --help        Show this help and exit

Examples:
  node link.mjs --dry-run
  node link.mjs --yes
  node link.mjs --yes --config-dir ./test-config`);
}

let yes = false;
let dryRun = false;
let configDest = "";

for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (arg === "-h" || arg === "--help") {
    usage();
    process.exit(0);
  } else if (arg === "--yes") {
    yes = true;
  } else if (arg === "--dry-run") {
    dryRun = true;
  } else if (arg === "--config-dir") {
    if (i + 1 >= process.argv.length) {
      console.error("Error: --config-dir requires a directory argument");
      process.exit(2);
    }
    configDest = process.argv[++i];
  } else if (arg.startsWith("--config-dir=")) {
    configDest = arg.slice("--config-dir=".length);
  } else {
    console.error(`Unknown option: ${arg}`);
    process.exit(2);
  }
}

if (!configDest) {
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  configDest = path.join(base, "opencode");
}
configDest = path.resolve(configDest);

if (configDest === path.resolve(BUNDLE_DIR)) {
  console.error("Error: the config directory is the bundle itself; refusing to link into itself.");
  process.exit(2);
}

const norm = (p) => (IS_WIN ? path.resolve(p).toLowerCase() : path.resolve(p));

function resolveOrNull(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}

function isSymlink(p) {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

function existsAny(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function pointsIntoBundle(p) {
  if (!isSymlink(p)) return false;
  const resolved = resolveOrNull(p);
  if (!resolved) return false;
  const prefix = norm(BUNDLE_DIR) + path.sep;
  return norm(resolved).startsWith(prefix);
}

function isCorrectLink(p, src) {
  if (!isSymlink(p)) return false;
  const resolvedTarget = resolveOrNull(p);
  const resolvedSrc = resolveOrNull(src);
  return Boolean(resolvedTarget && resolvedSrc && norm(resolvedTarget) === norm(resolvedSrc));
}

function sameFileContent(a, b) {
  try {
    if (!fs.statSync(a).isFile() || !fs.statSync(b).isFile()) return false;
    if (fs.statSync(a).size !== fs.statSync(b).size) return false;
    return fs.readFileSync(a).equals(fs.readFileSync(b));
  } catch {
    return false;
  }
}

const SKIP_NAMES = new Set([".git", "node_modules", "link.sh", "link.mjs"]);

const entries = fs
  .readdirSync(BUNDLE_DIR)
  .filter((name) => !SKIP_NAMES.has(name) && !name.includes(".bak"))
  .sort();

const plan = { link: [], skip: [], relink: [], backup: [] };

for (const name of entries) {
  const src = path.join(BUNDLE_DIR, name);
  const target = path.join(configDest, name);
  if (isCorrectLink(target, src)) {
    plan.skip.push(name);
  } else if (pointsIntoBundle(target)) {
    plan.relink.push(name);
  } else if (existsAny(target)) {
    if (sameFileContent(target, src)) plan.skip.push(name);
    else plan.backup.push(name);
  } else {
    plan.link.push(name);
  }
}

console.log(`Bundle: ${BUNDLE_DIR}`);
console.log(`Target: ${configDest}`);
console.log("");
console.log(`  link:     ${plan.link.length}  (plus ${plan.relink.length} relink)`);
console.log(`  skip:     ${plan.skip.length}  (already linked or identical)`);
console.log(`  backup:   ${plan.backup.length}  (existing entries)`);
console.log("");

if (dryRun) {
  for (const [kind, names] of Object.entries(plan)) {
    if (names.length) console.log(`  ${kind}: ${names.join(", ")}`);
  }
  console.log("Dry run: nothing changed.");
  process.exit(0);
}

if (plan.link.length + plan.relink.length + plan.backup.length === 0) {
  console.log("Nothing to do.");
  process.exit(0);
}

async function confirm() {
  if (yes) return true;
  if (!process.stdin.isTTY) {
    console.log("No terminal available for a confirmation prompt; re-run with --yes.");
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) => rl.question("Proceed? [y/N] ", resolve));
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

function backupPath(target) {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace("T", "-")
    .slice(0, 15);
  let candidate = `${target}.bak.${stamp}`;
  let suffix = 2;
  while (existsAny(candidate)) candidate = `${target}.bak.${stamp}-${suffix++}`;
  return candidate;
}

function createEntry(src, target) {
  const isDir = fs.statSync(src).isDirectory();
  const type = isDir ? (IS_WIN ? "junction" : "dir") : "file";
  try {
    fs.symlinkSync(src, target, type);
    return "link";
  } catch (err) {
    if (!IS_WIN || isDir) throw err;
    fs.copyFileSync(src, target);
    console.log(`  copied (symlink not permitted): ${path.basename(target)}`);
    return "copy";
  }
}

const proceed = await confirm();
if (!proceed) {
  console.log("Aborted.");
  process.exit(1);
}

fs.mkdirSync(configDest, { recursive: true });

let linked = 0;
let skipped = 0;
let backedUp = 0;

for (const name of plan.skip) skipped++;

for (const name of plan.link) {
  createEntry(path.join(BUNDLE_DIR, name), path.join(configDest, name));
  linked++;
}

for (const name of plan.relink) {
  const target = path.join(configDest, name);
  fs.unlinkSync(target);
  createEntry(path.join(BUNDLE_DIR, name), target);
  linked++;
}

for (const name of plan.backup) {
  const target = path.join(configDest, name);
  const backup = backupPath(target);
  fs.renameSync(target, backup);
  console.log(`Backed up ${target} -> ${backup}`);
  createEntry(path.join(BUNDLE_DIR, name), target);
  backedUp++;
  linked++;
}

console.log("");
console.log("=========================================");
console.log(`  Linked:    ${linked}`);
console.log(`  Skipped:   ${skipped}`);
console.log(`  Backed up: ${backedUp}`);
console.log("=========================================");
console.log(`Done. Config dir: ${configDest}`);
