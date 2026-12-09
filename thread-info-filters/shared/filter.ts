export type Period = 10 | 30 | 90 | null;

export interface ThreadFilter {
  projectIds: string[];
  days: Period;
}

export interface FilterHistory {
  active: ThreadFilter;
  recent: ThreadFilter[];
}

export const allThreads: ThreadFilter = { projectIds: [], days: null };
const dayMs = 86_400_000;

export function searchProjects<T extends { name: string }>(projects: readonly T[], query: string): T[] {
  const term = query.trim().toLowerCase();
  return projects
    .filter((project) => project.name.toLowerCase().includes(term))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function hasFilter(filter: ThreadFilter): boolean {
  return filter.days !== null || filter.projectIds.length > 0;
}

export function matchesFilter(
  filter: ThreadFilter,
  projectId: string,
  lastMessageAt: number | null,
  now: number,
): boolean {
  return (
    (filter.projectIds.length === 0 || filter.projectIds.includes(projectId)) &&
    (filter.days === null || (lastMessageAt !== null && lastMessageAt >= now - filter.days * dayMs))
  );
}

export function rememberFilter(
  recent: readonly ThreadFilter[],
  filter: ThreadFilter,
): ThreadFilter[] {
  if (!hasFilter(filter)) return [...recent];
  const ids = [...new Set(filter.projectIds)].sort();
  return [
    { days: filter.days, projectIds: ids },
    ...recent.filter(
      (item) =>
        item.days !== filter.days ||
        item.projectIds.length !== ids.length ||
        !ids.every((id) => item.projectIds.includes(id)),
    ),
  ].slice(0, 5);
}

export function visibleFilterHistory(
  history: FilterHistory,
  hidden: ReadonlySet<string>,
): FilterHistory {
  if (hidden.size === 0) return history;
  function visible(filter: ThreadFilter): ThreadFilter {
    return { ...filter, projectIds: filter.projectIds.filter((id) => !hidden.has(id)) };
  }
  const recent = history.recent.reduceRight<ThreadFilter[]>((items, filter) => {
    const next = visible(filter);
    // An empty project list means all projects. Drop a preset that has lost its last project.
    if (filter.projectIds.length && !next.projectIds.length) return items;
    return rememberFilter(items, next);
  }, []);
  return { active: visible(history.active), recent };
}
