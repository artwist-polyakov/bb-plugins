import { expect, it } from "vitest";
import { z } from "zod";
import type { CodexAppServerConnection } from "../../../plugins/provider-codex/src/bridge/app-server-connection.js";
import { FULL_ACCESS_SESSION_OPTIONS } from "../../../plugins/provider-codex/src/bridge/fake-codex-app-server-harness.js";
import { resolveCodexInstructionOverrides } from "../../../plugins/provider-codex/src/session-params.js";
import { attachWorkspaceSkills, prepareCodex } from "./codex.js";

function session(dir: string, rejectRoots = false) {
  const calls: unknown[] = [];
  const connection: CodexAppServerConnection = {
    exited: false,
    async kill() {},
    async request({ method, params, resultSchema }) {
      calls.push([method, params]);
      if (rejectRoots && method === "skills/extraRoots/set") {
        throw new Error("unsupported roots");
      }
      return resultSchema.parse({});
    },
  };
  const options = prepareCodex(
    {
      ...FULL_ACCESS_SESSION_OPTIONS,
      instructions: "bb",
      providerOptions: { memoryEnabled: false },
    },
    { instructions: "worktree", skillDirs: [dir] },
  );
  attachWorkspaceSkills(connection, options);
  const send = (method: string, params = {}) =>
    connection.request({ method, params, resultSchema: z.unknown() });
  return { calls, send, options };
}

it.each(["thread/start", "thread/resume", "thread/fork"])(
  "passes instructions and installs skills before %s without a global catalog",
  async (method) => {
    const { calls, send, options } = session("/worktree");
    const params = resolveCodexInstructionOverrides({
      instructionMode: "append",
      options,
    });
    await send(method, params);
    expect(options.providerOptions?.memoryEnabled).toBe(false);
    expect(calls).toEqual([
      ["skills/extraRoots/set", { extraRoots: ["/worktree"] }],
      [method, { developerInstructions: "bb\n\nworktree" }],
    ]);
  },
);

it("keeps workspace skills isolated across catalog changes", async () => {
  const a = session("/a");
  const b = session("/b");
  for (const { send } of [a, b]) {
    await send("skills/extraRoots/set", { extraRoots: ["/shared"] });
    await send("thread/start");
    await send("skills/extraRoots/set", { extraRoots: [] });
  }
  for (const [calls, root] of [
    [a.calls, "/a"],
    [b.calls, "/b"],
  ]) {
    expect(calls).toEqual([
      ["skills/extraRoots/set", { extraRoots: ["/shared", root] }],
      ["thread/start", {}],
      ["skills/extraRoots/set", { extraRoots: [root] }],
    ]);
  }
});

it("stops before thread creation when the app-server rejects skill roots", async () => {
  const { calls, send } = session("/worktree", true);
  await expect(send("thread/start")).rejects.toThrow("unsupported roots");
  expect(calls).toEqual([
    ["skills/extraRoots/set", { extraRoots: ["/worktree"] }],
  ]);
});
