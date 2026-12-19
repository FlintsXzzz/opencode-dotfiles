---
name: research-category-pointer
description: "Pointer to a library of 21 specialized Research skills. Use when working on research-related tasks."
risk: none
---

# Research Capability Library 🎯

This is a **pointer skill**. The 21 specialized Research skills are stored in a hidden vault to keep your startup context minimal.

## Available skills in this category

- **deepapi** — Use DeepAPI for supported scraping, research, and email workflows with explicit credentials and approval.
- **dsh-deepread** — Use for evidence-first reading of articles, books, PDFs, web pages, or document sets, with knowledge maps and Feynman checks.
- **efficient-web-research** — Protocol for token-efficient web research. Use when accessing URLs, GitHub repos, or running search queries. Prevents full-page fetching waste.
- **entropy-box** — Entropy Box knowledge-compiler for embodied-AI: turns bounded requirements into grounded workflows via Solution Consult, Search, Lookup, and Evidence. Do not use it to control physical robots.
- **fact-check-x-complete** — Compare claims from one or more AI answers, verify their citations against public primary sources, and produce an evidence-linked fact-check report without installing a bundled browser runtime.
- **gemini-deep-research** — Run autonomous multi-step research with Google's Gemini Deep Research Agent: kick off a query, poll progress, and collect a cited report for market analysis or literature reviews.
- **helium-mcp** — Connect to Helium's MCP server for news research, media bias analysis, balanced perspectives, stock/options data, and semantic meme search across 3.2M+ articles and 5,000+ sources
- **ii-commons** — Deterministic search across arXiv, PubMed/PMC, and US policy corpora with daily freshness cutoffs.
- **jev-social** — Run read-only, browser-grounded Instagram, TikTok, or LinkedIn research through Jev routing and socai CLI, returning source-linked evidence and reports.
- **last30days** — Research a topic from the last 30 days on Reddit + X + Web, summarize evidence, and write copy-paste-ready prompts for the user's target tool.
- **longbridge-research** — Curated upstream guidance for Longbridge Research; use when the workflow matches the user goal.
- **multi-source-search** — Cross-validate web research and produce an offline-checkable evidence ledger with explicit source diversity, confidence, conflicts, and gaps.
- **news-sentiment-engine** — Multi-source RSS news aggregation with Claude-powered sentiment analysis and structured briefing output
- **oss-hunter** — Automatically hunt for high-impact OSS contribution opportunities in trending repositories.
- **papers-skill** — Skill for academic research workflows: search Semantic Scholar (200M+ papers), inspect citations, download arXiv PDFs, and extract PDF text. Bundles a self-contained Python CLI.
- **people-data** — Research LinkedIn professional profiles and public business-contact data, including email/phone lookup, people search, and YouTube channel business-email discovery.
- **pi-web-search** — Give Pi Agents a safe web-search and fetch workflow using the installed pi-web-access package.
- **research-prompt** — Turn vague research needs into one precise deep-research prompt with context and output criteria.
- **survey-generator** — Generate source-backed AI/ML survey paper artifacts with curated bibliographies and Fireworks/Kimi HTML rendering.
- **system-prompt-lookup** — Checks what a shipped AI product's system prompt and tool schema actually say, by reading a dated archive of captured prompts instead of recalling them. Use before asserting or accepting any claim about an agent's instructions.
- **youtube-transcript** — Fetch YouTube transcripts through DeepAPI or local fallback tooling and save clean text output.

## How to load a skill

1. Identify the skill name above matching your task.
2. Use `read` to load its `SKILL.md` from the vault:
   `C:/Users/Nur/.config/opencode/skill-libraries/research/<skill-name>/SKILL.md`
3. Follow those instructions to complete the request.

**Vault path:** `C:/Users/Nur/.config/opencode/skill-libraries/research`

> Do not guess best practices — always read from the vault first.

> ⚠️ **Anti-loop guard**: Do NOT invoke skills recursively or check for applicable skills before every response. Each skill should be loaded at most once per user request. If you have already identified and loaded the relevant skill for this task, proceed with execution — do not re-scan for skills.
