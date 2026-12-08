import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { StatsRequest, StatsResult } from "../../shared/contract.js";
import { BATCH_SIZE, type ThreadStats } from "../../shared/stats.js";

type ReadBatch = (batch: StatsRequest[]) => Promise<StatsResult[]>;
export type StatState =
  | { stats: ThreadStats; error?: undefined }
  | { error: string; stats?: undefined };

export function threadRevision(thread: PluginSidebarThread, now: number): string {
  const streaming =
    thread.status === "active" || thread.status === "starting" || thread.status === "stopping";
  return [
    thread.updatedAt,
    thread.latestAttentionAt,
    thread.experimental_statusChangedAt,
    streaming ? Math.floor(now / 15000) : 0,
  ].join("/");
}

export class StatStore {
  private readonly versions = new Map<string, string>();
  private readonly pending = new Map<string, string>();
  private readonly values = new Map<string, StatState>();
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private epoch = 0;

  constructor(private readonly read: ReadBatch) {}

  get = (id: string): StatState | undefined => this.values.get(id);
  snapshot = (): number => this.epoch;
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  request(id: string, revision: string, retry = false): void {
    if (this.versions.get(id) === revision && !retry) return;
    this.versions.set(id, revision);
    this.pending.set(id, revision);
    this.schedule();
  }

  clearPending(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    for (const id of this.pending.keys()) this.versions.delete(id);
    this.pending.clear();
  }

  private schedule(): void {
    if (this.running || this.timer !== undefined || !this.pending.size) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.drain();
    }, 0);
  }

  private async drain(): Promise<void> {
    this.running = true;
    const batch: StatsRequest[] = [];
    for (const [id, revision] of this.pending) {
      this.pending.delete(id);
      batch.push({ id, revision });
      if (batch.length === BATCH_SIZE) break;
    }
    try {
      const replies = new Map((await this.read(batch)).map((item) => [item.id, item]));
      for (const { id, revision } of batch) {
        if (this.versions.get(id) !== revision) continue;
        const reply = replies.get(id);
        this.values.set(
          id,
          reply?.ok
            ? { stats: reply.stats }
            : { error: reply?.error ?? "No response for this thread." },
        );
      }
    } catch (cause) {
      for (const { id, revision } of batch) {
        if (this.versions.get(id) === revision)
          this.values.set(id, { error: cause instanceof Error ? cause.message : String(cause) });
      }
    } finally {
      this.running = false;
      this.epoch++;
      for (const notify of this.listeners) notify();
      this.schedule();
    }
  }
}
