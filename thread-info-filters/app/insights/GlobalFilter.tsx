import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSetAtom } from "jotai";
import type { PluginSidebarProject } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  allThreads,
  hasFilter,
  rememberFilter,
  type FilterHistory,
  type Period,
  type ThreadFilter,
} from "../../shared/filter.js";
import { globalFilterAtom } from "../preferences/atoms.js";
import { usePreferencesReady } from "../preferences/PreferencesSync.js";

function filterLabel(filter: ThreadFilter, projects: readonly PluginSidebarProject[]): string {
  const names = filter.projectIds.map(
    (id) => projects.find((p) => p.id === id)?.name ?? "Removed project",
  );
  if (filter.days) names.push(`Last ${filter.days} days`);
  return names.join(" · ");
}

function useFilterMounts(scroll: HTMLElement) {
  const [mounts, setMounts] = useState<{ button: HTMLElement; summary: HTMLElement } | null>(null);
  useLayoutEffect(() => {
    const body = scroll.parentElement;
    if (!body) return;
    const summary = document.createElement("div");
    summary.className = "tif-summary-host";
    body.insertBefore(summary, scroll);
    const button = document.createElement("div");
    button.className = "tif-button-host";
    const place = () => {
      const header = body.querySelector<HTMLElement>("[data-sidebar-header-slot]");
      const parent = header ?? summary;
      if (button.parentElement !== parent) parent.prepend(button);
      if (header && button !== header.lastElementChild) header.append(button);
    };
    place();
    const observer = new MutationObserver(place);
    observer.observe(body, { childList: true });
    const reserve = body.querySelector("[data-testid=app-sidebar-top-reserve-row]");
    if (reserve) observer.observe(reserve, { childList: true, subtree: true });
    setMounts({ button, summary });
    return () => {
      observer.disconnect();
      button.remove();
      summary.remove();
    };
  }, [scroll]);
  return mounts;
}

export function GlobalFilter({
  scroll,
  projects,
  history: { active, recent },
  hasHiddenProjects,
}: {
  scroll: HTMLElement;
  projects: readonly PluginSidebarProject[];
  history: FilterHistory;
  hasHiddenProjects: boolean;
}) {
  const mounts = useFilterMounts(scroll);
  const ready = usePreferencesReady();
  const setState = useSetAtom(globalFilterAtom);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const enabled = hasFilter(active);
  const label = filterLabel(active, projects);
  const projectLabel =
    active.projectIds.length > 1
      ? active.projectIds.length + " projects"
      : active.projectIds.length === 1
        ? filterLabel({ projectIds: active.projectIds, days: null }, projects)
        : "";
  const sorted = [...projects].sort((a, b) => a.name.localeCompare(b.name));
  const choose = (next: ThreadFilter) => setState((old) => ({ ...old, active: next }));
  const close = () => {
    setState((old) =>
      hasFilter(old.active) ? { ...old, recent: rememberFilter(old.recent, old.active) } : old,
    );
    setOpen(false);
    setSearch("");
  };
  const clear = () => {
    setState((old) => ({ active: allThreads, recent: rememberFilter(old.recent, old.active) }));
    setOpen(false);
    setSearch("");
  };
  if (!mounts) return null;
  return (
    <>
      {createPortal(
        <Popover open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={!ready}
              aria-label="Global filter"
              title="Global filter"
              className="tif-filter-button"
              data-filtered={enabled}
            >
              <Icon name="FilterHorizontal" aria-hidden="true" />
              <span>Global filter</span>
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="tif-filter-popover" mobileTitle="Global filter">
            <div className="tif-picker">
              <fieldset>
                <legend>Last message</legend>
                <div className="tif-periods">
                  {([null, 10, 30, 90] as const).map((days: Period) => (
                    <button
                      key={days ?? "any"}
                      type="button"
                      aria-label={days ? `Last ${days} days` : "Any time"}
                      aria-pressed={days === active.days}
                      onClick={() => choose({ ...active, days })}
                    >
                      {days ? days + " days" : "Any time"}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>Projects</legend>
                <input
                  className="tif-search"
                  type="search"
                  aria-label="Find a project"
                  placeholder="Find a project…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <div className="tif-projects">
                  <label>
                    <input
                      type="checkbox"
                      checked={!active.projectIds.length}
                      onChange={() => choose({ ...active, projectIds: [] })}
                    />
                    {hasHiddenProjects ? "All except hidden projects" : "All projects"}
                  </label>
                  {sorted
                    .filter((project) =>
                      project.name.toLowerCase().includes(search.trim().toLowerCase()),
                    )
                    .map((project) => (
                      <label key={project.id}>
                        <input
                          type="checkbox"
                          checked={active.projectIds.includes(project.id)}
                          onChange={() => {
                            const ids = new Set(active.projectIds);
                            if (ids.has(project.id)) ids.delete(project.id);
                            else ids.add(project.id);
                            choose({ ...active, projectIds: [...ids].sort() });
                          }}
                        />
                        {project.name}
                      </label>
                    ))}
                </div>
              </fieldset>
              {recent.length > 0 && (
                <fieldset>
                  <legend>Recents</legend>
                  <div className="tif-recents">
                    {recent.map((item) => (
                      <button
                        key={JSON.stringify(item)}
                        type="button"
                        title={filterLabel(item, projects)}
                        onClick={() => {
                          setState((old) => ({
                            active: item,
                            recent: rememberFilter(rememberFilter(old.recent, old.active), item),
                          }));
                          setOpen(false);
                          setSearch("");
                        }}
                      >
                        {filterLabel(item, projects)}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
              <div className="tif-footer">
                <button type="button" className="tif-link" disabled={!enabled} onClick={clear}>
                  Clear filter
                </button>
                <button type="button" className="tif-done" onClick={close}>
                  Done
                </button>
              </div>
            </div>
          </PopoverContent>
        </Popover>,
        mounts.button,
      )}
      {enabled &&
        createPortal(
          <div className="tif-chip">
            <button
              type="button"
              title={label}
              aria-label={`Edit filter: ${label}`}
              onClick={() => setOpen(true)}
            >
              {projectLabel && <span className="tif-chip-project">{projectLabel}</span>}
              {projectLabel && active.days && <span aria-hidden="true">·</span>}
              {active.days && <span>Last {active.days} days</span>}
            </button>
            <button
              className="tif-clear"
              type="button"
              aria-label="Clear global filter"
              title="Clear global filter"
              onClick={clear}
            >
              ×
            </button>
          </div>,
          mounts.summary,
        )}
    </>
  );
}
