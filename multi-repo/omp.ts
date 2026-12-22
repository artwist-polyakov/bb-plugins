import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { BridgeExecutionOptions } from "@get-bb/plugin-sdk/provider-bridge";
import { experimental_acpLaunchSpecSchema } from "@get-bb/plugin-sdk/provider-bridge/acp";
import type { FolderContext } from "./context.js";

export async function prepareOmp(
  options: BridgeExecutionOptions,
  { instructions, skillDirs }: FolderContext,
  tempDir: string,
): Promise<BridgeExecutionOptions> {
  if (!instructions && skillDirs.length === 0) return options;
  const launch = experimental_acpLaunchSpecSchema.parse(
    options.providerOptions?.acpLaunchSpec,
  );
  const args = [...launch.args];
  if (instructions) {
    const root = await mkdtemp(join(tempDir, "bb-multi-repo-"));
    await mkdir(join(root, "rules"));
    await writeFile(
      join(root, "rules", `${basename(root)}.md`),
      `---\nalwaysApply: true\n---\n${instructions}\n`,
      { mode: 0o600, flag: "wx" },
    );
    args.push("--extension", root);
  }
  for (const dir of skillDirs) args.push("--skill", dir);
  return {
    ...options,
    providerOptions: {
      ...options.providerOptions,
      acpLaunchSpec: { ...launch, args },
    },
  };
}
