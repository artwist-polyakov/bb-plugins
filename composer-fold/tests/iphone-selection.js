// Run with playwright-cli run-code --filename in a fresh iPhone session.
async (page) => {
  const composer = page.locator('[data-app-composer-role="primary"]');
  const field = composer.locator("[data-follow-up-composer]");
  const editor = composer.getByRole("textbox");
  const receipt = composer.getByText("✓ Добавлено", { exact: true });
  const add = page.getByRole("button", { name: "Add to chat", exact: true });
  const menu = page.locator("[data-radix-popper-content-wrapper]").filter({ has: add });
  const paragraph = page.locator("[data-sidebar-swipe-selectable] p").last();

  if ((await editor.innerText()).trim()) throw new Error("Open a test thread with an empty draft.");
  await editor.blur();
  await composer.locator("[data-promptbox-compact]").waitFor({ state: "visible" });
  await paragraph.scrollIntoViewIfNeeded();
  try {
    for (let count = 1; count <= 2; count++) {
      const word = await paragraph.evaluate((p) => {
        for (const node of p.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE) continue;
          const match = node.textContent.match(/\p{L}{2,}/u);
          if (!match) continue;
          const range = document.createRange();
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          return selection.toString();
        }
        throw new Error("Use an assistant reply ending in a plain-text paragraph.");
      });

      await menu.waitFor({ state: "visible" });
      await menu.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
      const box = await field.boundingBox();
      const bar = await menu.boundingBox();
      const gap = box.y - (bar.y + bar.height);
      if (gap < -1 || gap > 16) throw new Error(`Selection actions are ${gap}px above the composer.`);
      if (await menu.getByRole("button", { name: "Cut thread here" }).count()) {
        throw new Error("Cut Thread appeared in the selection toolbar.");
      }

      await menu.getByRole("button", { name: "Add to chat", exact: true }).tap();
      await receipt.waitFor({ state: "visible", timeout: 2000 });
      await menu.waitFor({ state: "hidden" });
      await receipt.waitFor({ state: "detached" });
      const quotes = await editor.locator("blockquote").allInnerTexts();
      if (quotes.length !== count || quotes.at(-1).trim() !== word) {
        throw new Error("A tap must append exactly one copy of the selected text.");
      }
    }
  } finally {
    await editor.press("Meta+a");
    await editor.press("Backspace");
    await editor.blur();
    await composer.locator("[data-promptbox-compact]").waitFor({ state: "visible" });
    if ((await editor.innerText()).trim()) throw new Error("Could not clear the test draft.");
  }
  return { quotesAdded: 2, confirmations: 2 };
}
