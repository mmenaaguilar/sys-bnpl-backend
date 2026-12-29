// Copia los skills de Claude a la carpeta que leen otras IAs.
import { cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const source = join(root, '.claude/skills');
const target = join(root, '.agents/skills');

rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
console.log('Skills copiados a .agents/skills');
