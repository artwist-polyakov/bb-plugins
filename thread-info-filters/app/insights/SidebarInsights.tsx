import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { useAtomValue } from "jotai";
import {
  experimental_useSidebarThreads,
  useRpc,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { threadListRpcContract } from "../../shared/contract.js";
import { hasFilter, matchesFilter, visibleFilterHistory } from "../../shared/filter.js";
import { globalFilterAtom, sidebarThreadLifecyclesAtom } from "../preferences/atoms.js";
import { buildSidebarData, getSidebarData, SidebarDataContext } from "../model/use-sidebar-data.js";
import { listSection, placeFilteredThreads, withoutHiddenProjects } from "../model/sidebar-thread.js";
import { GlobalFilter } from "./GlobalFilter.js";
import { StatStore, threadRevision } from "./stat-store.js";
import { ThreadInfo, ClockContext, StatsContext, InfoDialogContext } from "./ThreadInfo.js";

const noSubscription = () => () => {};
const zero = () => 0;

export function SidebarInsights({
  scrollElement,
  hiddenProjectIds,
  children,
}: {
  scrollElement: HTMLElement;
  hiddenProjectIds: readonly string[];
  children: ReactNode;
}) {
  const rpc = useRpc<typeof threadListRpcContract>();
  const [store] = useState(() => new StatStore((batch) => rpc.call("threadStats", batch)));
  const [now, setNow] = useState(Date.now);
  const [infoThread, setInfoThread] = useState<PluginSidebarThread | null>(null);
  const infoOpen = infoThread !== null;
  const infoDialog = useMemo(() => ({ show: setInfoThread, isOpen: infoOpen }), [infoOpen]);
  const lifecycles = useAtomValue(sidebarThreadLifecyclesAtom);
  const fullSource = experimental_useSidebarThreads({ experimental_lifecycles: lifecycles });
  const saved = useAtomValue(globalFilterAtom);
  const hidden = useMemo(() => new Set(hiddenProjectIds), [hiddenProjectIds]);
  const source = useMemo(() => withoutHiddenProjects(fullSource, hidden), [fullSource, hidden]);
  const history = useMemo(() => visibleFilterHistory(saved, hidden), [saved, hidden]);
  const filter = history.active;
  const filtering = hasFilter(filter);
  const byDate = filter.days !== null;
  const archived = source.experimental_archived;
  useEffect(() => {
    if (
      filtering &&
      archived?.status === "ready" &&
      archived.hasNextPage &&
      !archived.isFetchingNextPage &&
      !archived.isFetchNextPageError
    ) {
      void archived.fetchNextPage();
    }
  }, [archived, filtering]);
  const archivePending =
    filtering &&
    archived !== null &&
    !archived.isFetchNextPageError &&
    (archived.status === "loading" || archived.hasNextPage);

  const statsRevision = useSyncExternalStore(
    byDate ? store.subscribe : noSubscription,
    byDate ? store.snapshot : zero,
  );
  const candidates = useMemo(
    () =>
      source.threads.filter(
        (t) =>
          !t.isHidden && (!filter.projectIds.length || filter.projectIds.includes(t.projectId)),
      ),
    [source.threads, filter.projectIds],
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      window.clearInterval(timer);
      store.clearPending();
    };
  }, [store]);
  useEffect(() => {
    if (byDate)
      for (const thread of candidates) store.request(thread.id, threadRevision(thread, now));
  }, [store, candidates, byDate, now]);

  const base = useMemo(() => getSidebarData(source), [source]);
  const projection = useMemo(() => {
    if (!filtering) return { data: base, loading: false, errors: 0, empty: false };
    let loading = false;
    let errors = 0;
    const matches = candidates.filter((thread) => {
      const value = byDate ? store.get(thread.id) : undefined;
      if (byDate && !value) loading = true;
      if (value?.error) errors++;
      return matchesFilter(filter, thread.projectId, value?.stats?.last?.at ?? null, now);
    });
    const placed = placeFilteredThreads(fullSource.threads, matches);
    const projects = new Set(placed.map((t) => t.projectId));
    const sections = new Set(placed.map(listSection));
    const data = buildSidebarData(
      source.status,
      placed,
      source.projects.filter((p) => projects.has(p.id)),
      source.sections.filter((s) => sections.has(s.id)),
    );
    return {
      data: {
        ...data,
        personalProject: base.personalProject,
        projectNamesById: base.projectNamesById,
      },
      loading,
      errors,
      empty: matches.length === 0,
    };
  }, [base, candidates, source, fullSource.threads, filter, filtering, byDate, now, store, statsRevision]);
  const revealReady = source.status === "ready" && !projection.loading && !archivePending;
  const model = useMemo(
    () => ({
      ...projection.data,
      archived: source.experimental_archived,
      sourceThreads: fullSource.threads,
      revealReady,
    }),
    [projection.data, source.experimental_archived, fullSource.threads, revealReady],
  );
  const selected = infoThread && (source.threads.find((t) => t.id === infoThread.id) ?? infoThread);
  return (
    <StatsContext.Provider value={store}>
      <ClockContext.Provider value={now}>
        <InfoDialogContext.Provider value={infoDialog}>
          <GlobalFilter
            scroll={scrollElement}
            projects={source.projects}
            history={history}
            hasHiddenProjects={hidden.size > 0}
          />
          {archivePending && (
            <p className="tif-list-status" role="status">
              Checking archived threads…
            </p>
          )}
          {projection.loading && (
            <p className="tif-list-status" role="status">
              Checking message dates…
            </p>
          )}
          {projection.errors > 0 && (
            <p className="tif-list-status" role="alert">
              Couldn’t read {projection.errors} thread(s).{" "}
              <button
                className="tif-link"
                onClick={() => {
                  for (const t of candidates)
                    if (store.get(t.id)?.error) store.request(t.id, threadRevision(t, now), true);
                }}
              >
                Retry
              </button>
            </p>
          )}
          {projection.empty &&
            !archivePending &&
            !projection.loading &&
            !projection.errors &&
            source.status === "ready" && (
              <p className="tif-list-status" role="status">
                No matching threads
              </p>
            )}
          <SidebarDataContext.Provider value={model}>{children}</SidebarDataContext.Provider>
          <Dialog
            open={selected !== null}
            onOpenChange={(open) => {
              if (!open) setInfoThread(null);
            }}
          >
            {selected && (
              <DialogContent className="tif-dialog" aria-describedby={undefined}>
                <DialogHeader>
                  <DialogTitle>{selected.displayTitle}</DialogTitle>
                </DialogHeader>
                <ThreadInfo thread={selected} />
              </DialogContent>
            )}
          </Dialog>
        </InfoDialogContext.Provider>
      </ClockContext.Provider>
    </StatsContext.Provider>
  );
}
