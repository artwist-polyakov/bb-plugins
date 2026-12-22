OMP Multi starts oh-my-pi over ACP with rules and skills from the working copies in your bb thread. You can still select the regular OMP provider for other threads.

## Get started

1. Install and configure `omp` on the machine that runs the project. Like built-in OMP, this entry appears when the connected host detects `omp` on its PATH.
2. Add repositories under **Settings → Projects → Folders** and select any folder worktrees in the new thread composer.
3. Pick **OMP Multi** and a model. Use **Hand off to new thread** to continue an existing task.

Multi adds the primary folder’s `DESIGN.md` and reads `AGENTS.md`, `.bb/AGENTS.md` and `DESIGN.md` from additional roots. It creates a temporary OMP rule with `alwaysApply: true`. Custom prompt templates must include `alwaysApplyRules`.

Skills from `.agents/skills` and `.bb/skills` need a description in their front matter. Use unique names. Explicit skills take precedence over skills discovered by OMP.

## Before you use it

Only attach trusted folders. Their instructions go to the model. Folder labels do not enforce access control. A missing worktree or unreadable instruction file stops startup. Open a fresh thread after edits. Tested with bb 0.52.0 and OMP 19.4.11 on macOS.
