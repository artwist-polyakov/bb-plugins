import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { ICONS_CHANGED, type ProjectIcons } from "./shared";

const icons = z.record(z.string(), z.string());

export const rpcContract = defineRpcContract({
  icons_list: {
    input: z.null(),
    output: z.object({ icons }),
  },
  icons_set: {
    input: z.object({
      projectId: z.string().regex(/^proj_[A-Za-z0-9_-]+$/),
      // An emoji, a short mark, or empty to remove the icon.
      icon: z.string().trim().max(16),
    }),
    output: z.object({ icons }),
  },
});

const STORAGE_KEY = "icons";

export default function plugin(bb: BbPluginApi): void {
  const read = async (): Promise<ProjectIcons> => (await bb.storage.kv.get<ProjectIcons>(STORAGE_KEY)) ?? {};

  bb.rpc.register(rpcContract, {
    icons_list: async () => ({ icons: await read() }),
    icons_set: async ({ projectId, icon }) => {
      const next: Record<string, string> = { ...(await read()) };
      if (icon === "") delete next[projectId];
      else next[projectId] = icon;
      await bb.storage.kv.set(STORAGE_KEY, next);
      bb.realtime.publish(ICONS_CHANGED, null);
      return { icons: next };
    },
  });
}
