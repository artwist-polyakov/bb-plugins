import { expect, it, vi, afterEach } from "vitest";
import { withFolderContext } from "./bridge.js";
import { prepareCodex } from "./codex.js";
import { collectContext } from "./context.js";
import { resolveFolders } from "./folders.js";

vi.mock("./folders.js", () => ({ resolveFolders: vi.fn() }));
vi.mock("./context.js", () => ({ collectContext: vi.fn() }));

const session = {
  threadId: "t",
  cwd: "/workspace",
  instructionMode: "append",
  options: {
    permissionMode: "full",
    permissionScope: "full",
    approvalReviewer: null,
    permissionEscalation: null,
    instructions: "baseline",
  },
};

function harness(policy: "prepare" | "check-roots" = "prepare") {
  const forwarded = vi.fn<(line: string) => void>();
  const bridge = withFolderContext(
    { handleLine: forwarded },
    prepareCodex,
    policy,
  );
  bridge.start?.({
    tempDir: "/temp",
    dataDir: "/data",
    pluginId: "codex-multi",
  });
  const send = (method: string, params: object) =>
    bridge.handleLine(
      JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    );
  return { send, forwarded };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("waits past the plugin timeout and keeps concurrent worktrees separate on the first turn", async () => {
  vi.useFakeTimers();
  try {
    const { send, forwarded } = harness();
    vi.mocked(resolveFolders).mockImplementation(async ({ cwd }) => {
      if (cwd === "/workspace")
        await new Promise((resolve) => setTimeout(resolve, 7000));
      return [cwd];
    });
    vi.mocked(collectContext).mockImplementation(async ([root]) => ({
      instructions: root,
      skillDirs: [root],
    }));
    send("thread/start", session);
    send("thread/resume", {
      ...session,
      threadId: "other",
      cwd: "/other",
      providerThreadId: "old",
    });
    await vi.advanceTimersByTimeAsync(5500);
    expect(forwarded).toHaveBeenCalledTimes(1);
    expect(JSON.parse(forwarded.mock.calls[0][0]).params).toMatchObject({
      providerThreadId: "old",
      options: { instructions: "baseline\n\n/other" },
    });
    await vi.advanceTimersByTimeAsync(1500);
    send("turn/start", {
      threadId: "t",
      providerThreadId: "new",
      options: session.options,
      input: [],
      clientRequestId: "creq_abcdefghij",
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(forwarded).toHaveBeenCalledTimes(3);
    for (const [line] of forwarded.mock.calls.slice(1)) {
      expect(JSON.parse(line).params.options).toMatchObject({
        instructions: "baseline\n\n/workspace",
        providerOptions: { multiRepoSkillDirs: ["/workspace"] },
      });
    }
  } finally {
    vi.useRealTimers();
  }
});

it("never forwards a session to the agent if collecting instructions fails", async () => {
  const { send, forwarded } = harness();
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  vi.mocked(resolveFolders).mockResolvedValue(["/app", "/api"]);
  vi.mocked(collectContext).mockRejectedValue(
    new Error("Cannot read /api/AGENTS.md"),
  );
  send("thread/fork", { ...session, sourceProviderThreadId: "old" });
  await vi.waitFor(() =>
    expect(output).toHaveBeenCalledWith(
      expect.stringContaining("Cannot read /api/AGENTS.md"),
    ),
  );
  expect(forwarded).not.toHaveBeenCalled();
});

it.each(["turn/start", "turn/steer"])(
  "blocks stale DSH permissions on %s",
  async (method) => {
    const { send, forwarded } = harness("check-roots");
    const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    vi.mocked(resolveFolders).mockResolvedValue(["/workspace", "/api"]);
    vi.mocked(collectContext).mockResolvedValue({
      instructions: "",
      skillDirs: [],
    });
    const options = {
      ...session.options,
      providerOptions: {
        additionalDirectories: ["/api"],
        additionalWorkspaceWriteRoots: ["/api"],
      },
    };
    send("thread/start", { ...session, options });
    await vi.waitFor(() => expect(forwarded).toHaveBeenCalledTimes(1));
    const turn = {
      threadId: "t",
      providerThreadId: "new",
      input: [],
      clientRequestId: "creq_abcdefghij",
      expectedTurnId: "running",
    };
    send(method, { ...turn, options });
    await vi.waitFor(() => expect(forwarded).toHaveBeenCalledTimes(2));
    send(method, {
      ...turn,
      options: {
        ...options,
        providerOptions: { additionalDirectories: ["/api"] },
      },
    });
    await vi.waitFor(() =>
      expect(output).toHaveBeenCalledWith(
        expect.stringContaining("workspace permissions changed"),
      ),
    );
    expect(forwarded).toHaveBeenCalledTimes(2);
  },
);
