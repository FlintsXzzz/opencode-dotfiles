---
name: andruia-category-pointer
description: "Pointer to a library of 3 specialized Andruia skills. Use when working on andruia-related tasks."
risk: none
---

# Andruia Capability Library 🎯

This is a **pointer skill**. The 3 specialized Andruia skills are stored in a hidden vault to keep your startup context minimal.

## Available skills in this category

- **00-andruia-consultant** — Usar al iniciar o mejorar un proyecto de IA: diagnostica código y restricciones, propone skills existentes y redacta tareas y un plan de implementación en español.
- **10-andruia-skill-smith** — Usar para crear o mejorar una skill de Andru.ia: define entradas y resultados, redacta SKILL.md con ejemplos y límites, valida la estructura y prepara una PR.
- **20-andruia-niche-intelligence** — Usar tras definir el sector de un proyecto: prepara un dossier en español con contexto, normas aplicables, patrones UX y riesgos, distinguiendo fuentes verificadas de hipótesis.

## How to load a skill

1. Identify the skill name above matching your task.
2. Use `read` to load its `SKILL.md` from the vault:
   `C:/Users/Nur/.config/opencode/skill-libraries/andruia/<skill-name>/SKILL.md`
3. Follow those instructions to complete the request.

**Vault path:** `C:/Users/Nur/.config/opencode/skill-libraries/andruia`

> Do not guess best practices — always read from the vault first.

> ⚠️ **Anti-loop guard**: Do NOT invoke skills recursively or check for applicable skills before every response. Each skill should be loaded at most once per user request. If you have already identified and loaded the relevant skill for this task, proceed with execution — do not re-scan for skills.
