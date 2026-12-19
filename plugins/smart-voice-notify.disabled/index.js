/**
 * v2 compatibility shim for opencode-smart-voice-notify@1.4.0.
 *
 * WHY THIS EXISTS
 * OpenCode 2.0.32 requires plugins to export:
 *     { default: { id: string, effect?: fn } | { default: { id: string, setup?: fn } } }
 * A bare `export default async function` is rejected with:
 *     "Plugin must export a default definition with an id and an effect or setup function."
 *
 * smart-voice-notify@1.4.0 ships only the v1 form, so it never loads.
 * Upstream has not published a v2 build as of 1.4.0.
 *
 * FOUR API MAPPINGS (all verified against opencode-wakatime's working bundle-v2.js
 * and against the 2.0.32 binary / plugin source):
 *
 * 1. Event subscription. v1 registered ONE catch-all callback. v2 exposes no
 *    per-type registrar; `subscribe` is an ASYNC ITERABLE that yields every
 *    event:
 *        for await (const event of ctx.event.subscribe({ signal })) { ... }
 *    Passing a callback is silently ignored, and the returned async-generator
 *    object is truthy -- so `if (reg) registered.push(reg)` reports success
 *    while nothing is ever delivered.
 *
 * 2. Event payload key. v1 reads `event.properties?.sessionID`; v2 delivers the
 *    payload as `event.data`. We set `properties` from `data`.
 *
 * 3. Event NAMES. v1 listens for `session.idle`. In 2.0.32 a finished run emits
 *    `session.execution.succeeded` (and `.failed`, `.interrupted`). We translate
 *    those back to the v1 names so the upstream notification logic fires.
 *    permission.asked / permission.replied / session.created / session.error
 *    exist unchanged in 2.0.32.
 *    v1's `question.*` events were REPLACED (not renamed) by a generic form
 *    mechanism. The event names are `form.created` / `form.replied` -- verified
 *    by runtime capture, NOT by reading the binary: the `session.form.*` strings
 *    in the binary are HTTP route paths, not event names, and mapping them
 *    produced zero question notifications.
 *    2.0.32 also adds `permission.rejected`, which v1 never handled.
 *
 * 5. Raw event tap. Disabled unless `/home/hype/.config/opencode/.svn-tap`
 *    exists. Used to capture real event payloads instead of inferring them.
 *
 * 4. THE `$` SHELL RUNNER. v1 plugins receive `$` (the Effect/Dollar shell) and
 *    every Linux capability hangs off it -- `createLinuxPlatform({ $, debugLog })`
 *    does `const shell = $`. Every audio call site is `await shell \`cmd\`.quiet()`
 *    guarded by `if (!shell) return false`. With `$` undefined, playAudioPulse
 *    and playAudioAlsa bail silently and `playAudioFile` logs
 *    "all methods failed" -- no sound, no error.
 *    OpenCode 2.0.32 does NOT put `$` on ctx (verified: ctx exposes app, client,
 *    directory, event, location, project, session, tool, worktree). So the shim
 *    supplies its own. Required surface: tagged template returning a chainable
 *    thenable with `.quiet()` (23 call sites) and `.nothrow()` (1), resolving
 *    stdout and THROWING on non-zero exit so the plugin's try/catch fallback
 *    works.
 *
 * DELETE THIS FILE and switch the plugins entry back to the npm name once
 * opencode-smart-voice-notify ships { default: { id, setup } }.
 */
