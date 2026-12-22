import { constants } from "node:fs";
import { lstat, mkdtemp, open, realpath, symlink } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { experimental_scanSkillFiles } from "@get-bb/plugin-sdk/provider-bridge";

export interface FolderContext {
  instructions: string;
  skillDirs: string[];
}

async function source(root: string, name: string) {
  const file = join(root, name);
  try {
    await lstat(file);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return null;
    throw error;
  }
  const resolved = await realpath(file);
  const suffix = relative(root, resolved);
  if (isAbsolute(suffix) || suffix === ".." || suffix.startsWith(`..${sep}`))
    throw new Error(`Source outside the workspace folder: ${file}`);
  return resolved;
}

async function readInstruction(path: string) {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    if (!(await file.stat()).isFile())
      throw new Error(`Expected an instruction file at ${path}`);
    return new TextDecoder("utf-8", { fatal: true })
      .decode(await file.readFile())
      .trim();
  } finally {
    await file.close();
  }
}

export async function collectContext(
  folders: string[],
  tempDir: string,
): Promise<FolderContext> {
  const sections: string[] = [];
  const seenFiles = new Set<string>();
  const seenSkills = new Set<string>();
  let skillDir: string | undefined;
  for (const [index, folder] of folders.entries()) {
    const root = await realpath(folder);
    for (const name of ["AGENTS.md", ".bb/AGENTS.md", "DESIGN.md"]) {
      const path = await source(root, name);
      if (!path || seenFiles.has(path)) continue;
      seenFiles.add(path);
      const content = await readInstruction(path);
      const suppliedByHostOrAgent = index === 0 && name !== "DESIGN.md";
      if (content && !suppliedByHostOrAgent)
        sections.push(
          `The following instructions from ${name} apply only within ${folder}:\n${content}`,
        );
    }

    for (const name of [".bb/skills", ".agents/skills"]) {
      const path = await source(root, name);
      if (!path) continue;
      const skills = await experimental_scanSkillFiles({
        path,
        boundaryPath: root,
        shape: "skill",
      });
      for (const skill of skills) {
        if (seenSkills.has(skill.name)) continue;
        seenSkills.add(skill.name);
        if (index === 0) continue;
        skillDir ??= await mkdtemp(join(tempDir, "skills-"));
        await symlink(
          dirname(skill.filePath),
          join(skillDir, skill.name),
          "junction",
        );
      }
    }
  }
  return {
    instructions: sections.join("\n\n"),
    skillDirs: skillDir ? [skillDir] : [],
  };
}
