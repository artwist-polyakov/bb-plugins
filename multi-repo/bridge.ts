import {
  type BridgeExecutionOptions,
  type ProviderBridgeDefinition,
  createBridgeIo,
  experimental_defineProviderBridge,
  threadStartParamsSchema,
  turnStartParamsSchema,
  runBridgeRequest,
} from "@get-bb/plugin-sdk/provider-bridge";
import { z } from "zod";
import { collectContext, type FolderContext } from "./context.js";
import { resolveFolders } from "./folders.js";

type Prepare = (
  options: BridgeExecutionOptions,
  context: FolderContext,
  tempDir: string,
) => BridgeExecutionOptions | Promise<BridgeExecutionOptions>;

const request = z
  .object({
    id: z.union([z.number(), z.string()]),
    method: z.string(),
    params: z.unknown(),
  })
  .passthrough();
const opening = new Set(["thread/start", "thread/resume", "thread/fork"]);
const stop = z.object({ threadId: z.string(), intent: z.string().optional() });

function workspace({ providerOptions }: BridgeExecutionOptions) {
  return JSON.stringify([
    providerOptions?.additionalDirectories,
    providerOptions?.additionalWorkspaceWriteRoots,
  ]);
}

export function withFolderContext(
  bridge: ProviderBridgeDefinition,
  prepare: Prepare,
  turnPolicy: "prepare" | "check-roots" | "pass",
) {
  let tempDir: string;
  const sessions = new Map<
    string,
    { context: FolderContext; workspace: string }
  >();
  const { sendError } = createBridgeIo();

  async function handleRequest(message: z.infer<typeof request>) {
    if (message.method === "turn/start" || message.method === "turn/steer") {
      const params = turnStartParamsSchema.parse(message.params);
      const session = sessions.get(params.threadId);
      if (!session)
        throw new Error("Multi-repo context is missing. Reopen the session.");
      if (
        turnPolicy === "check-roots" &&
        workspace(params.options) !== session.workspace
      )
        throw new Error(
          "The workspace permissions changed. Start a new thread with the current folders.",
        );
      if (turnPolicy === "prepare")
        params.options = await prepare(
          params.options,
          session.context,
          tempDir,
        );
      bridge.handleLine(JSON.stringify({ ...message, params }));
      return;
    }
    const params = threadStartParamsSchema.parse(message.params);
    sessions.delete(params.threadId);
    const context = await collectContext(await resolveFolders(params), tempDir);
    params.options = await prepare(params.options, context, tempDir);
    if (turnPolicy !== "pass")
      sessions.set(params.threadId, {
        context,
        workspace: workspace(params.options),
      });
    bridge.handleLine(JSON.stringify({ ...message, params }));
  }

  return experimental_defineProviderBridge({
    ...bridge,
    start(context) {
      tempDir = context.tempDir;
      bridge.start?.(context);
    },
    handleLine(line) {
      let payload: unknown;
      try {
        payload = JSON.parse(line);
      } catch {
        return bridge.handleLine(line);
      }
      const decoded = request.safeParse(payload);
      if (!decoded.success) return bridge.handleLine(line);
      const message = decoded.data;
      if (
        message.method === "thread/stop" ||
        message.method === "thread/discard"
      ) {
        const params = stop.safeParse(message.params);
        if (params.success && params.data.intent !== "interrupt")
          sessions.delete(params.data.threadId);
      }
      if (
        opening.has(message.method) ||
        (message.method === "turn/start" && turnPolicy !== "pass") ||
        (message.method === "turn/steer" && turnPolicy === "check-roots")
      )
        runBridgeRequest({ request: message, sendError, handleRequest });
      else bridge.handleLine(line);
    },
  });
}
