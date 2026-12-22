import { homedir } from "node:os";
import {
  experimental_defineHostEntry,
  experimental_nativeRootsHostContract,
} from "@get-bb/plugin-sdk/host";
import { experimental_acpProviderBridge as acp } from "@get-bb/plugin-sdk/provider-bridge/acp";
import { resolveAcpNativeRoots } from "../../../plugins/provider-acp/src/native-roots/index.js";
import { withFolderContext } from "./bridge.js";
import { prepareOmp } from "./omp.js";

export const experimental_providerBridge = withFolderContext(
  acp,
  prepareOmp,
  "pass",
);

export default experimental_defineHostEntry({
  contract: experimental_nativeRootsHostContract,
  handlers: {
    resolveNativeRoots: ({ cwd }) =>
      resolveAcpNativeRoots({
        agentId: "acp-omp",
        cwd,
        homeDir: homedir(),
        env: process.env,
      }),
  },
});
