import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const revision = "28452d5892c193192874c896990f766058edd9d4";
if (!process.argv[2]) throw new Error("Usage: node multi-repo/build.mjs <bb checkout>");
const bb = resolve(process.argv[2]);
const git = (...args) => execFileSync("git", args, { cwd: bb, encoding: "utf8" }).trim();
if (git("rev-parse", "HEAD") !== revision || git("status", "--porcelain", "--untracked-files=no"))
  throw new Error(`Build against a clean bb checkout at ${revision}`);

const examples = join(bb, "examples/plugins");
const require = createRequire(join(examples, "multi-repo/package.json"));
const { build } = require("esbuild");

// bb's providers are workspace sources, not published packages. Stage our
// adapters next to them without editing the checkout's own provider examples.
const stage = await mkdtemp(join(examples, ".multi-repo-"));
try {
  for (const file of await readdir(import.meta.dirname)) {
    if (file.endsWith(".ts") || file === "codex-build.mjs")
      await copyFile(join(import.meta.dirname, file), join(stage, file));
  }
  const { codexBridgePlugin } = await import(pathToFileURL(join(stage, "codex-build.mjs")));
  for (const agent of ["codex", "dsh", "omp"]) {
    const outdir = resolve(import.meta.dirname, "..", agent + "-multi");
    const { dependencies } = createRequire(import.meta.url)(join(outdir, "package.json"));
    await build({
      absWorkingDir: stage,
      entryPoints: { host: agent + "-host.ts", server: agent + "-server.ts" },
      outdir,
      external: Object.keys(dependencies),
      bundle: true,
      minify: true,
      platform: "node",
      target: "node22",
      format: "esm",
      plugins: agent === "codex" ? [codexBridgePlugin] : [],
    });
  }
} finally {
  await rm(stage, { recursive: true, force: true });
}
