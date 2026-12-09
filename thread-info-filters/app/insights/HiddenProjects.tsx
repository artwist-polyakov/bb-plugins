import {
  experimental_useRpcMutation,
  experimental_useRpcQuery,
  experimental_useSidebarThreads,
} from "@get-bb/plugin-sdk/app";
import { threadListRpcContract } from "../../shared/contract.js";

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
  return (
    <div>
      <div className="tif-projects" role="group" aria-label="Hidden projects">
        {[...projects].sort((a, b) => a.name.localeCompare(b.name)).map((project) => (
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
