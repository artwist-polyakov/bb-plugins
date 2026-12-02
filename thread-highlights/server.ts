import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

export default function plugin(bb: BbPluginApi) {
  bb.settings.define({
    recentDays: {
      type: "number",
      label: "Highlight activity within (days)",
      experimental_schema: z.number().int().min(1).max(365),
      default: 7,
    },
  });
}