import SmartVoiceNotifyPlugin from "opencode-smart-voice-notify";
import { appendFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";

const TRACE = process.env.SVN_TRACE || "/tmp/opencode/shim-trace.log";
const tracing = !!process.env.SVN_TRACE;  // opt-in: SVN_TRACE=1 opencode
const trace = (m) => {
  if (!tracing) return;
  try {
    appendFileSync(TRACE, `[${new Date().toISOString()}] ${m}\n`);
  } catch {}
};

/**
 * Raw event tap. Off unless the sentinel file exists, so it costs nothing in
 * normal operation. Used to capture the real payload of events we have only
 * inferred from the binary's string table.
 */
const TAP_SENTINEL = "/home/hype/.config/opencode/.svn-tap";
const TAP_LOG = "/tmp/opencode/shim-raw-events.log";
let tapOn = false;
try {
  tapOn = existsSync(TAP_SENTINEL);
} catch {}
const tap = (ev) => {
  if (!tapOn) return;
  try {
    let payload;
    try {
      payload = JSON.stringify(ev?.data ?? null);
    } catch {
      payload = "<unserializable>";
    }
    appendFileSync(
      TAP_LOG,
      `[${new Date().toISOString()}] ${ev?.type} :: ${String(payload).slice(0, 700)}\n`,
    );
  } catch {}
};

/** v2 event type -> v1 event type the upstream handler understands. */
const TYPE_MAP = {
  "session.execution.succeeded": "session.idle",
  "session.execution.failed": "session.error",
  "session.execution.interrupted": "session.idle",
  // 2.0.32 replaced v1's `question.*` events with a generic form mechanism.
  // Runtime-captured (see /tmp/opencode/shim-raw-events.log): the events are
  // `form.created` / `form.replied` -- NOT `session.form.*`, which are the
  // HTTP route paths that appear in the binary's string table, not events.
  // The `v2` target names are deliberate: they flush the notification batch
  // immediately instead of waiting out the debounce window.
  "form.created": "question.v2.asked",
  "form.replied": "question.v2.replied",
  "form.cancelled": "question.v2.rejected",
  "form.canceled": "question.v2.rejected",
};

/**
 * `form.*` -> `question.*` payload shim.
 *
 * v1 reads      : properties.id, properties.questions      (asked)
 *                properties.requestID, properties.answers   (replied/rejected)
 * 2.0.32 sends : { form: { id, sessionID, fields[] } }      (form.created)
 *                { id, sessionID, answer }                  (form.replied)
 *
 * Only `.length` of `questions` is used upstream, so passing `fields` through
 * is sufficient; the field objects are carried along in case that changes.
 */
function adaptFormData(t, data) {
  if (t === "form.created") {
    const f = data?.form ?? {};
    return { ...data, sessionID: f.sessionID ?? data?.sessionID, id: f.id,
             questions: Array.isArray(f.fields) ? f.fields : [] };
  }
  // form.replied / form.cancelled
  return { ...data, requestID: data?.id, answers: data?.answer };
}

/** Pass through unchanged (all verified present in the 2.0.32 binary). */
const PASSTHROUGH = new Set([
  "permission.asked",
  "permission.replied",
  "permission.rejected",
  "permission.updated",
  "session.created",
  "session.error",
  "message.updated",
]);

/**
 * Minimal `$` replacement: tagged template that runs a command through bash.
 * Interpolated values are single-quoted so file paths with spaces stay intact
 * (and so a stray path cannot inject shell syntax).
 */
function makeShell() {
  return function shell(strings, ...values) {
    const cmd = strings.reduce(
      (acc, s, i) => acc + s + (i < values.length ? `'${String(values[i]).replace(/'/g, "'\\''")}'` : ""),
      "",
    );
    let nothrow = false;

    const exec = () =>
      new Promise((resolve, reject) => {
        trace(`shell: ${cmd}`);
        const child = spawn("/bin/bash", ["-lc", cmd], { stdio: ["ignore", "pipe", "pipe"] });
        let out = "";
        let err = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        child.on("error", reject);
        child.on("close", (code) => {
          trace(`shell: exit ${code} :: ${cmd}`);
          if (code === 0 || nothrow) resolve({ stdout: out.trim(), stderr: err, exitCode: code });
          else reject(new Error(`command failed (exit ${code}): ${cmd}`));
        });
      });

    const api = {
      quiet() {
        return api;
      },
      nothrow() {
        nothrow = true;
        return api;
      },
      then: (onOk, onErr) => exec().then(onOk, onErr),
      catch: (onErr) => exec().catch(onErr),
    };
    return api;
  };
}

export default {
  id: "opencode-smart-voice-notify",

  async setup(ctx) {
    trace(`setup() ENTER dir=${ctx.location?.directory}`);

    // --- v1 ctx -> v2 ctx -------------------------------------------------
    // v1 destructures { project, client, $, directory, worktree }.
    // In 2.0.32 these live under ctx.location, and there is no SDK client or $
    // on ctx at all. `client` and `$` are synthesized above.
    const client = {
      session: {
        // The plugin probes `sessionGetShape === 'v1' | 'v2'` and normalizes
        // both; hand back the SDK-style { data } envelope it expects.
        get: async (arg) => {
          const input = arg?.sessionID ? { sessionID: arg.sessionID } : arg;
          const res = await ctx.session.get(input);
          return { data: res?.data ?? res };
        },
      },
      tui: {
        // Desktop toasts are impossible on this box: WSLg's notification-daemon
        // segfaults on start, so no org.freedesktop.Notifications service exists.
        // No-op rather than a crash.
        showToast: async () => {},
      },
    };

    const hooks = await SmartVoiceNotifyPlugin({
      project: {}, // only forwarded into createTTS, which does not read it
      client,
      $: makeShell(),
      directory: ctx.location.directory,
      worktree: ctx.location.project.directory,
    });
    trace(`v1 handler ready keys=[${Object.keys(hooks || {})}]`);

    // --- single v2 subscription, translated back into v1 events ----------
    const controller = new AbortController();
    let delivered = 0;

    const loop = (async () => {
      try {
        for await (const ev of ctx.event.subscribe({ signal: controller.signal })) {
          if (controller.signal.aborted) break;
          const t = ev?.type;
          if (!t) continue;
          tap(ev);

          const targets = [];
          if (TYPE_MAP[t]) targets.push(TYPE_MAP[t]);
          else if (PASSTHROUGH.has(t)) targets.push(t);
          if (!targets.length) continue;

          // v1 reads event.properties.*; v2 delivers the payload as event.data.
          let base = ev.properties ? ev : { ...ev, properties: ev.data };
          if (t.startsWith("form.")) {
            base = { ...ev, properties: { ...base.properties, ...adaptFormData(t, ev.data) } };
          }

          for (const type of targets) {
            trace(`EVENT ${t} -> ${type}`);
            try {
              await hooks.event({ event: { ...base, type } });
              delivered++;
            } catch (err) {
              trace(`  THREW on ${type}: ${err?.message ?? err}`);
            }
          }
        }
        trace("subscribe loop ended");
      } catch (err) {
        trace(`subscribe loop error: ${err?.message ?? err}`);
      }
    })();

    return {
      dispose: async () => {
        trace(`dispose() after ${delivered} events`);
        controller.abort();
        try {
          await hooks.dispose?.();
        } catch {}
        await loop.catch(() => {});
      },
    };
  },
};