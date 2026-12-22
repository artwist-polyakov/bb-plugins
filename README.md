# bb plugins

Personal bb plugins, published to the bb Community marketplace. One repo,
independent per-plugin releases (`<plugin>/vX.Y.Z` tags).

| Plugin | What it does |
| --- | --- |
| [limits](limits/) | Floating usage-limit rings for coding plans (Claude, Codex, Cursor, GLM, Kimi) |
| [cut-thread](cut-thread/) | Cut a thread at any message: everything below goes away, the original stays in the archive |
| [composer-fold](composer-fold/) | Collapses the thread prompt box to one line when it loses focus; the thread's project stays named under the box, folded or not |
| [finder-first](finder-first/) | Puts Reveal in Finder at the top of the file and folder link menu |
| [project-icons](project-icons/) | Shows an emoji for each thread's project on the right of its sidebar row |
| [thread-highlights](thread-highlights/) | Subtle status highlights on the native thread list rows: waiting, working, result ready for review |
| [thread-info-filters](thread-info-filters/) | First and last messages, message counts, and a project and date filter across sidebar sections |
| [Codex Multi](codex-multi/PLUGIN_OVERVIEW.md) | Codex app-server with instructions and skills from each active worktree |
| [DSH ACP Multi](dsh-multi/PLUGIN_OVERVIEW.md) | DeepSeek DSH with multi-repo instructions, skills and scoped workspace writes |
| [OMP Multi](omp-multi/PLUGIN_OVERVIEW.md) | oh-my-pi with worktree rules and skills over ACP |

[Set up a multi-repo project and install one or more providers](multi-repo/).

## Development

```
cd limits
npm install
npx tsc --noEmit     # types
bb plugin build .    # build dist
```

Changes go through PRs: branch, commit, push, review, merge, tag.
