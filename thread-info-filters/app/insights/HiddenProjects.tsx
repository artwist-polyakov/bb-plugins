import { useLayoutEffect, useRef, useState } from "react";
import {
  experimental_useRpcMutation,
  experimental_useRpcQuery,
  experimental_useSidebarThreads,
} from "@get-bb/plugin-sdk/app";
import { isNonImeKey } from "@/lib/ime-keyboard";
import { threadListRpcContract } from "../../shared/contract.js";
import { searchProjects } from "../../shared/filter.js";

export function useHiddenProjects() {
  return experimental_useRpcQuery({
    contract: threadListRpcContract,
    method: "listHiddenProjects",
    input: null,
  });
}

export function HiddenProjectsStatus({ query }: { query: ReturnType<typeof useHiddenProjects> }) {
  if (!query.error) {
    return <p role="status" className="tif-list-status">Loading hidden projects…</p>;
  }
  return (
    <p role="alert" className="tif-list-status">
      Couldn’t load hidden projects.{" "}
      <button type="button" className="tif-link" onClick={() => void query.refetch()}>Retry</button>
    </p>
  );
}

export function HiddenProjectsSettings() {
  const { projects, status } = experimental_useSidebarThreads();
  const query = useHiddenProjects();
  const [search, setSearch] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const ready = !!query.data && status === "ready";
  useLayoutEffect(() => {
    const list = listRef.current;
    const viewport = list?.closest<HTMLElement>("[data-page-scroll-viewport]");
    const page = viewport?.firstElementChild;
    if (!ready || !list || !viewport || !page) return;

    // Leave room for BB's header, section text and bottom padding at any window size.
    const fit = () => {
      const otherContent = page.getBoundingClientRect().height - list.getBoundingClientRect().height;
      list.style.height = `${Math.max(0, viewport.clientHeight - otherContent)}px`;
    };
    fit();
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    observer.observe(viewport);
    observer.observe(page);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [ready]);
  const change = experimental_useRpcMutation({
    contract: threadListRpcContract,
    method: "setProjectHidden",
    optimistic({ projectId, hidden }, cache) {
      cache.update("listHiddenProjects", null, (ids) => {
        const next = new Set(ids);
        if (hidden) next.add(projectId);
        else next.delete(projectId);
        return [...next];
      });
    },
  });
  if (!query.data) return <HiddenProjectsStatus query={query} />;
  if (status === "error") return <p role="alert">Couldn’t load the project list.</p>;
  if (status === "loading") return <p role="status">Loading projects…</p>;
  const hidden = new Set(query.data);
  const matches = searchProjects(projects, search);
  const changeSearch = (value: string) => {
    setSearch(value);
    if (listRef.current) listRef.current.scrollTop = 0;
  };
  return (
    <div>
      <input
        className="tif-search"
        type="search"
        aria-label="Find a project"
        placeholder="Find a project…"
        value={search}
        onChange={(event) => changeSearch(event.target.value)}
        onKeyDown={(event) => {
          if (search && isNonImeKey(event, "Escape")) {
            event.preventDefault();
            event.stopPropagation();
            changeSearch("");
          }
        }}
      />
      <div
        ref={listRef}
        className="tif-projects tif-settings-projects"
        role="group"
        aria-label="Hidden projects"
      >
        {matches.length === 0 && (
          <p role="status" className="tif-list-status">
            {search.trim() ? "No matching projects." : "No projects yet."}
          </p>
        )}
        {matches.map((project) => (
          <label key={project.id}>
            <input
              type="checkbox"
              checked={hidden.has(project.id)}
              disabled={change.pendingInputs.some((input) => input.projectId === project.id)}
              onChange={(event) => {
                void change.mutate({ projectId: project.id, hidden: event.target.checked }).catch(() => {
                  // The SDK reverts the checkbox and exposes the error below.
                });
              }}
            />
            {project.name}
          </label>
        ))}
      </div>
      {change.error && <p role="alert">Couldn’t save hidden projects. {change.error.message}</p>}
    </div>
  );
}
