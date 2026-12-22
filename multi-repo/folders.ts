import { realpath, stat } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { experimental_execHostFile as execFile } from "@get-bb/plugin-sdk/process";
import type { BridgeExecutionOptions } from "@get-bb/plugin-sdk/provider-bridge";
import { z } from "zod";

const absolutePath = z
  .string()
  .refine((path) => isAbsolute(path) && !path.includes("\0"));
const folder = z.object({ path: absolutePath });
const environment = folder.extend({
  id: z.string(),
  projectId: z.string(),
  hostId: z.string().min(1),
  additionalPaths: z.array(
    folder.extend({ replaces: absolutePath.nullable() }),
  ),
});
const project = z.object({
  id: z.string(),
  sources: z.array(z.object({ hostId: z.string().min(1) })),
});

function key(path: string) {
  const normalized = resolve(path);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

export async function resolveFolders({
  threadId,
  cwd,
  options,
}: {
  threadId: string;
  cwd: string;
  options: Pick<BridgeExecutionOptions, "envVars" | "providerOptions">;
}): Promise<string[]> {
  const env = options.envVars;
  const cli = env?.BB_CLI;
  const projectId = env?.BB_PROJECT_ID;
  const environmentId = env?.BB_ENVIRONMENT_ID;
  if (
    !cli ||
    !isAbsolute(cli) ||
    !projectId ||
    !environmentId ||
    env?.BB_THREAD_ID !== threadId ||
    !isAbsolute(cwd)
  ) {
    throw new Error(
      "Missing bb thread or workspace information. Check the host version.",
    );
  }
  const directories = z
    .array(absolutePath)
    .safeParse(options.providerOptions?.additionalDirectories);
  if (!directories.success)
    throw new Error("bb did not supply the thread's folders.");

  const read = async <T>(args: string[], schema: z.ZodType<T>): Promise<T> => {
    try {
      const { stdout } = await execFile(cli, [...args, "--json"], {
        env: { ...process.env, ...env },
        timeout: 15_000,
      });
      return schema.parse(JSON.parse(stdout));
    } catch {
      throw new Error(
        `Cannot read workspace configuration with bb ${args[0]} ${args[1]}.`,
      );
    }
  };

  const [workspace, configured] = await Promise.all([
    read(["environment", "show", environmentId], environment),
    read(["project", "show", projectId], project),
  ]);
  if (
    workspace.id !== environmentId ||
    workspace.projectId !== projectId ||
    configured.id !== projectId ||
    key(workspace.path) !== key(cwd)
  ) {
    throw new Error(
      "The bb workspace changed during startup. Retry in the current environment.",
    );
  }

  const attached = configured.sources.some(
    (source) => source.hostId === workspace.hostId,
  )
    ? await read(
        ["project", "folder", "list", projectId, "--host", workspace.hostId],
        z.array(folder),
      )
    : [];
  const replaced = new Set(
    workspace.additionalPaths.flatMap(({ replaces }) =>
      replaces === null ? [] : [key(replaces)],
    ),
  );
  const expected = new Map([[key(cwd), cwd]]);
  for (const { path } of attached) {
    if (!replaced.has(key(path))) expected.set(key(path), path);
  }
  for (const { path } of workspace.additionalPaths)
    expected.set(key(path), path);

  const actual = new Set([key(cwd), ...directories.data.map(key)]);
  if (env.BB_THREAD_STORAGE) actual.delete(key(env.BB_THREAD_STORAGE));
  for (const [id, path] of expected) {
    if (!actual.has(id))
      throw new Error(`bb did not attach the required folder: ${path}`);
  }
  if (actual.size !== expected.size) {
    throw new Error(
      "The bb folder list changed during startup. Retry with the current folders.",
    );
  }

  const roots = new Map<string, string>();
  for (const path of expected.values()) {
    const resolved = await realpath(path);
    if (!(await stat(resolved)).isDirectory())
      throw new Error(`Not a folder: ${path}`);
    if (!roots.has(resolved)) roots.set(resolved, path);
  }
  return [...roots.values()];
}
