import type { BbPluginApi } from "@get-bb/plugin-sdk";

// The whole feature lives in app.tsx; bb still requires a server entry.
export default function plugin(_bb: BbPluginApi): void {}
