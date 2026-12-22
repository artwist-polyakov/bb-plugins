import type { BbPluginApi } from "@get-bb/plugin-sdk";

export default function plugin(bb: BbPluginApi) {
  const displayName = "DSH ACP Multi";
  bb.providers.register({
    id: "dsh-multi",
    displayName,
    family: "acp",
    icon: "./icon.svg",
    experimental_bridgeOptions: {
      acpLaunchSpec: {
        displayName,
        command: "dsh",
        args: ["--profile", "acp"],
        env: {},
      },
    },
    experimental_nativeSkillRoots: {
      user: [".dsh/skills", ".agents/skills"],
      project: [".dsh/skills", ".agents/skills"],
    },
    maintenance: { health: true, usage: false, installation: false },
    capabilities: {
      supportsServiceTier: false,
      supportsNativeUserQuestion: false,
      supportsManualCompaction: false,
      supportsThreadArchive: false,
      supportsThreadRename: false,
      permissionModes: ["accept-edits", "full"],
      reasoningLevels: ["low", "high", "max"],
      fork: "none",
    },
    composerActions: [],
    models: { scope: "host" },
  });
}
