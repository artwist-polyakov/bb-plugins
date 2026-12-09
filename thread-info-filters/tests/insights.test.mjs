import { expect, test } from "bun:test";
import { matchesFilter, rememberFilter, allThreads, searchProjects, visibleFilterHistory } from "../shared/filter.ts";
import { readThreadStats } from "../shared/stats.ts";
import { placeFilteredThreads, listParent, listSection, withoutHiddenProjects } from "../app/model/sidebar-thread.ts";
import {
  buildSectionThreadList,
  resolveSidebarProjectId,
} from "../app/model/project-thread-groups.ts";
import { buildPinnedSidebarState } from "../app/model/pinned-sidebar-threads.ts";
import {
  collapseParentThreads,
  createThreadUnreadPredicate,
} from "../app/model/read-status-grouping.ts";
import { resolveThreadRevealExpansion } from "../app/list/useSidebarThreadReveal.ts";
import {
  collectSectionThreadDndLookup,
  resolveSectionThreadDropDecision,
} from "../app/dnd/useSectionThreadDnd.ts";
import { getSidebarThreadRowDroppableId } from "../app/rows/sidebarThreadRowDroppable.ts";
import { resolveSidebarNestPreviewBeforeKey } from "../app/dnd/sidebarNestPreviewPlacement.ts";
import { StatStore } from "../app/insights/stat-store.ts";
import {
  hydratePreferences,
  resetPreferencesSyncForTest,
  schedulePreferenceWrite,
} from "../app/preferences/preferences-sync.ts";

const now = Date.UTC(2026, 11, 8);
const day = 86_400_000;

test("saving the filter starts immediately and preserves the last selection during an in-flight write", async () => {
  const sent = [];
  const firstWrite = Promise.withResolvers();
  const secondWrite = Promise.withResolvers();
  try {
    await hydratePreferences({
      async call(method, input) {
        if (method === "listPreferences") return { preferences: {} };
        sent.push(input.value);
        if (sent.length === 1) return firstWrite.promise;
        secondWrite.resolve();
      },
    });
    const first = { active: { days: 30, projectIds: ["atlas"] }, recent: [] };
    const final = { ...first, recent: [first.active] };
    schedulePreferenceWrite("globalFilter", first);
    schedulePreferenceWrite("globalFilter", final);
    expect(sent).toEqual([first]);
    firstWrite.resolve();
    await secondWrite.promise;
    expect(sent).toEqual([first, final]);
  } finally {
    resetPreferencesSyncForTest();
  }
});

test("date boundaries use the last message and intersect with the selected projects", () => {
  for (const days of [10, 30, 90]) {
    const filter = { days, projectIds: ["a", "b"] };
    const cutoff = now - days * day;
    expect(matchesFilter(filter, "b", cutoff, now)).toBe(true);
    expect(matchesFilter(filter, "a", cutoff - 1, now)).toBe(false);
    expect(matchesFilter(filter, "a", null, now)).toBe(false);
    expect(matchesFilter(filter, "c", now, now)).toBe(false);
  }
  expect(matchesFilter(allThreads, "a", null, now)).toBe(true);
});

test("recents keep five distinct used combinations in order, including after clear and reselect", () => {
  let history = [];
  for (let i = 0; i < 7; i++)
    history = rememberFilter(history, { days: 30, projectIds: ["b", String(i)] });
  history = rememberFilter(history, { days: 30, projectIds: ["4", "b"] });
  expect(history.map((f) => f.projectIds)).toEqual(
    ["4", "6", "5", "3", "2"].map((id) => [id, "b"]),
  );
  expect(rememberFilter(history, allThreads)).toEqual(history);
});

test("search matches part of a project name in either case and keeps the full list intact", () => {
  const projects = [{ name: "План маршрута" }, { name: "Атлас" }, { name: "Карта маршрута" }];
  expect(searchProjects(projects, "  МАРШ  ")).toEqual([projects[2], projects[0]]);
  expect(searchProjects(projects, "  ")).toEqual([projects[1], projects[2], projects[0]]);
  expect(searchProjects(projects, "компас")).toEqual([]);
  expect(projects[0].name).toBe("План маршрута");
});

