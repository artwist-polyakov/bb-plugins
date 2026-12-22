DSH ACP Multi starts DeepSeek’s DSH with the instructions and skills of each active working copy. DSH can write to the project folders that bb authorizes in workspace-write mode.

## Get started

1. Install and configure `dsh` on the project machine. Check that its stock ACP profile is available.
2. Add repositories under **Settings → Projects → Folders**. Select any folder worktrees in the new thread composer.
3. Choose **DSH ACP Multi** and a model. Use **Hand off to new thread** to continue an existing task.

Multi adds the primary folder’s `DESIGN.md` and reads `AGENTS.md`, `.bb/AGENTS.md` and `DESIGN.md` from the additional roots. A temporary DSH profile patch supplies this context and extra skills from `.agents/skills` and `.bb/skills` before the first turn.

## Sandbox and trust

DSH keeps its sandbox mode and approval settings. Session grants include authorized directories for linked worktrees. Shared Git files such as `packed-refs` may still need approval. On Windows, extra grants only affect DSH file tools. Read-only mode stays read-only.

Only attach trusted folders. Their instructions go to the model. A missing worktree or unreadable instruction file stops startup. Open a fresh thread after changes to folders or instructions. Tested with bb 0.52.0 and DSH 0.3.0-rc.4 on macOS.
