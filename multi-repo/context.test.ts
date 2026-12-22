import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { it, expect, onTestFinished } from "vitest";
import { collectContext } from "./context.js";

async function workspace() {
  const temp = await mkdtemp(join(tmpdir(), "bb-multi-context-"));
  onTestFinished(() => rm(temp, { recursive: true, force: true }));
  const main = join(temp, "ui");
  const side = join(temp, "api worktree");
  await mkdir(main);
  await mkdir(side);
  return {
    temp,
    main,
    side,
    collect: () => collectContext([main, side], temp),
  };
}

async function put(root: string, name: string, text: string) {
  const file = join(root, name);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
}

it("loads scoped root instructions exactly once and leaves primary agent files to bb and the agent", async () => {
  const { main, side, collect } = await workspace();
  await put(main, "AGENTS.md", "native");
  await put(main, ".bb/AGENTS.md", "builtin");
  await put(main, "DESIGN.md", "main theme");
  await put(side, "AGENTS.md", "api rules");
  await put(side, ".bb/AGENTS.md", "more rules");
  await put(side, "DESIGN.md", "api theme");
  await put(side, "nested/AGENTS.md", "nested");
  const { instructions } = await collect();
  expect(instructions.split("\n\n")).toEqual([
    `The following instructions from DESIGN.md apply only within ${main}:\nmain theme`,
    `The following instructions from AGENTS.md apply only within ${side}:\napi rules`,
    `The following instructions from .bb/AGENTS.md apply only within ${side}:\nmore rules`,
    `The following instructions from DESIGN.md apply only within ${side}:\napi theme`,
  ]);
});

it("allows absent sources and deduplicates aliases inside a root", async () => {
  const { main, side, temp, collect } = await workspace();
  expect(await collectContext([main], temp)).toEqual({
    instructions: "",
    skillDirs: [],
  });
  await put(side, "AGENTS.md", "linked instructions");
  await symlink("AGENTS.md", join(side, "DESIGN.md"));
  expect(
    (await collect()).instructions.match(/linked instructions/g),
  ).toHaveLength(1);
});

it("isolates skill roots and prefers main, then .bb over .agents in project order", async () => {
  const { main, side, temp, collect } = await workspace();
  const docs = join(temp, "docs");
  await put(main, ".bb/skills/ui/SKILL.md", "main");
  await put(side, ".bb/skills/ui/SKILL.md", "duplicate");
  await put(side, ".bb/skills/api/SKILL.md", "api");
  await put(side, ".agents/skills/api/SKILL.md", "duplicate");
  await put(side, ".agents/skills/backend/SKILL.md", "backend");
  await put(docs, ".bb/skills/api/SKILL.md", "duplicate");
  await symlink(main, join(side, ".agents/skills/escape"), "junction");
  await put(main, "SKILL.md", "outside");
  const {
    skillDirs: [root],
  } = await collectContext([main, side, docs], temp);
  expect((await readdir(root)).sort()).toEqual(["api", "backend"]);
  expect(await readFile(join(root, "api/SKILL.md"), "utf8")).toBe("api");
  expect((await collect()).skillDirs[0]).not.toBe(root);
});

it("refuses to inject an instruction symlink outside its folder", async () => {
  const { main, side, collect } = await workspace();
  await put(main, "other", "private");
  await symlink(join(main, "other"), join(side, "AGENTS.md"));
  await expect(collect()).rejects.toThrow("outside the workspace");
});

it("fails on invalid instructions instead of starting with a damaged prompt", async () => {
  const { side, collect } = await workspace();
  await writeFile(join(side, "DESIGN.md"), Buffer.from([0xff]));
  await expect(collect()).rejects.toThrow();
});