test("hidden projects are removed from the picker history without broadening recent presets", () => {
  const mixed = { projectIds: ["a", "b"], days: 30 };
  const onlyHidden = { projectIds: ["b"], days: 10 };
  const onlyVisible = { projectIds: ["a"], days: 30 };
  const dateOnly = { projectIds: [], days: 90 };
  const saved = { active: mixed, recent: [onlyHidden, mixed, dateOnly, onlyVisible] };
  const hidden = new Set(["b"]);
  expect(visibleFilterHistory(saved, hidden)).toEqual({
    active: onlyVisible, recent: [onlyVisible, dateOnly],
  });
  expect(visibleFilterHistory({ active: onlyHidden, recent: [] }, hidden).active)
    .toEqual({ projectIds: [], days: 10 });
  expect(visibleFilterHistory(saved, new Set())).toBe(saved);
  expect(saved.active.projectIds).toEqual(["a", "b"]);
});

function thread(id, fields = {}) {
  return {
    id,
    projectId: "a",
    sectionId: null,
    parentThreadId: null,
    pinnedAt: null,
    pinSortKey: null,
    environment: { id: null },
    isHidden: false,
    createdAt: now,
    latestAttentionAt: now,
    ...fields,
  };
}

test("all projects excludes hidden projects across sections and keeps new and empty projects", () => {
  const hiddenParent = thread("parent", { projectId: "b", sectionId: "maps", pinnedAt: now });
  const child = thread("child", { parentThreadId: "parent" });
  const source = {
    status: "ready",
    projects: ["a", "b", "new", "empty"].map((id) => ({ id })),
    sections: [{ id: "maps" }],
    threads: [hiddenParent, child, thread("old", { projectId: "b", archivedAt: now }), thread("new", { projectId: "new" })],
    experimental_archived: { status: "ready", hasNextPage: true },
  };
  const visible = withoutHiddenProjects(source, new Set(["b"]));
  expect(visible.projects.map((p) => p.id)).toEqual(["a", "new", "empty"]);
  expect(visible.threads.map((t) => t.id)).toEqual(["child", "new"]);
  expect(listParent(visible.threads[0])).toBeNull();
  expect(listSection(visible.threads[0])).toBe("maps");
  expect(buildPinnedSidebarState({ threads: visible.threads, sourceThreads: source.threads })
    .rootNodes.map((node) => node.thread.id)).toEqual(["child"]);
  expect(visible.experimental_archived).toBe(source.experimental_archived);
  expect(withoutHiddenProjects(source, new Set())).toBe(source);
  expect(withoutHiddenProjects(source, new Set(source.projects.map((p) => p.id))).threads).toEqual([]);
});

test("filtering promotes matching descendants and retains their actual section and inherited pin", () => {
  const root = thread("root", { sectionId: "s" });
  const middle = thread("middle", { parentThreadId: "root" });
  const child = thread("child", { parentThreadId: "middle" });
  const pinned = thread("pinned", { pinnedAt: now });
  const pinnedChild = thread("pinned-child", { parentThreadId: "pinned" });
  const source = [root, middle, child, pinned, pinnedChild];
  const placed = placeFilteredThreads(source, [child, pinnedChild]);
  expect(listParent(placed[0])).toBeNull();
  expect(listSection(placed[0])).toBe("s");
  expect(placed[0].sectionId).toBeNull();
  const pin = buildPinnedSidebarState({ sourceThreads: source, threads: placed });
  expect(pin.rootNodes.map((node) => node.thread.id)).toEqual(["pinned-child"]);
  const sectionItems = buildSectionThreadList(
    placed.filter((t) => !pin.effectivePinnedThreadIds.has(t.id)),
    undefined,
    [{ id: "s", name: "Section" }],
  );
  expect(sectionItems[0].group.hiddenThreads.map((t) => t.id)).toEqual(["child"]);
  const withRoot = placeFilteredThreads(source, [root, child]);
  expect(listParent(withRoot[1])).toBe("root");
  expect(withRoot[1].parentThreadId).toBe("middle");
});

