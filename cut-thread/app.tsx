import { toast } from "sonner";
import {
  definePluginApp,
  experimental_useProviders,
  experimental_useThread,
  type PluginMessageActionContext,
} from "@get-bb/plugin-sdk/app";

type CutContext = Pick<PluginMessageActionContext, "message" | "sdk" | "navigate">;

let cutInFlight = false;

const ACTION_TITLE = "Cut thread here";
const RUNNING_STATUSES: ReadonlySet<string> = new Set(["starting", "active", "stopping"]);
const CONFIRM_DURATION_MS = 8_000;
// bb refuses to fork inside turns a fork inherited: they live in the source's session.
const INHERITED_TURN_ERROR = "another thread's provider session";

function useCanCut({ threadId }: { threadId: string }): boolean {
  const { thread } = experimental_useThread(threadId);
  const { providers } = experimental_useProviders();
  return providers.some((provider) =>
    provider.id === thread?.providerId && provider.capabilities.supportsSessionRewind,
  );
}

function errorText(cause: unknown): string {
  const text = cause instanceof Error ? cause.message : String(cause);
  return text.includes(INHERITED_TURN_ERROR)
    ? "This part came from the thread this one was cut from. Unarchive that thread and cut there."
    : `Could not cut the thread: ${text}`;
}

/**
 * bb cannot truncate a thread in place, so the cut is an idle fork that ends
 * at the message (on a user message it branches before it), placed where the
 * original lived, with the original archived.
 */
async function cutThread({ sdk, navigate, message }: CutContext): Promise<void> {
  const source = await sdk.threads.get({ threadId: message.threadId });
  if (RUNNING_STATUSES.has(source.status)) {
    toast.error("The agent is still running. Stop it and cut again.");
    return;
  }
  const title = source.title ?? source.titleFallback;
  const fork = await sdk.threads.fork({
    sourceThreadId: source.id,
    sourceSeqEnd: message.sourceSeqEnd,
    ...(title ? { title } : {}),
  });
  await sdk.threads.update({
    threadId: fork.id,
    sectionId: source.sectionId,
    parentThreadId: source.parentThreadId,
  });
  if (source.pinnedAt !== null) await sdk.threads.pin({ threadId: fork.id });
  navigate.toThread(fork.id);
  try {
    await sdk.threads.archive({ threadId: source.id });
  } catch (cause) {
    toast.error(`The cut thread is ready, but the original was not archived: ${String(cause)}`);
    return;
  }
  toast.success("Thread cut. The original is in the archive.");
}

async function runCut(context: CutContext): Promise<void> {
  if (cutInFlight) return;
  cutInFlight = true;
  try {
    await cutThread(context);
  } catch (cause) {
    toast.error(errorText(cause));
  } finally {
    cutInFlight = false;
  }
}

/** Checks that the thread's agent can rewind its session, then asks for confirmation. */
async function confirmCut(context: CutContext): Promise<void> {
  const { sdk, message } = context;
  try {
    const thread = await sdk.threads.get({ threadId: message.threadId });
    const provider = (await sdk.providers.list()).find((info) => info.id === thread.providerId);
    if (provider !== undefined && !provider.capabilities.supportsSessionRewind) {
      toast.error(`${provider.displayName} copies its session only whole, so bb cannot cut its threads in the middle.`);
      return;
    }
  } catch (cause) {
    toast.error(errorText(cause));
    return;
  }
  const afterAnswer = message.role === "assistant";
  toast(afterAnswer ? "Cut the thread after this reply?" : "Cut the thread before this message?", {
    description: afterAnswer
      ? "Everything below goes away; the original stays in the archive."
      : "This message and everything below go away; the original stays in the archive.",
    duration: CONFIRM_DURATION_MS,
    action: { label: "Cut", onClick: () => void runCut(context) },
  });
}

export default definePluginApp((app) => {
  app.slots.messageAction({
    id: "cut-here",
    title: ACTION_TITLE,
    experimental_useData: useCanCut,
    experimental_item: (context) => context.data
      ? { label: ACTION_TITLE, run: () => confirmCut(context) }
      : null,
  });
});
