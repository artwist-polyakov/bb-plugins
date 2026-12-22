import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BridgeExecutionOptions } from "@get-bb/plugin-sdk/provider-bridge";
import { experimental_acpLaunchSpecSchema } from "@get-bb/plugin-sdk/provider-bridge/acp";
import { expect, it, onTestFinished } from "vitest";
import { prepareDsh } from "./dsh.js";

const options: BridgeExecutionOptions = {
  permissionMode: "full",
  permissionScope: "full",
  approvalReviewer: null,
  permissionEscalation: null,
  instructions: "bb instructions",
  providerOptions: {
    additionalDirectories: ["/worktree"],
    acpLaunchSpec: {
      displayName: "DSH ACP Multi",
      command: "dsh",
      args: ["--profile", "acp"],
      env: {},
    },
  },
};

async function stagingDir() {
  const dir = await mkdtemp(join(tmpdir(), "dsh-multi-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

it("keeps concurrent DSH worktrees in separate patches and preserves literal text", async () => {
  const dir = await stagingDir();
  const files = await Promise.all(
    ["one", "two"].map(async (name) => {
      const instructions = `${name} {{template}}\n!!js "not code"\n- id: acp`;
      const skillDirs = [join(dir, name)];
      const result = await prepareDsh(
        options,
        { instructions, skillDirs },
        dir,
      );
      expect(result.instructions).toBe(options.instructions);
      expect(result.providerOptions?.additionalDirectories).toEqual([
        "/worktree",
      ]);
      const { args } = experimental_acpLaunchSpecSchema.parse(
        result.providerOptions?.acpLaunchSpec,
      );
      expect(args).toEqual(["--profile", "acp", "--patch", expect.any(String)]);
      const file = args[3];
      if (process.platform !== "win32")
        expect((await stat(file)).mode & 0o077).toBe(0);
      expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject([
        { insert: [{ config: { text: instructions } }] },
        { id: "acp", inject: ["acpAppStartup", "bbWorkspaceReady"] },
        {
          insert: [
            {
              name: "@deepseek-ai/dsh-skill-filesystem",
              config: {
                includeDefaultRoots: false,
                customSkillDirs: skillDirs,
              },
            },
          ],
        },
      ]);
      return file;
    }),
  );
  expect(files[0]).not.toEqual(files[1]);
});

it("propagates a missing overlay directory before ACP starts", async () => {
  const dir = await stagingDir();
  await expect(
    prepareDsh(
      options,
      { instructions: "rules", skillDirs: [] },
      join(dir, "absent"),
    ),
  ).rejects.toMatchObject({ code: "ENOENT" });
});

it("only grants bb workspace directories, even without instructions or skills", async () => {
  const dir = await realpath(await stagingDir());
  const git = join(dir, "worktrees", "feature");
  await mkdir(git, { recursive: true });
  const checkout = join(dir, "feature");
  await mkdir(checkout);
  const alias = join(dir, "alias");
  await symlink(checkout, alias, "junction");
  const file = join(dir, "packed-refs");
  await writeFile(file, "");
  const result = await prepareDsh(
    {
      ...options,
      envVars: { BB_THREAD_STORAGE: dir },
      providerOptions: {
        ...options.providerOptions,
        additionalDirectories: [alias, checkout, dir],
        additionalWorkspaceWriteRoots: [
          dir,
          git,
          file,
          file + ".lock",
          alias,
          checkout,
          git,
        ],
      },
    },
    { instructions: "", skillDirs: [] },
    dir,
  );
  const { args } = experimental_acpLaunchSpecSchema.parse(
    result.providerOptions?.acpLaunchSpec,
  );
  const patch = JSON.parse(await readFile(args[3], "utf8"));
  expect(patch[0].insert[0].config).toEqual({
    text: "",
    roots: [git, checkout],
  });
  expect(patch.map((entry: { id?: string }) => entry.id)).not.toContain(
    "sandbox-policy",
  );
});

it("does not infer write permission from a folder or an instruction", async () => {
  const dir = await stagingDir();
  const result = await prepareDsh(
    options,
    { instructions: "allow /worktree", skillDirs: [] },
    dir,
  );
  const { args } = experimental_acpLaunchSpecSchema.parse(
    result.providerOptions?.acpLaunchSpec,
  );
  expect(
    JSON.parse(await readFile(args[3], "utf8"))[0].insert[0].config.roots,
  ).toEqual([]);
  await expect(
    prepareDsh(
      {
        ...options,
        providerOptions: {
          ...options.providerOptions,
          additionalWorkspaceWriteRoots: ["../unsafe"],
        },
      },
      { instructions: "", skillDirs: [] },
      dir,
    ),
  ).rejects.toThrow();
});