test("navigating to a filtered grandchild opens its visible ancestors and their section", () => {
  const root = thread("root", {
    projectId: "atlas",
    sectionId: "maps",
    environment: { id: "map-env" },
  });
  const middle = thread("middle", { parentThreadId: root.id });
  const leaf = thread("leaf", { parentThreadId: middle.id, environment: { id: "leaf-env" } });
  const source = [root, middle, leaf];
  const visible = placeFilteredThreads(source, [root, leaf]);
  const threadById = new Map(visible.map((t) => [t.id, t]));
  const { threadIdsToExpand, environmentIdsToExpand, expansion } = resolveThreadRevealExpansion({
    thread: visible[1],
    threadById,
    effectivePinnedThreadIds: new Set(),
    organizationMode: "chronological",
    personalProjectId: null,
  });
  expect([...threadIdsToExpand]).toEqual([root.id]);
  expect([...environmentIdsToExpand].sort()).toEqual(["leaf-env", "map-env"]);
  expect(expansion).toEqual({ sectionKey: "chronological::maps" });
  expect(resolveSidebarProjectId(visible[1], threadById)).toBe("atlas");
  expect([...collapseParentThreads(visible, [])]).toEqual([root.id]);
  expect([...collapseParentThreads(visible, [root.id])]).toEqual([]);
});

test("a promoted unread root reveals its inherited section", () => {
  const parent = thread("old", { sectionId: "maps" });
  const child = thread("recent", { parentThreadId: parent.id, status: "idle", isUnread: true });
  const [visible] = placeFilteredThreads([parent, child], [child]);
  expect(createThreadUnreadPredicate(null)(visible)).toBe(true);
  const { expansion } = resolveThreadRevealExpansion({
    thread: visible,
    threadById: new Map([[visible.id, visible]]),
    effectivePinnedThreadIds: new Set(),
    organizationMode: "chronological",
    personalProjectId: null,
  });
  expect(expansion).toEqual({ sectionKey: "chronological::maps" });
});

test("a filtered child detaches when dropped into Threads, a section, or Pinned", () => {
  const parent = thread("parent", { sectionId: "original" });
  const child = thread("child", { parentThreadId: parent.id });
  const sections = [
    { id: "original", name: "Original" },
    { id: "target", name: "Target" },
  ];
  const [promoted] = placeFilteredThreads([parent, child], [child]);
  const tree = buildSectionThreadList([promoted], undefined, sections);
  const lookup = collectSectionThreadDndLookup(tree, "chronological");
  expect(listParent(promoted)).toBeNull();
  for (const [destination, sectionId] of [
    ["threads", null],
    ["section:target", "target"],
  ]) {
    const decision = resolveSectionThreadDropDecision(lookup, child.id, destination);
    expect(decision).toMatchObject({
      kind: "move",
      updates: [{ threadId: child.id, parentThreadId: null, sectionId }],
    });
  }
  expect(resolveSectionThreadDropDecision(lookup, child.id, "pinned")).toMatchObject({
    kind: "pin",
    pinThreadIds: [child.id],
    updates: [{ threadId: child.id, parentThreadId: null }],
  });
});

test("a visible grandparent can become the direct parent and the preview uses that destination", () => {
  const root = thread("root");
  const middle = thread("middle", { parentThreadId: root.id });
  const child = thread("child", { parentThreadId: middle.id });
  const target = thread("target");
  const sibling = thread("sibling", { parentThreadId: target.id, latestAttentionAt: now - 1 });
  const placed = placeFilteredThreads(
    [root, middle, child, target, sibling],
    [root, child, target, sibling],
  );
  const lookup = collectSectionThreadDndLookup(
    buildSectionThreadList(placed, undefined, []),
    "chronological",
  );
  expect(
    resolveSectionThreadDropDecision(lookup, child.id, getSidebarThreadRowDroppableId(root.id)),
  ).toMatchObject({
    kind: "nest",
    updates: [{ threadId: child.id, parentThreadId: root.id }],
  });
  expect(
    resolveSidebarNestPreviewBeforeKey({
      activeThread: placed[1],
      compareThreads: undefined,
      groupThreadsByEnvironment: false,
      parentThreadId: target.id,
      pinnedRootNodes: [],
      sections: [],
      threads: placed,
    }),
  ).toBe("thread:sibling");
});

