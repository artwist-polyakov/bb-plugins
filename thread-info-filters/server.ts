import type { BbPluginApi } from "@get-bb/plugin-sdk";
import {
  HIDDEN_PROJECTS_TAG,
  preferenceList,
  preferenceReply,
  threadListRpcContract,
  type StatsRequest,
  type StatsResult,
} from "./shared/contract.js";
import {
  PREFERENCES_CHANGED_CHANNEL,
  getPreferenceDefault,
  preferenceDefinitions,
} from "./shared/preferences.js";
import { readThreadStats, type ThreadStats } from "./shared/stats.js";

export { threadListRpcContract } from "./shared/contract.js";

const hiddenProjectPrefix = "hidden-project:";

export default function threadInfoFilters(bb: BbPluginApi): void {
  const cache = new Map<string, { revision: string; read: Promise<ThreadStats> }>();
  async function getStats({ id, revision }: StatsRequest): Promise<StatsResult> {
    let entry = cache.get(id);
    if (entry?.revision !== revision) {
      if (cache.size >= 1200) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      entry = { revision, read: readThreadStats(bb.sdk.threads, id) };
      cache.set(id, entry);
    }
    try {
      return { id, ok: true, stats: await entry.read };
    } catch (error) {
      if (cache.get(id) === entry) cache.delete(id);
      return { id, ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
  bb.events.on("thread.deleted", ({ thread }) => {
    cache.delete(thread.id);
  });
  bb.rpc.register(threadListRpcContract, {
    async listHiddenProjects() {
      const keys = await bb.storage.kv.list(hiddenProjectPrefix);
      return keys.map((key) => key.slice(hiddenProjectPrefix.length)).sort();
    },
    async setProjectHidden({ projectId, hidden }) {
      const key = hiddenProjectPrefix + projectId;
      if (hidden) await bb.storage.kv.set(key, true);
      else await bb.storage.kv.delete(key);
      bb.rpc.experimental_invalidate([HIDDEN_PROJECTS_TAG]);
      return null;
    },
    async listPreferences() {
      const base = await bb.sdk.plugins.callRpc({
        pluginId: "thread-list",
        method: "listPreferences",
        input: null,
        outputSchema: preferenceList,
      });
      const stored = await bb.storage.kv.get<unknown>("globalFilter");
      const filter = preferenceDefinitions.globalFilter.schema.safeParse(stored);
      return {
        preferences: {
          ...base.preferences,
          globalFilter: filter.success ? filter.data : getPreferenceDefault("globalFilter"),
        },
      };
    },
    async setPreference({ key, value, origin }) {
      let result;
      if (key === "globalFilter") {
        const parsed = preferenceDefinitions.globalFilter.schema.parse(value);
        await bb.storage.kv.set(key, parsed);
        result = { key, value: parsed };
      } else {
        result = await bb.sdk.plugins.callRpc({
          pluginId: "thread-list",
          method: "setPreference",
          input: { key, value, ...(origin ? { origin } : {}) },
          outputSchema: preferenceReply,
        });
      }
      bb.realtime.publish(PREFERENCES_CHANGED_CHANNEL, { ...result, origin: origin ?? null });
      return result;
    },
    async threadStats(requests) {
      const results: StatsResult[] = [];
      for (let start = 0; start < requests.length; start += 3) {
        results.push(...(await Promise.all(requests.slice(start, start + 3).map(getStats))));
      }
      return results;
    },
  });
}
