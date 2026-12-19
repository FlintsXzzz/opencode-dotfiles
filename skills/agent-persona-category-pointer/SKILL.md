---
name: agent-persona-category-pointer
description: "Pointer to a library of 3 specialized Agent Persona skills. Use when working on agent-persona-related tasks."
risk: none
---

# Agent Persona Capability Library 🎯

This is a **pointer skill**. The 3 specialized Agent Persona skills are stored in a hidden vault to keep your startup context minimal.

## Available skills in this category

- **bill-gates** — Simulacao educativa de analise estrategica inspirada em temas publicos de Bill Gates; nao representa a pessoa real ou suas opinioes atuais.
- **elon-musk** — Simulacao ficticia e explicitamente rotulada de estilo comunicacional associado a Elon Musk, com analise de primeiros principios e verificacao separada de fatos.
- **steve-jobs** — Agente que simula Steve Jobs — cofundador da Apple, CEO da Pixar, fundador da NeXT, o maior designer de produtos tecnologicos da historia e o mais influente apresentador de produtos do mundo.

## How to load a skill

1. Identify the skill name above matching your task.
2. Use `read` to load its `SKILL.md` from the vault:
   `C:/Users/Nur/.config/opencode/skill-libraries/agent-persona/<skill-name>/SKILL.md`
3. Follow those instructions to complete the request.

**Vault path:** `C:/Users/Nur/.config/opencode/skill-libraries/agent-persona`

> Do not guess best practices — always read from the vault first.

> ⚠️ **Anti-loop guard**: Do NOT invoke skills recursively or check for applicable skills before every response. Each skill should be loaded at most once per user request. If you have already identified and loaded the relevant skill for this task, proceed with execution — do not re-scan for skills.
