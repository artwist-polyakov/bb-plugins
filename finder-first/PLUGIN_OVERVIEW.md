An agent hands you a path, and the way to it is buried: right-click the link, open the Open in submenu, then pick Open in Finder. Finder First puts that action on the first line of the menu.

## What you get

- **Reveal in Finder on top.** The menu of a file or folder link in a thread starts with Reveal in Finder, set apart from the items below it.
- **bb's own action, unchanged.** The item presses bb's built-in Open in Finder, so bb resolves the path and the machine, as if you had gone through the submenu yourself.
- **Files and folders.** Both kinds of links get the item.

## Requirements

- macOS: Finder opens on the Mac that runs the bb server and holds the file.
- A mouse or a trackpad. Keyboard navigation with the arrow keys skips the new item.
- An English bb interface. The plugin finds the menu by its item labels (Open in, Copy file path, Open in Finder); if bb renames them, the item stops appearing until the plugin is updated.

No accounts and no network requests: the plugin adds one menu item and presses a bb menu for you.
