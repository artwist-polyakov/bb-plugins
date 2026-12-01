import { useCallback, useEffect, useMemo, useState } from "react";
import {
  definePluginApp,
  experimental_useSidebarThreads,
  useRealtime,
  useRpc,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import { Input } from "@/components/ui/input";
import type { rpcContract } from "./server";
import { ICONS_CHANGED, type ProjectIcons } from "./shared";

const THREAD_ID = /^thr_[a-z0-9]+$/;
// The flex box holding a sidebar row's agent icon and title. Its ::after is the
// last item, so `margin-left: auto` pins the icon right; on hover bb narrows
// the box for the archive and "…" buttons, and the icon moves with it.
const ROW_TITLE_BOX = "a[data-sidebar-thread-id] + .contents > span::after";
const BASE_CSS = `${ROW_TITLE_BOX} { margin-left: auto; padding-left: 0.375rem; flex: none; font-size: 0.8125rem; line-height: 1; }`;

function useProjectIcons(): { icons: ProjectIcons; error: string | null; save: (projectId: string, icon: string) => Promise<void> } {
  const rpc = useRpc<typeof rpcContract>();
  const [icons, setIcons] = useState<ProjectIcons>({});
  const [error, setError] = useState<string | null>(null);
  const report = useCallback((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)), []);
  const refetch = useCallback(() => {
    rpc.call("icons_list", null).then((result) => {
      setIcons(result.icons);
      setError(null);
    }, report);
  }, [rpc, report]);
  useEffect(refetch, [refetch]);
  useRealtime(ICONS_CHANGED, refetch);
  const save = useCallback(
    async (projectId: string, icon: string) => {
      try {
        setIcons((await rpc.call("icons_set", { projectId, icon })).icons);
        setError(null);
      } catch (cause) {
        report(cause);
      }
    },
    [rpc, report],
  );
  return { icons, error, save };
}

function cssString(value: string): string {
  return `"${value.replace(/[\\"]/g, "\\$&").replace(/[\r\n]+/g, " ")}"`;
}

/** One rule per sidebar row whose project has an icon. */
function ProjectIconsStyle() {
  const { threads } = experimental_useSidebarThreads();
  const { icons } = useProjectIcons();
  const css = useMemo(() => {
    const rules = threads.flatMap((thread) => {
      const icon = icons[thread.projectId];
      if (!icon || !THREAD_ID.test(thread.id)) return [];
      return [`a[data-sidebar-thread-id="${thread.id}"] + .contents > span::after { content: ${cssString(icon)}; }`];
    });
    return rules.length === 0 ? "" : [BASE_CSS, ...rules].join("\n");
  }, [threads, icons]);
  return css === "" ? null : <style>{css}</style>;
}

interface ProjectRow {
  id: string;
  name: string;
}

function IconField({ project, icon, onSave }: { project: ProjectRow; icon: string; onSave: (icon: string) => void }) {
  const [value, setValue] = useState(icon);
  useEffect(() => setValue(icon), [icon]);
  return (
    <label className="flex items-center gap-3 py-1 text-sm">
      <Input
        className="w-14 text-center"
        aria-label={`Icon for ${project.name}`}
        placeholder="—"
        maxLength={16}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => {
          if (value.trim() !== icon) onSave(value.trim());
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
      <span className="min-w-0 truncate">{project.name}</span>
    </label>
  );
}

function ProjectIconsSettings() {
  const sdk = useSdk();
  const { icons, error, save } = useProjectIcons();
  const [projects, setProjects] = useState<ProjectRow[] | null>(null);
  useEffect(() => {
    sdk.projects.list({ includePersonal: true }).then(
      (list) => setProjects(list.map((p) => ({ id: p.id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name))),
      () => setProjects([]),
    );
  }, [sdk]);
  if (projects === null) return <p className="text-sm text-muted-foreground">Loading projects…</p>;
  return (
    <div>
      {error === null ? null : <p className="pb-2 text-sm text-destructive-text">{error}</p>}
      {projects.map((project) => (
        <IconField
          key={project.id}
          project={project}
          icon={icons[project.id] ?? ""}
          onSave={(icon) => void save(project.id, icon)}
        />
      ))}
    </div>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "row-icons", component: ProjectIconsStyle });
  app.slots.settingsSection({
    id: "icons",
    title: "Project icons",
    description: "An emoji per project, shown on the right of its threads in the sidebar. Leave empty for none.",
    component: ProjectIconsSettings,
  });
});
