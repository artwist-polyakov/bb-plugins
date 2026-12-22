import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BridgeExecutionOptions } from "@get-bb/plugin-sdk/provider-bridge";
import { experimental_acpLaunchSpecSchema } from "@get-bb/plugin-sdk/provider-bridge/acp";
import { expect, it, onTestFinished } from "vitest";
import { prepareOmp } from "./omp.js";

const options: BridgeExecutionOptions = {
  permissionMode: "accept-edits",
  permissionScope: "workspace",
  approvalReviewer: "user",
  permissionEscalation: "ask",
  instructions: "bb instructions",
  providerOptions: {
    additionalDirectories: ["/api worktree"],
    acpLaunchSpec: {
      displayName: "OMP Multi",
      command: "omp",
      args: ["acp"],
      env: {},
    },
  },
};

it("isolates OMP rules per session and keeps instruction text out of the command line", async () => {
  const temp = await mkdtemp(join(tmpdir(), "omp-multi-"));
  onTestFinished(() => rm(temp, { recursive: true, force: true }));
  const rules = await Promise.all(
    ["one", "two"].map(async (name) => {
      const instructions = `${name} {{literal}}\n@~/notes\n---\nalwaysApply: false`;
      const skillDir = join(temp, "extra skills");
      const result = await prepareOmp(
        options,
        { instructions, skillDirs: [skillDir] },
        temp,
      );
      expect(result.instructions).toBe(options.instructions);
      expect(result.providerOptions?.additionalDirectories).toEqual([
        "/api worktree",
      ]);
      const { args } = experimental_acpLaunchSpecSchema.parse(
        result.providerOptions?.acpLaunchSpec,
      );
      expect(args).toEqual([
        "acp",
        "--extension",
        expect.any(String),
        "--skill",
        skillDir,
      ]);
      const dir = join(args[2], "rules");
      const files = await readdir(dir);
      expect(files).toEqual([expect.stringMatching(/\.md$/)]);
      const file = join(dir, files[0]);
      if (process.platform !== "win32")
        expect((await stat(file)).mode & 0o077).toBe(0);
      expect(await readFile(file, "utf8")).toBe(
        `---\nalwaysApply: true\n---\n${instructions}\n`,
      );
      return { root: args[2], name: files[0] };
    }),
  );
  expect(rules[0].root).not.toBe(rules[1].root);
  expect(rules[0].name).not.toBe(rules[1].name);
});

it("loads skills even when additional folders have no instructions", async () => {
  const result = await prepareOmp(
    options,
    { instructions: "", skillDirs: ["/skills"] },
    "",
  );
  expect(result.providerOptions?.acpLaunchSpec).toMatchObject({
    args: ["acp", "--skill", "/skills"],
  });
});

it("stops before launching OMP if the rule cannot be staged", async () => {
  const temp = await mkdtemp(join(tmpdir(), "omp-multi-"));
  onTestFinished(() => rm(temp, { recursive: true, force: true }));
  await expect(
    prepareOmp(
      options,
      { instructions: "rules", skillDirs: [] },
      join(temp, "absent"),
    ),
  ).rejects.toMatchObject({ code: "ENOENT" });
});
