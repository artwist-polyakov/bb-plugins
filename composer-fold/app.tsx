import { useEffect, useRef } from "react";
import { definePluginApp, useComposer, useSdk, type PluginBrowserBbSdk, type PluginComposerApi, type PluginContentScriptContext } from "@get-bb/plugin-sdk/app";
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
 * Standard project id → name. One request per app session; a failed one is retried by the next composer.
 * The personal workspace is left out: bb gives it no project chip on purpose and names it through the environment.
 */
let projectNames: Promise<ReadonlyMap<string, string>> | null = null;
function loadProjectNames(sdk: PluginBrowserBbSdk): Promise<ReadonlyMap<string, string>> {
  projectNames ??= sdk.projects.list().then(
    (projects) => new Map(projects.map((project) => [project.id, project.name] as const)),
    (cause: unknown) => {
      projectNames = null;
      throw cause;
    },
  );
  return projectNames;
}

/** BB can focus and expand the editor as it adds a quote. Check the fold before its handler runs. */
function watchAddToChat(shell: HTMLElement, composer: PluginComposerApi): () => void {
  const listeners = new AbortController();
  let frame: number | undefined;
  let hideTimer: number | undefined;
  let notice: HTMLSpanElement | undefined;

  const onAction = (event: Event): void => {
    if (frame !== undefined || !(event.target instanceof Element)) return;
    const action = event.target.closest("button, [role='menuitem']");
    if ((action?.getAttribute("aria-label") ?? action?.textContent?.trim()) !== "Add to chat") return;
    if (composer.layout !== "compact" && !shell.matches(`[${COLLAPSED}]:not(:has([data-promptbox-voice-active]))`)) return;

    const before = composer.draft;
    frame = window.requestAnimationFrame(() => {
      frame = undefined;
      const after = composer.draft;
      if (after.text === before.text && after.attachments.length === before.attachments.length) return;
      const box = shell.querySelector("[data-follow-up-composer]");
      if (!box) return;
      window.clearTimeout(hideTimer);
      notice?.remove();
      notice = document.createElement("span");
      notice.className = "composer-fold-receipt";
      notice.setAttribute("role", "status");
      notice.textContent = "✓ Добавлено";
      box.append(notice);
      hideTimer = window.setTimeout(() => notice?.remove(), 1400);
    });
  };

  const options = { capture: true, signal: listeners.signal };
  document.addEventListener("click", onAction, options);
  // The selection popover commits a touch on pointerup and can disappear before click.
  document.addEventListener("pointerup", (event) => {
    if (event.pointerType !== "mouse") onAction(event);
  }, options);
  return () => {
    listeners.abort();
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    window.clearTimeout(hideTimer);
    notice?.remove();
  };
}

function ThreadComposerBanner() {
  const composer = useComposer();
  const sdk = useSdk();
  const marker = useRef<HTMLSpanElement>(null);
  const threadId = composer.scope.kind === "thread" ? composer.scope.threadId : null;
  useEffect(() => {
    const shell = marker.current?.closest<HTMLElement>(COMPOSER);
    if (shell) return watchAddToChat(shell, composer);
  }, [composer]);

  useEffect(() => {
    const shell = marker.current?.closest<HTMLElement>(SHELL);
    if (threadId === null || !shell) return;
    let cancelled = false;
    void Promise.all([sdk.threads.get({ threadId }), loadProjectNames(sdk)]).then(([thread, names]) => {
      if (cancelled) return;
      const name = names.get(thread.projectId);
      if (name !== undefined) shell.style.setProperty("--composer-project", JSON.stringify(name));
    }, console.error);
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
    banners: [{ id: "project-label", chrome: "bare", component: ThreadComposerBanner }],
  });
});
