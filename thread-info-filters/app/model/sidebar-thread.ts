import type { PluginSidebarThread, PluginSidebarThreadsState } from "@get-bb/plugin-sdk/app";

export type SidebarThread = PluginSidebarThread & {
  listParentId?: string | null;
  listSectionId?: string | null;
};

export function listParent(thread: SidebarThread): string | null {
  return thread.listParentId === undefined ? thread.parentThreadId : thread.listParentId;
}

export function listSection(thread: SidebarThread): string | null {
  return thread.listSectionId === undefined ? thread.sectionId : thread.listSectionId;
}

export function placeFilteredThreads(
  source: readonly SidebarThread[],
  matches: readonly SidebarThread[],
): SidebarThread[] {
  const all = new Map(source.filter((t) => !t.isHidden).map((t) => [t.id, t]));
  const visible = new Set(matches.map((t) => t.id));
  return matches.map((thread) => {
    if (!thread.parentThreadId || visible.has(thread.parentThreadId)) return thread;
    let ancestor = thread;
    const visited = new Set([thread.id]);
    while (ancestor.parentThreadId) {
      const parent = all.get(ancestor.parentThreadId);
      if (!parent || visited.has(parent.id)) break;
      if (visible.has(parent.id)) return { ...thread, listParentId: parent.id };
      visited.add(parent.id);
      ancestor = parent;
    }
    return { ...thread, listParentId: null, listSectionId: ancestor.sectionId };
  });
}

export function withoutHiddenProjects(
  source: PluginSidebarThreadsState,
  hidden: ReadonlySet<string>,
): PluginSidebarThreadsState {
  if (!hidden.size) return source;
  return {
    ...source,
    projects: source.projects.filter((project) => !hidden.has(project.id)),
    threads: placeFilteredThreads(
      source.threads,
      source.threads.filter((thread) => !thread.isHidden && !hidden.has(thread.projectId)),
    ),
  };
}