test("reordering an explicitly pinned root preserves its parent outside Pinned", () => {
  const child = thread("child", { pinnedAt: 2, parentThreadId: "parent" });
  const other = thread("other", { pinnedAt: 1 });
  const lookup = collectSectionThreadDndLookup([], "chronological", [child, other]);
  expect(resolveSectionThreadDropDecision(lookup, child.id, "pinned")?.kind).toBe("unchanged");
  expect(resolveSectionThreadDropDecision(lookup, child.id, other.id)).toEqual({
    kind: "reorder-pinned",
    activeId: child.id,
    overId: other.id,
  });
});

const outline = (seq, role, preview, attachmentSummary = null) => ({
  id: String(seq),
  messageSeq: seq,
  role,
  preview,
  attachmentSummary,
});

test("stats count bb conversation rows, resolve exact event times and handle attachments and empty threads", async () => {
  const calls = [];
  const items = [
    outline(3, "user", "", { imageCount: 1, fileCount: 0 }),
    outline(15, "assistant", "A"),
    outline(20, "assistant", "B"),
  ];
  const sdk = {
    conversationOutline: async () => ({ items, maxSeq: 83 }),
    events: {
      list: async ({ afterSeq, limit, order }) => {
        expect([limit, order]).toEqual(["1", "asc"]);
        const seq = Number(afterSeq) + 1;
        calls.push(seq);
        return [{ seq, createdAt: seq * 100 }];
      },
    },
  };
  const stats = await readThreadStats(sdk, "one");
  expect([stats.user, stats.assistant, calls]).toEqual([1, 2, [3, 20]]);
  expect([
    stats.first.at,
    stats.last.at,
    stats.first.attachmentSummary.imageCount,
    stats.last.text,
  ]).toEqual([300, 2000, 1, "B"]);
  items.splice(1);
  calls.length = 0;
  const single = await readThreadStats(sdk, "one");
  expect(single.first).toEqual(single.last);
  expect(calls).toEqual([3]);
  items.splice(0);
  expect(await readThreadStats(sdk, "one")).toEqual({
    user: 0,
    assistant: 0,
    first: null,
    last: null,
  });
  items.push(outline(29, "assistant", "removed"));
  await expect(
    readThreadStats({ ...sdk, events: { list: async () => [] } }, "one"),
  ).rejects.toThrow("changed");
});

test("a stale in-flight batch cannot replace a thread's new revision; failed reads can be retried", async () => {
  const calls = [];
  let finish;
  const stats = { user: 0, assistant: 0, first: null, last: null };
  const store = new StatStore(async (batch) => {
    calls.push(batch);
    if (calls.length === 1)
      return new Promise((resolve) => {
        finish = resolve;
      });
    if (calls.length === 2) throw Error("offline");
    return batch.map(({ id }) => ({ id, ok: true, stats }));
  });
  const changed = () =>
    new Promise((resolve) => {
      const unsubscribe = store.subscribe(() => {
        unsubscribe();
        resolve();
      });
    });
  store.request("a", "1");
  store.request("a", "1");
  await new Promise((resolve) => setTimeout(resolve, 10));
  store.request("a", "2");
  const stale = changed();
  finish([{ id: "a", ok: true, stats }]);
  await stale;
  expect(store.get("a")).toBeUndefined();
  await changed();
  expect(store.get("a").error).toBe("offline");
  const retry = changed();
  store.request("a", "2", true);
  await retry;
  expect(store.get("a").stats).toEqual(stats);
  expect(calls.map((batch) => batch.map((t) => t.revision))).toEqual([["1"], ["2"], ["2"]]);
  store.clearPending();
});
