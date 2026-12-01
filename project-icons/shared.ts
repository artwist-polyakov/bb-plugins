/** Realtime channel: icons changed, every open window refetches. */
export const ICONS_CHANGED = "icons-changed";

/** Project id → icon text, usually one emoji. */
export type ProjectIcons = Readonly<Record<string, string>>;
