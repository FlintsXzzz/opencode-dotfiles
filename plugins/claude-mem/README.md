# claude-mem plugin - not registered

Status: **not loaded**. `index.js` is a bundled V1-style OpenCode plugin (it exports an
async function returning a hooks object: `tool.execute.after`, `chat.message`, `event`,
`experimental.session.compacting`, plus a `claude_mem_search` tool). OpenCode V2 expects
`Plugin.define({ id, setup })`, so the entry was removed from `opencode.jsonc`.

It also talks to a local worker over HTTP (default `127.0.0.1:37777` on Windows,
`CLAUDE_MEM_WORKER_HOST`/`CLAUDE_MEM_WORKER_PORT` override), which must be started
separately (`npx claude-mem start`).

To revive it: port `index.js` to the V2 plugin API, then re-add `./plugins/claude-mem`
to the `plugins` array in `opencode.jsonc`.
