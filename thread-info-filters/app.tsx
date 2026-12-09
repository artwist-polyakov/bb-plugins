import { definePluginApp, type PluginThreadListProps } from "@get-bb/plugin-sdk/app";
import { CompactViewportOverrideProvider } from "@/components/ui/hooks/use-compact-viewport";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PreferencesSync } from "./app/preferences/PreferencesSync.js";
import { ProjectList } from "./app/list/ProjectList.js";
import { useSidebarThreadReveal } from "./app/list/useSidebarThreadReveal.js";
import { SidebarInsights } from "./app/insights/SidebarInsights.js";
import {
  HiddenProjectsSettings,
  HiddenProjectsStatus,
  useHiddenProjects,
} from "./app/insights/HiddenProjects.js";
import "./styles.css";
import { ThreadSelectionProvider } from "./app/selection/threadSelection.js";
import { SidebarScrollAreaProvider } from "./app/ui/sidebar.js";

function RevealThread() {
  useSidebarThreadReveal();
  return null;
}

function ThreadList({
  activeThreadId,
  isCompactViewport,
  onNavigate,
  experimental_scrollElement,
}: PluginThreadListProps) {
  const hidden = useHiddenProjects();
  if (!hidden.data) return <HiddenProjectsStatus query={hidden} />;
  return (
    <CompactViewportOverrideProvider isCompactViewport={isCompactViewport}>
      <SidebarScrollAreaProvider scrollElement={experimental_scrollElement}>
        <TooltipProvider>
          <PreferencesSync />
          <SidebarInsights scrollElement={experimental_scrollElement} hiddenProjectIds={hidden.data}>
            <RevealThread />
            <ThreadSelectionProvider activeThreadId={activeThreadId}>
              <ProjectList activeThreadId={activeThreadId} onProjectSelect={onNavigate} />
            </ThreadSelectionProvider>
          </SidebarInsights>
        </TooltipProvider>
      </SidebarScrollAreaProvider>
    </CompactViewportOverrideProvider>
  );
}

export default definePluginApp((app) => {
  app.slots.settingsSection({
    id: "hidden-projects",
    title: "Hidden projects",
    description: "Select the projects to hide from the sidebar and the Global filter menu.",
    component: HiddenProjectsSettings,
  });
  app.slots.experimental_threadList({
    id: "thread-list",
    title: "Thread Info & Filters",
    description: "Thread statistics and a global project and date filter for the bb sidebar.",
    component: ThreadList,
  });
});
