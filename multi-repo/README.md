# Multi-repo providers

Each plugin adds one choice to the bb model picker. A stack on the provider icon identifies the Multi version. Existing providers, saved defaults and chats stay in place.

| Plugin | Connection | Tested CLI on macOS with bb 0.52.0 |
| --- | --- | --- |
| [Codex Multi](../codex-multi/PLUGIN_OVERVIEW.md) | Codex app-server | Codex 0.179.0 |
| [DSH ACP Multi](../dsh-multi/PLUGIN_OVERVIEW.md) | DSH ACP profile | DSH 0.3.0-rc.4 |
| [OMP Multi](../omp-multi/PLUGIN_OVERVIEW.md) | OMP ACP | OMP 19.4.11 |

## Install one provider

Install and sign in to the corresponding CLI on the project machine. After the release, install from bb Community or run the command below. Substitute the desired plugin ID in the first line.

```sh
id=dsh-multi
bb plugin install 'git:https://github.com/artwist-polyakov/bb-plugins.git@^0.2.1' --plugin "$id" --tag-prefix "$id/"
bb provider models "$id" --json
```

Add repositories under **Settings → Projects → Folders**. Pick the working copies in the new thread composer, then select a Multi provider and model. To continue an existing chat, use **Hand off to new thread**. The original history stays in the old thread.

![Project folder and worktree setup](../codex-multi/assets/marketplace/worktrees.png)

For automation, use `bb thread spawn --project <id> --provider dsh-multi --model <model> --prompt <text>` or pass the same provider ID as `providerId` to `threads.spawn` in the SDK.

## What enters the session

These plugins run on the server and host. Only attach folders you trust. The selected model receives their instructions. Folder labels explain their scope but cannot enforce it.

The bridge checks bb’s project and environment on the thread’s machine before starting the session. An active worktree replaces its original checkout. A missing folder, inconsistent attachment or unreadable instruction file stops startup. The plugins do not create worktrees.

- bb and the agent handle the main folder’s native instructions. Multi supplies its `DESIGN.md`.
- Each additional root contributes `AGENTS.md`, `.bb/AGENTS.md` and `DESIGN.md` when present.
- Additional `.bb/skills/*/SKILL.md` and `.agents/skills/*/SKILL.md` files use the agent’s own skill mechanism. The agent loads the full text on demand. Session skills may be absent from bb’s slash menu.
- Use unique skill directory names matching the names in front matter. The main root wins, then attached folders in bb order, then `.bb` before `.agents` within a folder. The scanner skips invalid or inaccessible entries.

Start a fresh thread after editing instructions or changing folders. Provider context limits apply. Check each CLI after upgrades, especially the DSH profile and OMP rule format.

## Rebuild and verify

bb installs only the selected subdirectory. Its `host.js` and `server.js` include the provider adapter and the required parts of bb’s provider sources. bb installs the pinned npm dependencies and builds the plugin locally. The three folders can be installed independently.

The TypeScript here targets the bb monorepo layout. Use Node 22, pnpm 12.26.0 and a **disposable** checkout of the [pinned bb workspace](https://github.com/artwist-polyakov/bb/tree/28452d5892c193192874c896990f766058edd9d4). The pin supplies the workspace package, lockfile, native provider sources and test harness. The installed bb app is untouched.

From the root of this repository, with the bb CLI on PATH, run:

```sh
bb_src="$(mktemp -d)/bb"
git clone https://github.com/artwist-polyakov/bb.git "$bb_src"
git -C "$bb_src" checkout --detach 28452d5892c193192874c896990f766058edd9d4
(cd "$bb_src" && pnpm install --frozen-lockfile)
node multi-repo/build.mjs "$bb_src"
for id in codex-multi dsh-multi omp-multi; do
  (cd "$id" && npm ci --ignore-scripts --omit=dev --omit=optional && bb plugin build . && bb plugin publish --check --source github .) || exit 1
done
cp multi-repo/*.ts multi-repo/tsconfig.json multi-repo/codex-build.mjs "$bb_src/examples/plugins/multi-repo/"
(cd "$bb_src" && pnpm exec turbo run typecheck test build --filter=bb-multi-repo-providers --force)
```

The marketplace previews use an illustrative project named Orbit. Serve [demo.html](demo.html) locally, then capture a 1600 × 900 viewport with `?provider=codex-multi`, `?provider=dsh-multi`, `?provider=omp-multi` and `?provider=worktrees`. The last image is shared by all three listings.
