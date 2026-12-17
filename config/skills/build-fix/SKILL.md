---
name: build-fix
description: "Detect the project build system and incrementally fix build/type errors with minimal safe changes. Use for 'build-fix', 'fix build', or 'fix type errors'."
disable-model-invocation: true
---

# Build and Fix

Incrementally fix build and type errors with minimal, safe changes.

## Step 1: Detect Build System

Identify the project's build tool and run the build:

| Indicator | Build Command |
|-----------|---------------|
| `package.json` with `build` script | `npm run build` |
| `tsconfig.json` (TypeScript only) | `npx tsc --noEmit` |
| `Cargo.toml` | `cargo build 2>&1` |
| `pom.xml` | `mvn compile` |
| `build.gradle` | `./gradlew compileJava` |
| `go.mod` | `go build ./...` |
| `pyproject.toml` | `python -m compileall -q .` or `mypy .` |

## Step 2: Parse and Group Errors

1. Run the build command and capture stderr.
2. Group errors by file path.
3. Sort by dependency order (fix imports/types before logic errors).
4. Count total errors for progress tracking.

## Step 3: Fix Loop (One Error at a Time)

For each error:
1. **Read the file** — see error context (10 lines around the error).
2. **Diagnose** — identify root cause (missing import, wrong type, syntax error).
3. **Fix minimally** — smallest change that resolves the error. Delegate the edit to the `fixer` subagent when it spans multiple files or is mechanical; otherwise edit directly.
4. **Re-run build** — verify the error is gone and no new errors introduced.
5. **Move to next** — continue with remaining errors.

## Step 4: Guardrails

Stop and ask the user if:
- A fix introduces more errors than it resolves.
- The same error persists after 3 attempts (likely a deeper issue).
- The fix requires architectural changes (not just a build fix).
- Build errors stem from missing dependencies (need install).

## Step 5: Summary

Show results:
- Errors fixed (with file paths)
- Errors remaining (if any)
- New errors introduced (should be zero)
- Suggested next steps for unresolved issues

Fix one error at a time for safety. Prefer minimal diffs over refactoring.