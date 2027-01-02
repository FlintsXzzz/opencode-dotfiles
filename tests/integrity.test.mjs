import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { loadManifest } from "../lib/installer.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Zero-dependency JSONC parser: strips // and /* comments and trailing commas
 * outside string literals, then parses with JSON.parse.
 */
function parseJsonc(text) {
  let out = "";
  let i = 0;
  let inString = false;
  let escaped = false;

  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      i++;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      i++;
      continue;
    }

    if (ch === "/" && next === "/") {
      i += 2;
      while (i < text.length && text[i] !== "\n" && text[i] !== "\r") i++;
      continue;
    }

    if (ch === "/" && next === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i += 2;
      continue;
    }

    out += ch;
    i++;
  }

  // Strip trailing commas before } or ] outside strings
  let cleaned = "";
  inString = false;
  escaped = false;
  for (let j = 0; j < out.length; j++) {
    const ch = out[j];
    if (inString) {
      cleaned += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      cleaned += ch;
      continue;
    }
    if (ch === ",") {
      let k = j + 1;
      while (k < out.length && /\s/.test(out[k])) k++;
      if (out[k] === "}" || out[k] === "]") {
        continue;
      }
    }
    cleaned += ch;
  }

  return JSON.parse(cleaned);
}

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

describe("AC8: Repository & manifest integrity", () => {
  const manifest = loadManifest(REPO_ROOT);

  it("all manifest entries exist in the repo and have 0 overlap with excluded", () => {
    const excludedSet = new Set(manifest.excluded);
    const activeTopLevel = new Set();

    for (const entry of manifest.tiers["opencode-native"].entries) {
      assert.equal(
        fs.existsSync(path.join(REPO_ROOT, entry)),
        true,
        `missing opencode-native entry: ${entry}`
      );
      activeTopLevel.add(entry.split("/")[0]);
    }

    for (const skill of manifest.tiers["portable-skills"].skills) {
      const p = path.join(REPO_ROOT, "skills", skill);
      assert.equal(fs.existsSync(p), true, `missing portable skill: ${skill}`);
      assert.equal(fs.existsSync(path.join(p, "SKILL.md")), true, `missing SKILL.md in ${skill}`);
    }
    activeTopLevel.add("skills");

    for (const skill of manifest.tiers["opencode-native"].skills) {
      const p = path.join(REPO_ROOT, "skills", skill);
      assert.equal(fs.existsSync(p), true, `missing opencode skill: ${skill}`);
    }

    for (const skill of manifest.tiers["vault-pointers"].skills) {
      const p = path.join(REPO_ROOT, "skills", skill);
      assert.equal(fs.existsSync(p), true, `missing vault pointer: ${skill}`);
    }

    const vault = manifest.tiers["vault-pointers"].vault;
    assert.equal(fs.existsSync(path.join(REPO_ROOT, vault)), true, `missing vault dir: ${vault}`);
    activeTopLevel.add(vault);

    for (const top of activeTopLevel) {
      assert.equal(excludedSet.has(top), false, `overlap between active and excluded: ${top}`);
    }

    // Verify all 123 skills in skills/ are accounted for across the 3 tiers
    const diskSkills = fs
      .readdirSync(path.join(REPO_ROOT, "skills"), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    const manifestSkills = [
      ...manifest.tiers["portable-skills"].skills,
      ...manifest.tiers["opencode-native"].skills,
      ...manifest.tiers["vault-pointers"].skills,
    ].sort();
    assert.deepEqual(manifestSkills, diskSkills);
    assert.equal(manifest.tiers["portable-skills"].skills.length, 9);
    assert.equal(manifest.tiers["vault-pointers"].skills.length, 111);
    assert.equal(manifest.tiers["opencode-native"].skills.length, 3);
  });

  it("all 111 *-category-pointer SKILL.md vault paths resolve to existing directories in skill-libraries/", () => {
    const pointers = manifest.tiers["vault-pointers"].skills;
    assert.equal(pointers.length, 111);

    const missing = [];
    for (const pointer of pointers) {
      const skillMdPath = path.join(REPO_ROOT, "skills", pointer, "SKILL.md");
      assert.equal(fs.existsSync(skillMdPath), true, `missing ${skillMdPath}`);
      const content = fs.readFileSync(skillMdPath, "utf8");
      const match = content.match(
        /\*\*Vault path:\*\*\s*`~\/\.config\/opencode\/skill-libraries\/([^`]+)`/
      );
      if (!match) {
        missing.push(`${pointer}: missing Vault path declaration`);
        continue;
      }
      const vaultSubpath = match[1];
      const fullVaultDir = path.join(REPO_ROOT, "skill-libraries", ...vaultSubpath.split("/"));
      if (!fs.existsSync(fullVaultDir) || !fs.statSync(fullVaultDir).isDirectory()) {
        missing.push(`${pointer}: missing vault directory skill-libraries/${vaultSubpath}`);
      }
    }

    assert.deepEqual(missing, []);
  });

  it("portable-skills contain 0 hardcoded maintainer Users/Nur paths and codemap has no ~/.config/opencode script invocation", () => {
    const hits = [];
    for (const skill of manifest.tiers["portable-skills"].skills) {
      const skillDir = path.join(REPO_ROOT, "skills", skill);
      for (const file of walkFiles(skillDir)) {
        const content = fs.readFileSync(file, "utf8");
        if (/Users[/\\]Nur/i.test(content)) {
          hits.push(`Users/Nur in ${path.relative(REPO_ROOT, file)}`);
        }
      }
    }
    assert.deepEqual(hits, []);

    const codemapMd = fs.readFileSync(path.join(REPO_ROOT, "skills", "codemap", "SKILL.md"), "utf8");
    assert.equal(
      codemapMd.includes("node ~/.config/opencode/skills/codemap/scripts/codemap.mjs"),
      false,
      "codemap SKILL.md should use portable skill-relative script invocation"
    );
  });

  it("all JSON and JSONC configuration files parse cleanly", () => {
    const files = [
      "dotfiles.manifest.json",
      "package.json",
      "cli.json",
      "tui.json",
      "oh-my-opencode-slim.json",
      "opencode.jsonc",
      ".opencode/opencode-rag.json",
      "config/agent-metadata.json",
      "profiles/mcp-snapshot.jsonc",
      "snapshot/opencode.json",
      "snapshot/opencode-synced.jsonc",
      "snapshot/model.json",
    ];

    for (const rel of files) {
      const full = path.join(REPO_ROOT, rel);
      assert.equal(fs.existsSync(full), true, `expected config file missing: ${rel}`);
      const raw = fs.readFileSync(full, "utf8");
      assert.doesNotThrow(
        () => parseJsonc(raw),
        `failed to parse JSON/JSONC file: ${rel}`
      );
    }
  });
});
