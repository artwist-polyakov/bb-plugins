import { toast } from "sonner";
import { definePluginApp } from "@get-bb/plugin-sdk/app";

const MENU = '[role="menu"][data-radix-menu-content]';
const MARK = "data-reveal-in-finder";
// bb's file and folder link menu: an "Open in" submenu plus copy actions.
const OPEN_IN = "Open in";
const COPY_PATH = "Copy file path";
// bb's Finder target runs `open -R` on the machine that holds the file.
const FINDER = "Open in Finder";
const SUBMENU_TIMEOUT_MS = 1_000;

function textOf(element: Element): string {
  return (element.textContent ?? "").trim();
}

function findItem(root: ParentNode, text: string, submenuTrigger = false): HTMLElement | null {
  const selector = submenuTrigger ? '[role="menuitem"][aria-haspopup="menu"]' : '[role="menuitem"]';
  for (const item of root.querySelectorAll<HTMLElement>(selector)) {
    if (textOf(item) === text) return item;
  }
  return null;
}

function waitForItem(text: string): Promise<HTMLElement | null> {
  const deadline = Date.now() + SUBMENU_TIMEOUT_MS;
  return new Promise((resolve) => {
    const poll = (): void => {
      const item = findItem(document, text);
      if (item !== null || Date.now() > deadline) resolve(item);
      else requestAnimationFrame(poll);
    };
    poll();
  });
}

/** Opens bb's own "Open in" submenu and picks Finder, so bb resolves the machine and path. */
async function revealInFinder(openIn: HTMLElement): Promise<void> {
  openIn.focus();
  openIn.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  const finder = await waitForItem(FINDER);
  if (finder === null) {
    toast.error("Finder is not available for this file.");
    return;
  }
  finder.click();
}

/** Puts "Reveal in Finder" and a separator on top of a file or folder link menu. */
function decorate(menu: HTMLElement): void {
  if (menu.querySelector(`[${MARK}]`) !== null) return;
  const openIn = findItem(menu, OPEN_IN, true);
  if (openIn === null || findItem(menu, COPY_PATH) === null) return;

  const item = document.createElement("div");
  item.setAttribute(MARK, "");
  item.setAttribute("role", "menuitem");
  item.tabIndex = -1;
  item.className = openIn.className;
  item.textContent = "Reveal in Finder";
  item.addEventListener("pointerenter", () => item.focus());
  item.addEventListener("click", (event) => {
    event.preventDefault();
    void revealInFinder(openIn);
  });

  const separator = document.createElement("div");
  separator.setAttribute(MARK, "");
  separator.setAttribute("role", "separator");
  separator.className = menu.querySelector('[role="separator"]')?.className ?? "";
  menu.prepend(item, separator);
}

function mount(): () => void {
  // Only freshly added nodes are checked: menus mount into a new portal on every open.
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.matches(MENU)) decorate(node);
        for (const menu of node.querySelectorAll<HTMLElement>(MENU)) decorate(menu);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
    for (const node of document.querySelectorAll(`[${MARK}]`)) node.remove();
  };
}

export default definePluginApp((app) => {
  app.contentScripts.register({ id: "reveal-in-finder", mount });
});
