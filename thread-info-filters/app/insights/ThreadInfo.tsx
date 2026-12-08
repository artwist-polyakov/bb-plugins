import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icon";
import { useSdk, type PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { MessagePreview } from "../../shared/stats.js";
import { StatStore, threadRevision } from "./stat-store.js";

export const StatsContext = createContext<StatStore | null>(null);
export const ClockContext = createContext(0);
export const InfoDialogContext = createContext<{
  show: (thread: PluginSidebarThread) => void;
  isOpen: boolean;
}>({ show: () => {}, isOpen: false });
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function useRowStats(thread: PluginSidebarThread) {
  const store = useContext(StatsContext);
  if (!store) throw new Error("Thread statistics are unavailable.");
  const now = useContext(ClockContext);
  const revision = threadRevision(thread, now);
  useEffect(() => {
    store.request(thread.id, revision);
  }, [store, thread.id, revision]);
  const value = useSyncExternalStore(store.subscribe, () => store.get(thread.id));
  return { value, now, retry: () => store.request(thread.id, revision, true) };
}

export function ageLabel(at: number, now: number): string {
  const min = Math.max(0, Math.floor((now - at) / 60000));
  if (min < 1) return "now";
  if (min < 60) return min + "m";
  if (min < 1440) return Math.floor(min / 60) + "h";
  if (min < 1440 * 7) return Math.floor(min / 1440) + "d";
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return new Date(at).toLocaleDateString(
    undefined,
    sameYear ? { month: "short", day: "numeric" } : { month: "short", year: "numeric" },
  );
}

export function ThreadAge({ thread }: { thread: PluginSidebarThread }) {
  const { value, now } = useRowStats(thread);
  const at = value?.stats?.last?.at;
  if (at === undefined) {
    const label = value?.error
      ? "Thread info unavailable"
      : value?.stats
        ? "No messages"
        : "Loading message time";
    return (
      <span className="tif-age" aria-label={label} title={label}>
        {value?.error ? "!" : value?.stats ? "—" : "…"}
      </span>
    );
  }
  const exact = dateTime.format(at);
  return (
    <time
      className="tif-age"
      dateTime={new Date(at).toISOString()}
      aria-label={`Last message ${exact}`}
      title={exact}
    >
      {ageLabel(at, now)}
    </time>
  );
}

function Message({
  label,
  message,
  threadId,
}: {
  label: string;
  message: MessagePreview;
  threadId: string;
}) {
  const { threads } = useSdk();
  const [expanded, setExpanded] = useState(false);
  const [full, setFull] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!expanded || full !== null) return;
    const controller = new AbortController();
    threads
      .message({ threadId, seq: message.seq, signal: controller.signal })
      .then(({ message: row }) => {
        if (row.kind !== "conversation") throw new Error("This message is no longer available.");
        if (!controller.signal.aborted) setFull(row.text);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => controller.abort();
  }, [expanded, full, threadId, message.seq, threads]);
  const files = message.attachmentSummary;
  const attachments = files
    ? [
        files.imageCount ? `${files.imageCount} image${files.imageCount === 1 ? "" : "s"}` : "",
        files.fileCount ? `${files.fileCount} file${files.fileCount === 1 ? "" : "s"}` : "",
      ]
        .filter(Boolean)
        .join(", ")
    : "";
  return (
    <section className="tif-message">
      <button
        type="button"
        className="tif-message-title"
        aria-expanded={expanded}
        aria-label={(expanded ? "Collapse " : "Show full ") + label.toLowerCase()}
        onClick={() => {
          setError("");
          setExpanded(!expanded);
        }}
      >
        <strong>{label}</strong>
        <Icon name="ChevronDown" aria-hidden="true" />
      </button>
      <div className="tif-meta">
        {message.role === "user" ? "You" : "Agent"} · {dateTime.format(message.at)}
      </div>
      {message.text && <p>{expanded && full !== null ? full : message.text}</p>}
      {expanded && full === null && (
        <span className="tif-meta" role="status">
          {error || "Loading message…"}
        </span>
      )}
      {attachments && <p className="tif-meta">{attachments}</p>}
    </section>
  );
}

export function ThreadInfo({ thread }: { thread: PluginSidebarThread }) {
  const { value, retry } = useRowStats(thread);
  if (!value)
    return (
      <p role="status" className="tif-meta">
        Loading messages…
      </p>
    );
  if (value.error !== undefined)
    return (
      <div role="alert">
        <p>{value.error}</p>
        <button type="button" className="tif-link" onClick={retry}>
          Retry
        </button>
      </div>
    );
  const { user, assistant, first, last } = value.stats;
  const total = user + assistant;
  return (
    <div className="tif-info">
      <p className="tif-count">
        <b>
          {total} {total === 1 ? "message" : "messages"}
        </b>
        <span>
          {user} from you · {assistant} from agent
        </span>
      </p>
      {first && (
        <Message
          key={thread.id + first.seq}
          threadId={thread.id}
          label={total === 1 ? "First and last message" : "First message"}
          message={first}
        />
      )}
      {last && total > 1 && (
        <Message
          key={thread.id + last.seq}
          threadId={thread.id}
          label="Last message"
          message={last}
        />
      )}
    </div>
  );
}
