import type { BridgeExecutionOptions } from "@get-bb/plugin-sdk/provider-bridge";
import { z } from "zod";
import type { CodexAppServerConnection } from "../../../plugins/provider-codex/src/bridge/app-server-connection.js";
import type { FolderContext } from "./context.js";

export function prepareCodex(
  options: BridgeExecutionOptions,
  context: FolderContext,
): BridgeExecutionOptions {
  return {
    ...options,
    instructions: [options.instructions, context.instructions]
      .filter(Boolean)
      .join("\n\n"),
    providerOptions: {
      ...options.providerOptions,
      multiRepoSkillDirs: context.skillDirs,
    },
  };
}

const roots = z.array(z.string().min(1));
const extraRoots = z.object({ extraRoots: roots }).passthrough();

export function attachWorkspaceSkills(
  connection: CodexAppServerConnection,
  options: BridgeExecutionOptions,
) {
  const dirs = roots.parse(options.providerOptions?.multiRepoSkillDirs);
  if (dirs.length === 0) return;
  const request = connection.request.bind(connection);
  let configured = false;
  connection.request = async (args) => {
    if (args.method === "skills/extraRoots/set") {
      const params = extraRoots.parse(args.params);
      const result = await request({
        ...args,
        params: {
          ...params,
          extraRoots: [...new Set([...params.extraRoots, ...dirs])],
        },
      });
      configured = true;
      return result;
    }
    if (!configured && args.method.startsWith("thread/")) {
      await request({
        method: "skills/extraRoots/set",
        params: { extraRoots: dirs },
        resultSchema: z.unknown(),
        timeoutMs: args.timeoutMs,
      });
      configured = true;
    }
    return request(args);
  };
}
