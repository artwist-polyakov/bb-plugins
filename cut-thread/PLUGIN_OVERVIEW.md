A long thread often drifts: the first half is the task, the second half is a detour. Cut Thread lets you cut at any message and keep only the part you still want.

## What you get

- **A scissors button under every message.** Press it to offer cutting the thread at that message.
- **A guarded cut.** A confirmation with a Cut button stays for 8 seconds, so a stray click does nothing.
- **Predictable results.** On an agent reply the reply stays and everything below goes away. On your own message that message and everything below go away, as with an edit.
- **The same thread, only shorter.** The plugin forks the thread up to the chosen message with the same title, section, parent and pin, opens the fork and sends the old thread to the archive, where you can restore it.

The agent in the cut thread remembers only what remains: the fork copies the provider session up to the chosen turn.

## Where the scissors appear

Only in threads of agents that can rewind a session: Claude Code, Codex and Pi. Agents that copy a session only whole, such as omp, get no scissors. The text selection menu has none either.

## Limits

- bb cannot cut a thread in place, so the cut thread has a new id. The original stays in the archive.
- An already cut thread can be cut only below the previous cut. For anything above it, restore the archived original and cut there.
- Stop the agent before cutting; a running agent cannot be cut.
- The old thread's child threads and side chats are archived together with it.

bb 0.51 or newer.
