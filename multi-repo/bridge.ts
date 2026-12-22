import { realpath } from "node:fs/promises";
import { isAbsolute } from "node:path";
import {
  type BridgeExecutionOptions,
  type ProviderBridgeDefinition,
  createBridgeIo,
  experimental_defineProviderBridge,
  threadForkParamsSchema,
  threadStartParamsSchema,
  turnStartParamsSchema,
  turnSteerParamsSchema,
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
const turns = new Set(["turn/start", "turn/steer"]);
const stop = z.object({ threadId: z.string(), intent: z.string().optional() });

async function workspace({ providerOptions }: BridgeExecutionOptions) {
  const paths =
    z
      .array(z.string().refine(isAbsolute))
      .optional()
      .parse(providerOptions?.additionalDirectories) ?? [];
  const physical = await Promise.all(paths.map((path) => realpath(path)));
  return JSON.stringify([
    paths,
    physical,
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
    { context: FolderContext; workspace: string; cwd: string }
  >();
  const { sendError } = createBridgeIo();

  async function handleRequest(message: z.infer<typeof request>) {
    if (turns.has(message.method)) {
      const params =
        message.method === "turn/steer"
          ? turnSteerParamsSchema.parse(message.params)
          : turnStartParamsSchema.parse(message.params);
      const session = sessions.get(params.threadId);
      if (!session)
        throw new Error("Multi-repo context is missing. Reopen the session.");
      const current = await workspace(params.options);
      if (current !== session.workspace) {
        if (turnPolicy === "check-roots")
          throw new Error(
            "The workspace permissions changed. Start a new thread with the current folders.",
          );
        const folders = await resolveFolders({ ...params, cwd: session.cwd });
        session.context = await collectContext(folders, tempDir);
        session.workspace = current;
      }
      if (turnPolicy === "prepare")
        params.options = await prepare(
          params.options,
          session.context,
          tempDir,
        );
      bridge.handleLine(JSON.stringify({ ...message, params }));
      return;
    }
    const params =
      message.method === "thread/fork"
        ? threadForkParamsSchema.parse(message.params)
        : threadStartParamsSchema.parse(message.params);
    sessions.delete(params.threadId);
    const original = params.options.envVars?.BB_THREAD_ID;
    const prefix = `${original}:rewind:`;
    const threadId =
      message.method === "thread/fork" &&
      original &&
      params.sourceProviderCheckpointId &&
      params.threadId.startsWith(prefix) &&
      z.uuidv4().safeParse(params.threadId.slice(prefix.length)).success
        ? original
        : params.threadId;
    const folders = await resolveFolders({ ...params, threadId });
    const current =
      turnPolicy === "pass" ? "" : await workspace(params.options);
    const context = await collectContext(folders, tempDir);
    params.options = await prepare(params.options, context, tempDir);
    if (turnPolicy !== "pass")
      sessions.set(params.threadId, {
        context,
        cwd: params.cwd,
        workspace: current,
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
        (turns.has(message.method) && turnPolicy !== "pass")
      )
        runBridgeRequest({ request: message, sendError, handleRequest });
      else bridge.handleLine(line);
    },
  });
}
