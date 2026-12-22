import { experimental_acpProviderBridge as acp } from "@get-bb/plugin-sdk/provider-bridge/acp";
import { withFolderContext } from "./bridge.js";
import { prepareDsh } from "./dsh.js";

export const experimental_providerBridge = withFolderContext(
  acp,
  prepareDsh,
  "check-roots",
);
