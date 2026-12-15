import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";

export const THREAD_HIGHLIGHT_ATTRIBUTE = "data-thread-highlights-tone";
export const DEFAULT_RECENT_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
const LIVE_STATUSES = new Set<string>([
  "active",
  "starting",
  "pending",
  "stopping",
  "provisioning",
  "host-reconnecting",
  "waiting-for-host",
]);
const WORKING_INDICATORS = new Set<string>([
  "runtime",
  "workflow",
  "background-agent",
  "background-command",
  "plan-mode",
  "goal",
  "working-draft",
]);

export type ThreadHighlightTone = "waiting" | "working" | "review";

export type HighlightThread = Pick<
  PluginSidebarThread,
  | "id"
  | "status"
  | "runtimeStatus"
  | "hasPendingInteraction"
  | "activity"
  | "indicator"
  | "indicatorLabel"
  | "isUnread"
  | "updatedAt"
  | "latestAttentionAt"
>;

export interface HighlightOptions {
  activeThreadId: string | null;
  isAppFocused: boolean;
  now: number;
  recentDays: number;
}

export function resolveThreadHighlight(
  thread: HighlightThread,
  options: HighlightOptions,
): ThreadHighlightTone | null {
  const tone = baseTone(thread, options.activeThreadId, options.isAppFocused);
  if (tone === null) return null;

  // updatedAt also changes on renames and pins, so attention states use BB's
  // attention timestamp. A running thread also considers its latest start.
  const lastRelevantActivityAt =
    tone === "working"
      ? Math.max(thread.latestAttentionAt, thread.updatedAt)
      : thread.latestAttentionAt;
  const age = options.now - lastRelevantActivityAt;
  if (!Number.isFinite(age) || age > options.recentDays * DAY_MS) return null;

  return tone;
}

export function buildThreadHighlights(
  threads: readonly HighlightThread[],
  options: HighlightOptions,
): Map<string, ThreadHighlightTone> {
  const highlights = new Map<string, ThreadHighlightTone>();
  for (const thread of threads) {
    const tone = resolveThreadHighlight(thread, options);
    if (tone !== null) highlights.set(thread.id, tone);
  }
  return highlights;
}

export function parseRecentDays(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_RECENT_DAYS;
  }
  return Math.min(365, Math.max(1, Math.floor(value)));
}

export function applyThreadHighlights(
  root: ParentNode,
  highlights: ReadonlyMap<string, ThreadHighlightTone>,
): void {
  const rows = root.querySelectorAll<HTMLElement>("[data-sidebar-thread-id]");
  for (const row of rows) {
    const threadId = row.getAttribute("data-sidebar-thread-id");
    const tone = threadId === null ? undefined : highlights.get(threadId);
    const current = row.getAttribute(THREAD_HIGHLIGHT_ATTRIBUTE);

    if (tone === undefined) {
      if (current !== null) row.removeAttribute(THREAD_HIGHLIGHT_ATTRIBUTE);
    } else if (current !== tone) {
      row.setAttribute(THREAD_HIGHLIGHT_ATTRIBUTE, tone);
    }
  }
}

function baseTone(
  thread: HighlightThread,
  activeThreadId: string | null,
  isAppFocused: boolean,
): ThreadHighlightTone | null {
  // An error counts as waiting only while BB still reports it as unread: opening
  // the thread clears the mark, and it returns when the thread fails again. A
  // pending question or permission request stays red until it is answered.
  if (
    thread.indicator === "waiting-for-input" ||
    thread.indicator === "unread-error" ||
    thread.hasPendingInteraction
  ) {
    return "waiting";
  }

  if (isWorking(thread)) return "working";

  const isBeingViewed = thread.id === activeThreadId && isAppFocused;
  if (thread.isUnread && !isBeingViewed) return "review";
  return null;
}

function isWorking(thread: HighlightThread): boolean {
  if (
    LIVE_STATUSES.has(thread.status) ||
    LIVE_STATUSES.has(thread.runtimeStatus) ||
    WORKING_INDICATORS.has(thread.indicator)
  ) {
    return true;
  }

  const { activity } = thread;
  if (
    activity.workflows > 0 ||
    activity.backgroundAgents > 0 ||
    activity.backgroundCommands > 0 ||
    activity.planMode > 0
  ) {
    return true;
  }

  return /running|working|active|stopping|agent|workflow|command|plan|goal/.test(
    (thread.indicatorLabel ?? "").toLowerCase(),
  );
}
