import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  definePluginApp,
  experimental_useSidebarThreads,
  useBbNavigate,
  useSdk,
  type BbNavigate,
  type PluginBrowserBbSdk,
  type PluginMessageActionContext,
} from "@get-bb/plugin-sdk/app";

interface Bridge {
  sdk: PluginBrowserBbSdk;
  navigate: BbNavigate;
}

// A message action's run() has no React context, so an always-mounted overlay
// hands it bb's client and navigation.
let bridge: Bridge | null = null;
let cutInFlight = false;

const ACTION_TITLE = "Cut thread here";
const RUNNING_STATUSES: ReadonlySet<string> = new Set(["starting", "active", "stopping"]);
const CONFIRM_DURATION_MS = 8_000;
// bb refuses to fork inside turns a fork inherited: they live in the source's session.
const INHERITED_TURN_ERROR = "another thread's provider session";
const THREAD_ID = /^thr_[a-z0-9]+$/;
// bb also lists every message action in the text-selection menu; cutting has no use there.
const SELECTION_MENU_ITEM =
  '[role="dialog"][data-bb-portaled-overlay] > div:has(> button:not([role="menuitem"]) [data-plugin-icon-asset^="/api/v1/plugins/cut-thread/"])';

/** Ids of agents that can rewind a session, or null while loading. */
function useRewindableProviders(sdk: PluginBrowserBbSdk): ReadonlySet<string> | null {
  const [ids, setIds] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    let alive = true;
    sdk.providers.list().then(
      (providers) => {
        if (alive) setIds(new Set(providers.filter((p) => p.capabilities.supportsSessionRewind).map((p) => p.id)));
      },
      () => {
        if (alive) setIds(new Set());
      },
    );
    return () => {
      alive = false;
    };
  }, [sdk]);
  return ids;
}

/**
 * Timeline rows carry their thread id as a prefix, so one rule hides the
 * scissors everywhere except in threads whose agent can rewind.
 */
function scissorsCss(threads: readonly { id: string; providerId: string }[], rewindable: ReadonlySet<string> | null): string {
  const allowed = rewindable === null ? [] : threads.filter((t) => rewindable.has(t.providerId) && THREAD_ID.test(t.id));
  const rows = allowed.length === 0
    ? "[data-timeline-row-id]"
    : `[data-timeline-row-id]:not(${allowed.map((t) => `[data-timeline-row-id^="${t.id}:"]`).join(", ")})`;
  return `${rows} button[aria-label="${ACTION_TITLE}"] { display: none !important; }\n${SELECTION_MENU_ITEM} { display: none !important; }`;
}

function BridgeOverlay() {
  const sdk = useSdk();
  const navigate = useBbNavigate();
  const { threads } = experimental_useSidebarThreads();
  const rewindable = useRewindableProviders(sdk);
  const css = useMemo(() => scissorsCss(threads, rewindable), [threads, rewindable]);
  useEffect(() => {
    bridge = { sdk, navigate };
    return () => {
      bridge = null;
    };
  }, [sdk, navigate]);
  return <style>{css}</style>;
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
async function cutThread({ sdk, navigate }: Bridge, context: PluginMessageActionContext): Promise<void> {
  const source = await sdk.threads.get({ threadId: context.threadId });
  if (RUNNING_STATUSES.has(source.status)) {
    toast.error("The agent is still running. Stop it and cut again.");
    return;
  }
  const title = source.title ?? source.titleFallback;
  const fork = await sdk.threads.fork({
    sourceThreadId: source.id,
    sourceSeqEnd: context.message.sourceSeqEnd,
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

async function runCut(bridgeAtConfirm: Bridge, context: PluginMessageActionContext): Promise<void> {
  if (cutInFlight) return;
  cutInFlight = true;
  try {
    await cutThread(bridgeAtConfirm, context);
  } catch (cause) {
    toast.error(errorText(cause));
  } finally {
    cutInFlight = false;
  }
}

/** Checks that the thread's agent can rewind its session, then asks for confirmation. */
async function confirmCut(context: PluginMessageActionContext): Promise<void> {
  const current = bridge;
  if (current === null) {
    toast.error("Cut Thread is still loading. Try again in a second.");
    return;
  }
  try {
    const thread = await current.sdk.threads.get({ threadId: context.threadId });
    const provider = (await current.sdk.providers.list()).find((info) => info.id === thread.providerId);
    if (provider !== undefined && !provider.capabilities.supportsSessionRewind) {
      toast.error(`${provider.displayName} copies its session only whole, so bb cannot cut its threads in the middle.`);
      return;
    }
  } catch (cause) {
    toast.error(errorText(cause));
    return;
  }
  const afterAnswer = context.message.role === "assistant";
  toast(afterAnswer ? "Cut the thread after this reply?" : "Cut the thread before this message?", {
    description: afterAnswer
      ? "Everything below goes away; the original stays in the archive."
      : "This message and everything below go away; the original stays in the archive.",
    duration: CONFIRM_DURATION_MS,
    action: { label: "Cut", onClick: () => void runCut(current, context) },
  });
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "bridge", component: BridgeOverlay });
  // No icon name: bb falls back to the plugin's branding icon (the scissors).
  app.slots.messageAction({ id: "cut-here", title: ACTION_TITLE, run: confirmCut });
});
