import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const original = join(root, '.claude/skills');
const copy = join(root, '.agents/skills');

const read = (path: string) =>
  readFileSync(path, 'utf8').replaceAll('\r\n', '\n');

const readTree = (folder: string) =>
  Object.fromEntries(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((path) => [path.slice(folder.length), read(path)]),
  );

const skills = readdirSync(original);
const { scripts } = JSON.parse(read(join(root, 'package.json'))) as {
  scripts: Record<string, string>;
};

describe('Skills', () => {
  it('.agents/skills es igual a .claude/skills (npm run skills:sync)', () => {
    expect(skills).not.toHaveLength(0);
    expect(readTree(copy)).toEqual(readTree(original));
  });

  it.each(skills)('%s es válido y no apunta a nada inexistente', (skill) => {
    const text = read(join(original, skill, 'SKILL.md'));
    const [, name, description = ''] =
      /^---\nname: (.+)\ndescription: (.+)\n---\n/.exec(text) ?? [];

    expect(name).toBe(skill);
    expect(description.length).toBeGreaterThan(0);
    expect(description.length).toBeLessThanOrEqual(1024);
    // Un ": " sin comillas rompería el YAML.
    expect(description).not.toContain(': ');

    const commands = [...text.matchAll(/npm run ([\w:-]+)/g)].map(
      ([, command = '']) => command,
    );
    expect(commands.filter((command) => !scripts[command])).toEqual([]);

    const paths = [...text.matchAll(/`((?:src|test)\/[^`<>]+)`/g)].map(
      ([, path = '']) => path,
    );
    expect(paths.filter((path) => !existsSync(join(root, path)))).toEqual([]);

    expect(read(join(root, 'AGENTS.md'))).toContain(
      `.agents/skills/${skill}/SKILL.md`,
    );
  });
});
