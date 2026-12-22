import { randomUUID } from "node:crypto";
import { lstat, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative } from "node:path";
import type { BridgeExecutionOptions } from "@get-bb/plugin-sdk/provider-bridge";
import { experimental_acpLaunchSpecSchema } from "@get-bb/plugin-sdk/provider-bridge/acp";
import { z } from "zod";
import type { FolderContext } from "./context.js";

const sectionModule = `
  export const inject = ["systemPrompt", "sandboxPolicy"];
  export function apply(ctx, { text, roots }) {
    const grants = new WeakMap();
    ctx.on("agent/created", ({ agent }) => {
      grants.set(agent, roots.map(root => ctx.sandboxPolicy.registerWritableRoot(agent.session, root)));
    });
    ctx.on("agent/disposed", ({ agent }) => {
      for (const dispose of grants.get(agent) ?? []) dispose();
      grants.delete(agent);
    });
    ctx.provide("bbWorkspaceReady", { ready: true });
    if (!text) return;
    ctx.systemPrompt.section({
      name: "bb:multi-repo", order: 10300, text, interpolate: false,
    });
    ctx.on("system-prompt/assemble", (assembly, _context, next) => {
      if (assembly.sections.some(section => section.complete)) {
        throw new Error("DSH's complete system prompt excludes the multi-repo instructions.");
      }
      return next();
    });
  }
`;

const paths = z.array(
  z.string().refine((path) => isAbsolute(path) && !path.includes("\0")),
);

async function writableRoots(options: BridgeExecutionOptions) {
  const attached = new Set(
    paths.parse(options.providerOptions?.additionalDirectories),
  );
  const roots = new Set<string>();
  const allowed =
    paths
      .optional()
      .parse(options.providerOptions?.additionalWorkspaceWriteRoots) ?? [];
  for (const path of allowed) {
    if (path === options.envVars?.BB_THREAD_STORAGE) continue;
    if (!attached.has(path)) {
      try {
        if (!(await lstat(path)).isDirectory()) continue;
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === "ENOENT"
        )
          continue;
        throw error;
      }
    }
    const physical = await realpath(path);
    if (!attached.has(path) && relative(path, physical) !== "")
      throw new Error(`Symlink in a Git write root: ${path}`);
    roots.add(physical);
  }
  return [...roots];
}

export async function prepareDsh(
  options: BridgeExecutionOptions,
  context: FolderContext,
  tempDir: string,
): Promise<BridgeExecutionOptions> {
  const { instructions, skillDirs } = context;
  const roots = await writableRoots(options);
  if (!instructions && skillDirs.length === 0 && !roots.length) return options;
  const launch = experimental_acpLaunchSpecSchema.parse(
    options.providerOptions?.acpLaunchSpec,
  );
  const patch = [];
  if (instructions || roots.length) {
    patch.push(
      {
        insert: [
          {
            id: "bb-multi-repo",
            name: `data:text/javascript,${encodeURIComponent(sectionModule)}`,
            config: { text: instructions, roots },
          },
        ],
      },
      { id: "acp", inject: ["acpAppStartup", "bbWorkspaceReady"] },
    );
  }
  if (skillDirs.length > 0) {
    patch.push({
      insert: [
        {
          id: "bb-multi-skills",
          name: "@deepseek-ai/dsh-skill-filesystem",
          config: {
            providerName: "bb-multi",
            includeDefaultRoots: false,
            customSkillDirs: skillDirs,
          },
        },
      ],
    });
  }
  const file = join(tempDir, `dsh-${randomUUID()}.yml`);
  await writeFile(file, JSON.stringify(patch), { mode: 0o600, flag: "wx" });
  return {
    ...options,
    providerOptions: {
      ...options.providerOptions,
      acpLaunchSpec: { ...launch, args: [...launch.args, "--patch", file] },
    },
  };
}
