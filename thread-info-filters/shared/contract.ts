import { defineRpcContract } from "@get-bb/plugin-sdk";
import { BATCH_SIZE } from "./stats.js";
import { z } from "zod";
import { PREFERENCE_KEYS, type PreferenceKey } from "./preferences.js";

const key = z.enum(PREFERENCE_KEYS as [PreferenceKey, ...PreferenceKey[]]);
const preview = z.object({
  seq: z.number().int(),
  role: z.enum(["user", "assistant"]),
  text: z.string(),
  at: z.number(),
  attachmentSummary: z.object({ fileCount: z.number(), imageCount: z.number() }).nullable(),
});
export const statsSchema = z.object({
  user: z.number(),
  assistant: z.number(),
  first: preview.nullable(),
  last: preview.nullable(),
});
export const statsRequest = z.object({
  id: z.string().min(1).max(160),
  revision: z.string().max(160),
});
const statsResult = z.discriminatedUnion("ok", [
  z.object({ id: z.string(), ok: z.literal(true), stats: statsSchema }),
  z.object({ id: z.string(), ok: z.literal(false), error: z.string() }),
]);
export type StatsRequest = z.infer<typeof statsRequest>;
export type StatsResult = z.infer<typeof statsResult>;

export const preferenceReply = z.object({ key: z.string(), value: z.json() });
export const preferenceList = z.object({ preferences: z.record(z.string(), z.json()) });
export const threadListRpcContract = defineRpcContract({
  listPreferences: { input: z.null(), output: preferenceList },
  setPreference: {
    input: z.object({ key, value: z.json(), origin: z.string().min(1).optional() }),
    output: preferenceReply,
  },
  threadStats: {
    input: z.array(statsRequest).min(1).max(BATCH_SIZE),
    output: z.array(statsResult),
  },
});
