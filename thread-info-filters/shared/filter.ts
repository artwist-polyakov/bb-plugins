export type Period = 10 | 30 | 90 | null;

export interface ThreadFilter {
  projectIds: string[];
  days: Period;
}

export const allThreads: ThreadFilter = { projectIds: [], days: null };
const dayMs = 86_400_000;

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
