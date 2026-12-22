import { homedir } from "node:os";
import {
  experimental_defineHostEntry,
  experimental_nativeRootsHostContract,
} from "@get-bb/plugin-sdk/host";
import { experimental_providerBridge as codex } from "../../../plugins/provider-codex/src/bridge/bridge.js";
import { resolveCodexNativeRoots } from "../../../plugins/provider-codex/src/native-roots.js";
import { withFolderContext } from "./bridge.js";
import { prepareCodex } from "./codex.js";

export const experimental_providerBridge = withFolderContext(
  codex,
  prepareCodex,
  "prepare",
);

export default experimental_defineHostEntry({
  contract: experimental_nativeRootsHostContract,
  handlers: {
    resolveNativeRoots: () =>
      resolveCodexNativeRoots({ homeDir: homedir(), env: process.env }),
  },
});
