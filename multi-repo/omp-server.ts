import type { BbPluginApi } from "@get-bb/plugin-sdk";
import {
  acpProviderDeclaration,
  KNOWN_ACP_AGENTS,
} from "../../../plugins/provider-acp/src/native-roots/index.js";

export default function plugin(bb: BbPluginApi) {
  const omp = KNOWN_ACP_AGENTS.find((agent) => agent.id === "acp-omp");
  if (!omp) throw new Error("The bb checkout has no built-in OMP provider.");
  const displayName = "OMP Multi";
  bb.providers.register(
    acpProviderDeclaration({
      ...omp,
      id: "omp-multi",
      displayName,
      icon: "./icon.svg",
      launch: { ...omp.launch, displayName },
    }),
  );
}
