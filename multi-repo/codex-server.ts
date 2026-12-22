import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { codexExtensionKinds } from "../../../plugins/provider-codex/src/extension-kinds.js";
import { CODEX_NATIVE_ROOTS_DECLARATION } from "../../../plugins/provider-codex/src/native-roots.js";

export default function plugin(bb: BbPluginApi) {
  bb.providers.register({
    id: "codex-multi",
    displayName: "Codex Multi",
    icon: "./icon.svg",
    strings: {
      signInHint: "Run `codex` on the machine to sign in.",
      expiredHint: "Run `codex login` on the machine, then reload.",
      installUrl: "https://developers.openai.com/codex/cli",
      brandPrefix: "GPT-",
    },
    models: { scope: "host" },
    ...CODEX_NATIVE_ROOTS_DECLARATION,
    maintenance: { health: true, usage: true, installation: false },
    capabilities: {
      supportsServiceTier: true,
      supportsNativeUserQuestion: false,
      fork: "checkpoint",
      supportsManualCompaction: true,
      supportsThreadArchive: true,
      supportsThreadRename: true,
      permissionModes: ["accept-edits", "auto", "full"],
      reasoningLevels: [
        "none",
        "low",
        "medium",
        "high",
        "xhigh",
        "max",
        "ultra",
      ],
    },
    serviceTiers: [
      { id: "default", label: "Default" },
      { id: "fast", label: "Fast" },
      { id: "ultrafast", label: "Ultrafast" },
    ],
    composerActions: ["plan", "goal"],
    extensionKinds: codexExtensionKinds,
  });
}
