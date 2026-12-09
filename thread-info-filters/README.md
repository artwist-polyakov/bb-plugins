# Thread Info & Filters

See when each sidebar thread last received a message. Hover over a thread to read its first and last messages and see how many came from you and the agent. Select a message heading to read the full text. On a touch screen, open **⋯ → Info**.

![The last message time and hover card in a sample Field Atlas thread](assets/marketplace/thread-info.png)

**Global filter** sits beside **New thread**. Select one or more projects and a period of 10, 30, or 90 days. The filter uses the last message time across pinned threads, custom sections, and the archive when it is shown. The active selection stays above the scrolling list. Clear it with **×** or reuse one of the five combinations in **Recents**.

[Project and date filters](assets/marketplace/global-filter.png) · [Touch screen](assets/marketplace/touch-info.png)

Under **Settings → Plugins → Thread Info & Filters → Hidden projects**, type part of a project name to find it, then check it to hide it. Its threads disappear from every sidebar section, and its name disappears from **Global filter**. **All except hidden projects** includes new projects automatically. Clearing the filter keeps these exclusions. Uncheck a project in settings to show it again.

## Local installation

From the collection root, run

```sh
bb plugin install path:. --plugin thread-info-filters
bb settings ui set sidebar.threadListProvider thread-info-filters/thread-list
```

Keep the installation directory in place. bb stores the plugin registration and sidebar selection in its user data. The plugin reads grouping, sorting and row preferences from the bundled **Thread list**, which must be enabled. It uses the experimental sidebar API introduced here with bb 0.51. A future incompatible API change can require a plugin update.

To disable it, run `bb plugin disable thread-info-filters`.

## Development

From this plugin directory, run

```sh
npm ci --include=dev
npm run typecheck
npm test
bb plugin build .
```

The list is based on bb 0.51.0, commit `2f766f523f`, under the MIT license. The gallery uses sample projects and conversations.
