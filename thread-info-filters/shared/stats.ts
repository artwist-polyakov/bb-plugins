import type { PluginBrowserBbSdk } from "@get-bb/plugin-sdk/app";

export const BATCH_SIZE = 16;

type ThreadReads = Pick<PluginBrowserBbSdk["threads"], "conversationOutline" | "events">;
type OutlineItem = Awaited<ReturnType<ThreadReads["conversationOutline"]>>["items"][number];

export interface MessagePreview {
  role: OutlineItem["role"];
  seq: number;
  text: string;
  attachmentSummary: OutlineItem["attachmentSummary"];
  at: number;
}

export interface ThreadStats {
  user: number;
  assistant: number;
  first: MessagePreview | null;
  last: MessagePreview | null;
}

export async function readThreadStats(
  threads: ThreadReads,
  threadId: string,
  signal?: AbortSignal,
): Promise<ThreadStats> {
  const { items } = await threads.conversationOutline({ threadId, signal });
  const user = items.reduce((total, item) => total + Number(item.role === "user"), 0);
  async function preview(item: OutlineItem): Promise<MessagePreview> {
    const [row] = await threads.events.list({
      threadId,
      afterSeq: String(item.messageSeq - 1),
      order: "asc",
      limit: "1",
      signal,
    });
    if (row?.seq !== item.messageSeq) throw new Error("Message changed while reading thread info.");
    return {
      seq: item.messageSeq,
      role: item.role,
      text: item.preview,
      attachmentSummary: item.attachmentSummary,
      at: row.createdAt,
    };
  }
  const firstItem = items[0];
  const lastItem = items.at(-1);
  if (!firstItem || !lastItem)
    return { user, assistant: items.length - user, first: null, last: null };
  const first = preview(firstItem);
  const [firstPreview, lastPreview] = await Promise.all([
    first,
    firstItem === lastItem ? first : preview(lastItem),
  ]);
  return { user, assistant: items.length - user, first: firstPreview, last: lastPreview };
}
