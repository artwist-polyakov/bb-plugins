import { useEffect, useRef } from "react";
import { definePluginApp, useComposer, useSdk, type PluginContentScriptContext } from "@get-bb/plugin-sdk/app";
import "./styles.css";

const COMPOSER = '[data-app-composer-role="primary"]';
// Only the text area expands the composer: mic, send and footer pickers work while collapsed.
const INPUT_REGION = "[data-promptbox-input-region]";
const COLLAPSED = "data-composer-autocollapsed";
// Pickers and menus opened from the composer live outside it; collapsing would close them.
const POPUP = '[role="menu"], [role="listbox"], [role="dialog"], [data-radix-popper-content-wrapper]';
const SETTLE_MS = 120;

// bb renders composer banners beside the box, inside its [data-app-composer] shell.
const SHELL = "[data-app-composer]";

/**
 * Names the thread's project on its composer shell as a CSS variable, which
 * the box inherits; styles.css draws it wherever bb's own footer does not
 * show the project.
 */
function ProjectLabel() {
  const composer = useComposer();
  const sdk = useSdk();
  const marker = useRef<HTMLSpanElement>(null);
  const threadId = composer.scope.kind === "thread" ? composer.scope.threadId : null;
  // Both lookups run per composer on purpose: a project created or renamed later
  // in the session is then named correctly without reloading the app. The personal
  // workspace gets no label: bb gives it no project chip and names it through the environment.
  useEffect(() => {
    const shell = marker.current?.closest<HTMLElement>(SHELL);
    if (threadId === null || !shell) return;
    let cancelled = false;
    void (async () => {
      const { projectId } = await sdk.threads.get({ threadId });
      const project = await sdk.projects.get({ projectId });
      if (!cancelled && project.kind === "standard") shell.style.setProperty("--composer-project", JSON.stringify(project.name));
    })().catch(console.error);
    return () => {
      cancelled = true;
    };
  }, [sdk, threadId]);
  return <span hidden ref={marker} />;
}

/** Collapses every thread composer that does not hold focus. */
function collapseIdleComposers(): void {
  // Switching to another app leaves focus in the composer: keep it as it was.
  if (!document.hasFocus()) return;
  const active = document.activeElement;
  if (active?.closest(POPUP)) return;
  for (const composer of document.querySelectorAll<HTMLElement>(COMPOSER)) {
    if (active === null || !composer.contains(active)) composer.setAttribute(COLLAPSED, "");
  }
}

function expandOnEntry(event: Event): void {
  if (!(event.target instanceof Element)) return;
  event.target.closest(INPUT_REGION)?.closest(COMPOSER)?.removeAttribute(COLLAPSED);
}

function mount({ signal }: PluginContentScriptContext): () => void {
  let timer: number | undefined;
  const schedule = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(collapseIdleComposers, SETTLE_MS);
  };
  // Touch layouts have their own composer behavior; leave them alone.
  if (window.matchMedia("(pointer: fine)").matches) {
    document.addEventListener("focusout", schedule, { capture: true, signal });
    document.addEventListener("focusin", expandOnEntry, { capture: true, signal });
    document.addEventListener("pointerdown", expandOnEntry, { capture: true, signal });
  }
  return () => {
    window.clearTimeout(timer);
    for (const composer of document.querySelectorAll(`[${COLLAPSED}]`)) composer.removeAttribute(COLLAPSED);
  };
}

export default definePluginApp((app) => {
  app.contentScripts.register({ id: "composer-fold", mount });
  app.composer.customize({
    id: "project-label",
    scopes: ["thread"],
    banners: [{ id: "project-label", chrome: "bare", component: ProjectLabel }],
  });
});
