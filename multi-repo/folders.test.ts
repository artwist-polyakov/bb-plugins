import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { resolveFolders } from "./folders.js";

const cli = vi.hoisted(() => vi.fn<() => Promise<{ stdout: string }>>());
vi.mock("@get-bb/plugin-sdk/process", () => ({
  experimental_execHostFile: cli,
}));

const json = (value: unknown) => ({ stdout: JSON.stringify(value) });

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "bb-multi-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const [cwd, checkout, worktree, docs, storage] = [
    "app",
    "api",
    "api wt",
    "docs",
    "storage",
  ].map((name) => join(root, name));
  await Promise.all(
    [cwd, checkout, worktree, docs, storage].map((dir) => mkdir(dir)),
  );
  const params = {
    threadId: "thread",
    cwd,
    options: {
      envVars: {
        BB_CLI: join(root, "bb"),
        BB_THREAD_ID: "thread",
        BB_PROJECT_ID: "project",
        BB_ENVIRONMENT_ID: "env",
        BB_THREAD_STORAGE: storage,
      },
      providerOptions: {
        additionalDirectories: [docs, worktree, storage],
        additionalWorkspaceWriteRoots: [join(checkout, ".git")],
      },
    },
  };
  const workspace = {
    id: "env",
    projectId: "project",
    hostId: "host",
    path: cwd,
    additionalPaths: [{ path: worktree, replaces: checkout }],
  };
  const project = { id: "project", sources: [{ hostId: "host" }] };
  const attached = [{ path: checkout }, { path: docs }];
  const run = () => {
    for (const value of [workspace, project, attached])
      cli.mockResolvedValueOnce(json(value));
    return resolveFolders(params);
  };
  return {
    root,
    cwd,
    checkout,
    worktree,
    docs,
    storage,
    workspace,
    params,
    project,
    attached,
    run,
  };
}

afterEach(() => {
  cli.mockReset();
});

it("uses this host's worktree in place of its checkout and excludes storage and git metadata", async () => {
  const f = await fixture();
  const alias = join(f.root, "docs alias");
  await symlink(f.docs, alias, "junction");
  f.attached.push({ path: alias });
  f.params.options.providerOptions.additionalDirectories.push(alias);
  await expect(f.run()).resolves.toEqual([f.cwd, f.docs, f.worktree]);
  expect(cli).toHaveBeenCalledWith(
    f.params.options.envVars.BB_CLI,
    ["project", "folder", "list", "project", "--host", "host", "--json"],
    expect.anything(),
  );
});

it("allows a workspace without a project checkout on this machine", async () => {
  const f = await fixture();
  f.project.sources = [{ hostId: "elsewhere" }];
  f.workspace.additionalPaths = [];
  f.params.options.providerOptions.additionalDirectories = [f.storage];
  await expect(f.run()).resolves.toEqual([f.cwd]);
  expect(cli).toHaveBeenCalledTimes(2);
});

it("refuses a dropped worktree even if the original checkout still exists", async () => {
  const f = await fixture();
  f.params.options.providerOptions.additionalDirectories = [f.docs, f.storage];
  await expect(f.run()).rejects.toThrow(f.worktree);
});

it("refuses stale folders and folders removed after attachment", async () => {
  const f = await fixture();
  f.params.options.providerOptions.additionalDirectories.push(f.checkout);
  await expect(f.run()).rejects.toThrow("folder list changed");
  f.params.options.providerOptions.additionalDirectories.pop();
  await rm(f.worktree, { recursive: true });
  await expect(f.run()).rejects.toThrow(f.worktree);
});

it("keeps CLI error output out of agent-visible errors", async () => {
  const f = await fixture();
  cli.mockRejectedValueOnce(new Error("sensitive details"));
  await expect(f.run()).rejects.toThrow(
    /^Cannot read workspace configuration with bb environment show\.$/,
  );
});
