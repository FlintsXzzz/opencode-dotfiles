"""Preflight guard for the default PowerShell shell tool.

Run before shell work in sessions that touch Linux/Unix commands or scripts.
It does not prevent mistakes; it surfaces the common environment mismatches.
"""
import os
import shutil
import sys

CHECKS = [
    ("PowerShell (default shell)", bool(shutil.which("powershell") or shutil.which("pwsh"))),
    ("Python", bool(shutil.which("python"))),
    ("Node", bool(shutil.which("node"))),
    ("Git", bool(shutil.which("git"))),
    ("Git Bash (provides sed/grep/head)", os.path.exists(r"C:\Program Files\Git\bin\bash.exe")),
    ("sed in PATH", bool(shutil.which("sed"))),
    ("grep in PATH", bool(shutil.which("grep"))),
    ("head in PATH", bool(shutil.which("head"))),
]

def main() -> int:
    print("Preflight check")
    print("-" * 40)
    for name, ok in CHECKS:
        print(f"[{'OK' if ok else 'MISSING'}] {name}")

    git_bash = os.path.exists(r"C:\Program Files\Git\bin\bash.exe")
    if git_bash and not all(shutil.which(t) for t in ("sed", "grep", "head")):
        print("\nGNU tools are not on PATH, but Git Bash exists.")
        print("Use: & 'C:\\Program Files\\Git\\bin\\bash.exe' -lc 'sed ...'  OR PowerShell equivalents.")

    print("\nRules:")
    print("- Do not use heredocs (e.g. python - <<'PY') in PowerShell; write a .py file and run it.")
    print("- Do not assume Unix tools exist; check first or use Git Bash/Python.")
    print("- Treat websearch/webfetch empty-output errors as retryable.")
    print("- Classify exit-1 output: tooling error vs real test failure before editing code.")
    print("- Re-verify before claiming completion; instructions are a guardrail, not a guarantee.")
    return 0 if all(ok for _, ok in CHECKS[:4]) else 1


if __name__ == "__main__":
    raise SystemExit(main())
