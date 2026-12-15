bb's thread list already shows a thread's state with small icons. Thread Highlights turns that state into a tint on the whole row, so one glance at the sidebar tells you where you are needed.

## What you get

- **Red tint: the thread waits for you.** The agent is waiting for input, a permission request or an answer is pending, or the thread has stopped with an error you have not seen yet. An error mark clears once you open the thread and returns only if the thread fails again; a pending question or permission request stays red until you answer it.
- **White shimmer: the thread is working.** An agent, command, process or background task is running; the row keeps a quiet moving highlight until it ends.
- **Green tint: the result is ready and unreviewed.** The work finished while you were not looking at the thread.

## How it works

The plugin paints bb's existing sidebar rows. It does not replace the thread list and does not change sections, grouping, sorting, pinning or row actions. bb's own icons, the selected-row color and hover states stay as they are.

A green mark clears when you open the thread in a focused bb window and bb marks the result as read. Merely moving the selection to another row does not count as reviewing, so an unreviewed result is not lost by accident. If a result arrives in the selected thread while bb is unfocused, the green tint sits over the native gray selection and clears as soon as bb regains focus.

## Recency window

Only threads with activity within a configurable window are marked; older threads keep their plain look. The window is 7 days by default and takes whole days from 1 to 365:

```sh
bb plugin config thread-highlights set recentDays 14
```

The same setting is on the plugin's card, and a change applies without restarting bb.

## Good to know

- The shimmer turns off when the system option to reduce motion is on.
- Disabling the plugin removes every mark and leaves your thread-list preferences untouched.
- No accounts, no network requests, no external services: the plugin only reads thread state that bb already has.
