bb's prompt box takes four lines of every thread, whether or not you are typing. Composer Fold keeps that space for the conversation: the box folds to one line as soon as you click away and opens again when you click into it.

## What you get

- **One line when idle.** The first line of your draft, the microphone and the send button stay reachable, and the row below keeps the project, environment, access mode and context circle. The box is 78 px tall instead of 187.
- **Two lines while you type.** The editor grows to two lines; the box is 148 px tall instead of bb's 187.
- **The project stays named.** In a narrow or short thread pane the footer row stays in place where bb would hide it. When the box is folded with bb's own chevron, or on a phone, the project's name is drawn under the box. The personal workspace is not labeled: bb already names it as the environment.
- **Add to chat, confirmed.** When a quote lands in a folded box, a brief check mark appears above it and the box flashes once. With reduced motion on, the mark appears without animation.

## How it works

The plugin folds the box with its own attribute and styles, so bb's own "Collapse prompt box" button stays next to it. Nothing folds while a model picker or another box menu is open, while you record voice, or when bb merely moves to the background. The microphone, the send button and the footer's dropdowns work without unfolding.

On a phone the box is folded by bb itself. On an iPhone the Add to chat panel docks above the prompt box, and the touch targets of Add to chat and of the message menu are at least 48 px tall.

## Requirements

bb 0.50 or newer on desktop, and a mouse or a trackpad for the folding.
