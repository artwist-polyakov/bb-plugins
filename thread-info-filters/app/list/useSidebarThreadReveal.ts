import { useEffect, useMemo, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { listParent, listSection, type SidebarThread } from "../model/sidebar-thread.js";
import { NO_MACHINE_GROUP_KEY } from "../model/machine-thread-groups.js";
import { buildPinnedSidebarState } from "../model/pinned-sidebar-threads.js";
import { CHRONOLOGICAL_CONTAINER_ID } from "../model/project-thread-groups.js";
import { sectionKeyForThreadSection } from "../model/section-keys.js";
import type { CollapsibleSidebarSectionId } from "../model/sidebar-section-id.js";
import { useBbContext } from "@get-bb/plugin-sdk/app";
import type { OrganizationMode as SidebarOrganizationMode } from "../../shared/preferences.js";
import { useSidebarData } from "../model/use-sidebar-data.js";
import {
  revealEnvironmentIdsAtom,
  revealMachineKeysAtom,
  revealProjectIdsAtom,
  revealSidebarSectionIdsAtom,
  revealThreadSectionKeysAtom,
  sidebarOrganizationModeAtom,
} from "../preferences/atoms.js";
import { usePreferencesReady } from "../preferences/PreferencesSync.js";
import { useExpandThreadAncestors } from "./useReadStatusGrouping.js";

interface ThreadSidebarExpansionArgs {
  organizationMode: SidebarOrganizationMode;
  isPinned: boolean;
  thread: SidebarThread;
  sectionId?: string | null;
  sidebarProjectId: string;
  personalProjectId: string | null;
}

interface ThreadSidebarExpansion {
  sectionKey?: string;
  machineKey?: string;
  projectId?: string;
  sidebarSectionId?: CollapsibleSidebarSectionId;
}

export function getThreadSidebarExpansion({
  organizationMode,
  isPinned,
  thread,
  sectionId = listSection(thread),
  sidebarProjectId,
  personalProjectId,
}: ThreadSidebarExpansionArgs): ThreadSidebarExpansion {
  if (isPinned) {
    return { sidebarSectionId: "pinned" };
  }

  if (organizationMode === "machine") {
    return {
      machineKey: thread.host?.id ?? NO_MACHINE_GROUP_KEY,
    };
  }

  if (organizationMode === "chronological") {
    const sectionKey = sectionKeyForThreadSection(
      CHRONOLOGICAL_CONTAINER_ID,
      sectionId,
    );
    return sectionKey ? { sectionKey } : { sidebarSectionId: "threads" };
  }

  if (sidebarProjectId === personalProjectId) {
    return { sidebarSectionId: "threads" };
  }

  return { projectId: sidebarProjectId };
}

export function useSidebarThreadReveal(): void {
  const { threadId: routedThreadId } = useBbContext();
  const { projects, personalProject, sourceThreads, revealReady } = useSidebarData();
  const preferencesReady = usePreferencesReady();
  const threads = useMemo<SidebarThread[]>(
    () => projects.flatMap((project) => project.threads),
    [projects],
  );
  useSidebarThreadRevealCore({
    selectedThreadId: routedThreadId ?? undefined,
    threads,
    sourceThreads,
    threadsReady: revealReady,
    preferencesReady,
    personalProjectId: personalProject?.id ?? null,
  });
}

export interface SidebarThreadRevealState {
  previousThreadId: string | undefined;
  pendingNavigation: string | undefined;
}

export const INITIAL_SIDEBAR_THREAD_REVEAL_STATE: SidebarThreadRevealState = {
  previousThreadId: undefined,
  pendingNavigation: undefined,
};

interface SidebarThreadRevealStepInputs {
  selectedThreadId: string | undefined;
  threadById: ReadonlyMap<string, SidebarThread>;
  threadsReady: boolean;
  preferencesReady: boolean;
}

interface SidebarThreadRevealStep {
  state: SidebarThreadRevealState;
  revealIds: ReadonlySet<string>;
  navigationRevealId: string | undefined;
}

export function stepSidebarThreadReveal(
  state: SidebarThreadRevealState,
  {
    selectedThreadId,
    threadById,
    threadsReady,
    preferencesReady,
  }: SidebarThreadRevealStepInputs,
): SidebarThreadRevealStep {
  let { previousThreadId, pendingNavigation } = state;
  if (previousThreadId !== selectedThreadId) {
    previousThreadId = selectedThreadId;
    pendingNavigation = selectedThreadId;
  }
  if (!preferencesReady || !threadsReady) {
    return {
      state: {
        previousThreadId,
        pendingNavigation,
      },
      revealIds: new Set(),
      navigationRevealId: undefined,
    };
  }
  const revealIds = new Set<string>();
  const navigationRevealId = pendingNavigation;
  if (navigationRevealId && threadById.has(navigationRevealId)) {
    revealIds.add(navigationRevealId);
    pendingNavigation = undefined;
  }
  return {
    state: {
      previousThreadId,
      pendingNavigation,
    },
    revealIds,
    navigationRevealId,
  };
}

interface ThreadRevealExpansionArgs {
  thread: SidebarThread;
  threadById: ReadonlyMap<string, SidebarThread>;
  effectivePinnedThreadIds: ReadonlySet<string>;
  organizationMode: SidebarOrganizationMode;
  personalProjectId: string | null;
}

export function resolveThreadRevealExpansion({
  thread,
  threadById,
  effectivePinnedThreadIds,
  organizationMode,
  personalProjectId,
}: ThreadRevealExpansionArgs) {
  const threadIdsToExpand = new Set<string>();
  const environmentIdsToExpand = new Set<string>();
  let currentThread = thread;
  let remainingHops = threadById.size;
  while (remainingHops > 0) {
    const environmentId = currentThread.environment?.id ?? null;
    if (environmentId !== null) {
      environmentIdsToExpand.add(environmentId);
    }
    const parentThreadId = listParent(currentThread);
    if (parentThreadId === null) {
      break;
    }
    const parentThread = threadById.get(parentThreadId);
    if (!parentThread) {
      break;
    }
    threadIdsToExpand.add(parentThread.id);
    currentThread = parentThread;
    remainingHops -= 1;
  }
  const expansion = getThreadSidebarExpansion({
    organizationMode,
    isPinned: effectivePinnedThreadIds.has(thread.id),
    thread,
    sectionId: listSection(currentThread),
    sidebarProjectId: currentThread.projectId,
    personalProjectId,
  });
  return { threadIdsToExpand, environmentIdsToExpand, expansion };
}

interface SidebarThreadRevealInputs {
  selectedThreadId: string | undefined;
  threads: readonly SidebarThread[];
  sourceThreads: readonly SidebarThread[];
  threadsReady: boolean;
  preferencesReady: boolean;
  personalProjectId: string | null;
}

function useSidebarThreadRevealCore({
  selectedThreadId,
  threads,
  sourceThreads,
  threadsReady,
  preferencesReady,
  personalProjectId,
}: SidebarThreadRevealInputs): void {
  const organizationMode = useAtomValue(sidebarOrganizationModeAtom);
  const expandThreadAncestors = useExpandThreadAncestors();
  const revealEnvironmentIds = useSetAtom(revealEnvironmentIdsAtom);
  const revealProjectIds = useSetAtom(revealProjectIdsAtom);
  const revealMachineKeys = useSetAtom(revealMachineKeysAtom);
  const revealThreadSectionKeys = useSetAtom(revealThreadSectionKeysAtom);
  const revealSidebarSectionIds = useSetAtom(revealSidebarSectionIdsAtom);
  const threadById = useMemo(
    () => new Map(threads.map((thread) => [thread.id, thread])),
    [threads],
  );
  const effectivePinnedThreadIds = useMemo(
    () => buildPinnedSidebarState({ threads, sourceThreads }).effectivePinnedThreadIds,
    [threads, sourceThreads],
  );
  const revealState = useRef(INITIAL_SIDEBAR_THREAD_REVEAL_STATE);

  useEffect(() => {
    const step = stepSidebarThreadReveal(revealState.current, {
      selectedThreadId,
      threadById,
      threadsReady,
      preferencesReady,
    });
    revealState.current = step.state;
    for (const threadId of step.revealIds) {
      const thread = threadById.get(threadId);
      if (!thread || thread.isHidden) {
        continue;
      }
      const { threadIdsToExpand, environmentIdsToExpand, expansion } =
        resolveThreadRevealExpansion({
          thread,
          threadById,
          effectivePinnedThreadIds,
          organizationMode,
          personalProjectId,
        });

      expandThreadAncestors(
        threadIdsToExpand,
        threadId === step.navigationRevealId,
      );
      revealEnvironmentIds(environmentIdsToExpand);
      if (expansion.machineKey) {
        revealMachineKeys(new Set([expansion.machineKey]));
      }
      if (expansion.sectionKey) {
        revealThreadSectionKeys(new Set([expansion.sectionKey]));
      }
      if (expansion.projectId) {
        revealProjectIds(new Set([expansion.projectId]));
      }
      if (expansion.sidebarSectionId) {
        revealSidebarSectionIds(new Set([expansion.sidebarSectionId]));
      }
    }
  }, [
    selectedThreadId,
    threadsReady,
    preferencesReady,
    personalProjectId,
    organizationMode,
    threads,
    threadById,
    effectivePinnedThreadIds,
    expandThreadAncestors,
    revealEnvironmentIds,
    revealProjectIds,
    revealMachineKeys,
    revealThreadSectionKeys,
    revealSidebarSectionIds,
  ]);
}
