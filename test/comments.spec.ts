import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const root = join(import.meta.dirname, '..');

/** Devuelve los comentarios que no son documentación. */
function findComments(code: string): string[] {
  const source = ts.createSourceFile(
    'file.ts',
    code,
    ts.ScriptTarget.Latest,
    true,
  );
  const comments = new Map<number, string>();

  const visit = (node: ts.Node): void => {
    if (ts.isJSDoc(node)) return;
    const ranges = [
      ...(ts.getLeadingCommentRanges(code, node.getFullStart()) ?? []),
      ...(ts.getTrailingCommentRanges(code, node.getEnd()) ?? []),
    ];
    for (const { pos, end } of ranges) comments.set(pos, code.slice(pos, end));
    node.getChildren(source).forEach(visit);
  };
  visit(source);

  return [...comments.values()].filter((text) => !text.startsWith('/**'));
}

const files = [
  'vitest.config.ts',
  ...['src', 'test', 'scripts'].flatMap((folder) =>
    readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
      .filter((path) => /\.(ts|mjs)$/.test(path))
      .map((path) => join(folder, path)),
  ),
];

describe('Comentarios', () => {
  it('el código solo tiene comentarios de documentación', () => {
    const found = files.flatMap((path) =>
      findComments(readFileSync(join(root, path), 'utf8')).map(
        (text) => `${path}: ${text}`,
      ),
    );

    expect(files).toContain(join('src', 'main.ts'));
    expect(found).toEqual([]);
  });

  it.each([
    ['antes de una línea', '// nota\nconst a = 1;'],
    ['al final de una línea', 'const a = 1; // nota'],
    ['de bloque', 'const a = /* nota */ 1;'],
    ['dentro de una función vacía', 'function a() {\n  // nota\n}'],
    ['al final del archivo', 'const a = 1;\n// nota'],
  ])('detecta un comentario %s', (_case, code) => {
    expect(findComments(code)).toHaveLength(1);
  });

  it.each([
    ['documentación', '/** Suma. Ver https://a.b */\nfunction add() {}'],
    ['una dirección en un texto', "const a = 'http://localhost';"],
    ['una plantilla', 'const a = `${1} // ${2} /* b */`;'],
    ['una expresión regular', 'const a = /\\/\\/ b/;'],
  ])('permite %s', (_case, code) => {
    expect(findComments(code)).toEqual([]);
  });
});
