/**
 * v2 compatibility shim for opencode-chrome-devtools@1.0.4.
 *
 * WHY THIS EXISTS
 * Upstream ships only the v1 plugin shape: `export default async () => ({ tool: {...} })`.
 * OpenCode 2.0.32 requires the default export to be an object with an `id` and a
 * `setup` (or `effect`) function. The bare v1 export is rejected with:
 *   PluginModule.LoadError: Plugin must export a default definition with an id
 *   and an effect or setup function. (SchemaError: Expected object at ["default"])
 *
 * This shim keeps the upstream package installed and converts its v1 tool map into
 * v2 registrations via ctx.tool.transform(editor => editor.add(ToolInfo)), mirroring
 * the proven on-box adapters (@tarquinen/opencode-dcp, oh-my-opencode-slim's adaptTool).
 *
 * v1 -> v2 mappings applied:
 *  - default export: () => ({ tool })  ->  { id, async setup(ctx) }
 *  - hooks.tool[name].args (zod)       ->  ToolInfo.input (plain JSON Schema)
 *  - execute(args) returning a string  ->  execute(input, ctx) returning { content }
 *
 * DELETE THIS FILE and point the plugins entry back at the npm name once upstream
 * publishes a v2 build.
 */
import pluginV1 from "opencode-chrome-devtools";

/** Unwrap a zod schema (as bundled by the v1 build) into a JSON Schema fragment. */
export function zodToJsonSchema(z) {
  let node = z;
  let required = true;
  let description;
  for (let i = 0; i < 6 && node; i++) {
    const def = node._def ?? {};
    if (description == null && typeof def.description === "string")
      description = def.description;
    const kind = def.typeName ?? def.type;
    if (kind === "ZodOptional" || kind === "optional") {
      required = false;
      const inner = def.innerType ?? def.schema;
      if (!inner || inner === node) break;
      node = inner;
      continue;
    }
    break;
  }
  const def = node?._def ?? {};
  const kind = def.typeName ?? def.type;
  const out = {};
  if (kind === "ZodNumber" || kind === "number") out.type = "number";
  else if (kind === "ZodBoolean" || kind === "boolean") out.type = "boolean";
  else if (kind === "ZodArray" || kind === "array") out.type = "array";
  else out.type = "string";
  const desc = description ?? node?.description ?? z?.description;
  if (desc != null) out.description = desc;
  return { schema: out, required };
}

/** Build a ToolInfo.input JSON Schema from a v1 tool's zod arg map. */
export function schemaForTool(tool) {
  const properties = {};
  const required = [];
  for (const [key, value] of Object.entries(tool?.args ?? {})) {
    const { schema, required: isRequired } = zodToJsonSchema(value);
    properties[key] = schema;
    if (isRequired) required.push(key);
  }
  const result = { type: "object", properties };
  if (required.length > 0) result.required = required;
  return result;
}

export default {
  id: "opencode-chrome-devtools",

  async setup(ctx) {
    const hooks = await pluginV1();
    const tools = hooks?.tool ?? {};
    const directory = ctx?.location?.directory ?? process.cwd();

    const registration = await ctx.tool.transform((editor) => {
      for (const [name, tool] of Object.entries(tools)) {
        editor.add({
          name,
          description: tool.description ?? `Tool ${name}`,
          input: schemaForTool(tool),
          options: { codemode: false },
          execute: async (input, context) => {
            const v1Context = {
              sessionID: context?.sessionID ?? "",
              messageID: context?.messageID ?? "",
              agent: context?.agent ?? "",
              directory,
              worktree: directory,
              abort: new AbortController().signal,
              metadata() {},
              async ask() {},
            };
            const result = await tool.execute(input, v1Context);
            if (typeof result === "string") return { content: result };
            if (result && typeof result === "object") {
              const content = result.content ?? result.output ?? "";
              return {
                content:
                  typeof content === "string" ? content : JSON.stringify(content),
              };
            }
            return { content: String(result ?? "") };
          },
        });
      }
    });

    return {
      dispose: async () => {
        try {
          await registration?.dispose?.();
        } catch {}
      },
    };
  },
};
