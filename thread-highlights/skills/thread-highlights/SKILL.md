---
name: thread-highlights
description: Inspect or change Thread Highlights recency settings, or disable its native-sidebar status paint without changing BB thread sections.
---

# Thread Highlights

This plugin paints BB's existing sidebar rows. It does not provide a thread-list replacement and must not change `thread-list` preferences, sections, grouping, or sorting.

Tones are `waiting` (red), `working` (white shimmer), and `review` (green unread result). Threads outside the recency window receive no paint. Opening a result lets BB clear its unread state and removes review paint. An error is red only while BB reports it as unread: opening the thread clears that mark until the thread fails again, while a pending question or permission request stays red until answered. If a result arrives in the selected thread while BB is unfocused, review paint combines with the native selected gray and clears when BB regains focus; merely leaving a row does not mark a result as viewed.

The `recentDays` setting accepts an integer from 1 to 365 and defaults to 7:

```sh
bb plugin config thread-highlights
bb plugin config thread-highlights set recentDays 14
```

To remove all paint while preserving the setting, disable the plugin:

```sh
bb plugin disable thread-highlights
```

Use `bb plugin enable thread-highlights` to resume. Do not modify the separate `tinted-threads` plugin when managing these highlights.
