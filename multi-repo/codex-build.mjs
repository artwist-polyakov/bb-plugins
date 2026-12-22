import { readFile } from "node:fs/promises";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";

export const codexBridgePlugin = {
  name: "codex-multi",
  setup(build) {
    const helper = fileURLToPath(new URL("./codex.ts", import.meta.url));
    const sourceRoot = fileURLToPath(
      new URL("../../../plugins/provider-codex/src/", import.meta.url),
    );
    const initialize =
      "const supportsAgentsEnabled = await initializeChild(connection);";
    const edits = {
      "bridge/bridge.ts": [
        initialize,
        `attachWorkspaceSkills(connection, args.options);\n    ${initialize}`,
      ],
      "extension-kinds.ts": ['"provider-codex"', '"codex-multi"'],
      "delta-translation.ts": [
        'providerId: "codex"',
        'providerId: "codex-multi"',
      ],
    };
    const missing = new Set(Object.keys(edits));
    build.onLoad(
      { filter: /[/\\]provider-codex[/\\]src[/\\]/ },
      async ({ path }) => {
        const file = relative(sourceRoot, path).replaceAll("\\", "/");
        const edit = edits[file];
        if (!edit) return;
        const [before, after] = edit;
        const source = await readFile(path, "utf8");
        if (source.split(before).length !== 2) {
          throw new Error(
            `Unsupported Codex bridge version in ${file}: expected one ${before}`,
          );
        }
        missing.delete(file);
        const extraImport =
          file === "bridge/bridge.ts"
            ? `\nimport { attachWorkspaceSkills } from ${JSON.stringify(helper)};\n`
            : "";
        return {
          contents: source.replace(before, after) + extraImport,
          loader: "ts",
        };
      },
    );
    build.onEnd(({ errors }) => {
      if (errors.length === 0 && missing.size > 0) {
        throw new Error(
          `Missing Codex bridge sources: ${[...missing].join(", ")}`,
        );
      }
    });
  },
};
