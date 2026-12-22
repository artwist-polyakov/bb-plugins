Codex Multi opens a Codex app-server session with instructions and skills from the working copies attached to this thread. The built-in Codex provider stays available.

## Get started

1. Install the Codex CLI on the machine that runs the project and sign in with `codex login`.
2. Add the repositories under **Settings → Projects → Folders**. Select any folder worktrees in the new thread composer.
3. Pick **Codex Multi** and a model. To bring work over from an existing conversation, use **Hand off to new thread**.

bb and Codex handle the primary folder’s agent instructions. Multi adds its `DESIGN.md` and reads `AGENTS.md`, `.bb/AGENTS.md` and `DESIGN.md` from each additional root before the first turn. It passes extra skills from `.agents/skills` and `.bb/skills` to Codex. Their contents load on demand.

## Before you use it

Only attach trusted folders. The model receives their instructions. Folder labels guide the model but do not restrict file access. A missing worktree or unreadable instruction file stops startup.

Start a new thread after editing instructions. Codex may retain earlier context on resume or fork. Account Pooler and other settings tied to the built-in Codex provider ID do not automatically carry over. Tested with bb 0.52.0 and Codex CLI 0.179.0 on macOS.

For Goals, use `/goal` and `/goal clear` in the chat. In bb 0.52.0 the built-in Goal card and the CLI and SDK actions for clearing it look for the stock provider’s state.
