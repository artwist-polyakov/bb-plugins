import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_RECENT_DAYS,
  buildThreadHighlights,
  parseRecentDays,
  resolveThreadHighlight,
} from "./highlight.ts";

const NOW = 1_800_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT = NOW - 3 * DAY_MS;

function makeThread(overrides = {}) {
  return {
    id: "thr_test",
    status: "idle",
    runtimeStatus: "idle",
    hasPendingInteraction: false,
    activity: {
      workflows: 0,
      backgroundAgents: 0,
      backgroundCommands: 0,
      planMode: 0,
    },
    indicator: "none",
    indicatorLabel: null,
    isUnread: false,
    updatedAt: RECENT,
    latestAttentionAt: RECENT,
    ...overrides,
  };
}

function makeOptions(overrides = {}) {
  return {
    activeThreadId: null,
    isAppFocused: true,
    now: NOW,
    recentDays: 7,
    ...overrides,
  };
}

describe("resolveThreadHighlight", () => {
  it("prioritizes waiting for input over work and unread completion", () => {
    const thread = makeThread({
      status: "active",
      runtimeStatus: "active",
      hasPendingInteraction: true,
      isUnread: true,
    });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), "waiting");
  });

  it("keeps an unread error red", () => {
    const thread = makeThread({
      status: "error",
      runtimeStatus: "error",
      indicator: "unread-error",
      isUnread: true,
    });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), "waiting");
  });

  it("clears the red mark once the failed thread has been read", () => {
    const thread = makeThread({
      status: "error",
      runtimeStatus: "error",
      indicator: "none",
      isUnread: false,
    });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), null);
  });

  it("keeps a pending question red after the thread has been read", () => {
    const thread = makeThread({
      status: "error",
      runtimeStatus: "error",
      indicator: "waiting-for-input",
      hasPendingInteraction: true,
      isUnread: false,
    });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), "waiting");
  });

  it("marks live runtime work as working", () => {
    const thread = makeThread({ runtimeStatus: "active", isUnread: true });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), "working");
  });

  it("marks background activity as working", () => {
    const thread = makeThread({
      activity: {
        workflows: 0,
        backgroundAgents: 1,
        backgroundCommands: 0,
        planMode: 0,
      },
    });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), "working");
  });

  it("marks an unread idle result as review", () => {
    const thread = makeThread({ isUnread: true, indicator: "unread-success" });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), "review");
  });

  it("removes review highlighting from the thread being viewed", () => {
    const thread = makeThread({ id: "thr_open", isUnread: true });
    assert.equal(
      resolveThreadHighlight(thread, makeOptions({ activeThreadId: "thr_open" })),
      null,
    );
  });

  it("shows review on the selected thread while BB is unfocused", () => {
    const thread = makeThread({ id: "thr_open", isUnread: true });
    assert.equal(
      resolveThreadHighlight(
        thread,
        makeOptions({ activeThreadId: "thr_open", isAppFocused: false }),
      ),
      "review",
    );
  });

  it("does not revive a read selected thread when BB loses focus", () => {
    const thread = makeThread({ id: "thr_open", isUnread: false });
    assert.equal(
      resolveThreadHighlight(
        thread,
        makeOptions({ activeThreadId: "thr_open", isAppFocused: false }),
      ),
      null,
    );
  });

  it("does not highlight a read idle thread", () => {
    assert.equal(resolveThreadHighlight(makeThread(), makeOptions()), null);
  });

  it("keeps highlighting at the exact recency boundary", () => {
    const thread = makeThread({
      isUnread: true,
      latestAttentionAt: NOW - 7 * DAY_MS,
    });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), "review");
  });

  it("drops highlighting older than the configured window", () => {
    const thread = makeThread({
      isUnread: true,
      latestAttentionAt: NOW - 7 * DAY_MS - 1,
    });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), null);
  });

  it("does not let a rename or pin refresh an old review", () => {
    const thread = makeThread({
      isUnread: true,
      updatedAt: NOW,
      latestAttentionAt: NOW - 30 * DAY_MS,
    });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), null);
  });

  it("recognizes a newly started run of an older thread", () => {
    const thread = makeThread({
      status: "active",
      runtimeStatus: "active",
      updatedAt: NOW,
      latestAttentionAt: NOW - 30 * DAY_MS,
    });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), "working");
  });

  it("does not highlight stale work", () => {
    const thread = makeThread({
      status: "active",
      runtimeStatus: "active",
      updatedAt: NOW - 8 * DAY_MS,
      latestAttentionAt: NOW - 30 * DAY_MS,
    });
    assert.equal(resolveThreadHighlight(thread, makeOptions()), null);
  });
});

describe("buildThreadHighlights", () => {
  it("returns tones only for rows that need paint", () => {
    const threads = [
      makeThread({ id: "thr_read" }),
      makeThread({ id: "thr_review", isUnread: true }),
      makeThread({ id: "thr_waiting", hasPendingInteraction: true }),
    ];
    assert.deepEqual([...buildThreadHighlights(threads, makeOptions())], [
      ["thr_review", "review"],
      ["thr_waiting", "waiting"],
    ]);
  });
});

describe("parseRecentDays", () => {
  it("uses seven days for a missing or invalid setting", () => {
    assert.equal(parseRecentDays(undefined), DEFAULT_RECENT_DAYS);
    assert.equal(parseRecentDays("14"), DEFAULT_RECENT_DAYS);
    assert.equal(parseRecentDays(Number.NaN), DEFAULT_RECENT_DAYS);
  });

  it("normalizes persisted values to the supported range", () => {
    assert.equal(parseRecentDays(7.9), 7);
    assert.equal(parseRecentDays(0), 1);
    assert.equal(parseRecentDays(500), 365);
  });
});
