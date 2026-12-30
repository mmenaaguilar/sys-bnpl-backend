import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import ts from 'typescript';

/** Rutas relativas a `src`, siempre con `/`. */
export interface SourceFile {
  readonly path: string;
  readonly imports: readonly string[];
}

const LAYERS = ['domain', 'use-cases', 'contracts', 'adapters'] as const;
/** `service` es la carpeta `services` o un `*.service.ts` en la raíz del módulo. */
type Layer = (typeof LAYERS)[number] | 'service' | 'root';

/** Paquetes externos permitidos; una capa que no figura puede usar todos. */
const ALLOWED_PACKAGES: Partial<Record<Layer, readonly string[]>> = {
  domain: [],
  contracts: [],
  'use-cases': ['@nestjs/common', 'node:crypto'],
  service: ['@nestjs/common', 'node:crypto'],
};

const ALLOWED_LAYERS: Record<Layer, readonly Layer[]> = {
  domain: ['domain'],
  contracts: ['domain', 'contracts'],
  'use-cases': ['domain', 'contracts', 'use-cases'],
  adapters: ['domain', 'contracts', 'use-cases', 'service', 'adapters'],
  service: ['domain', 'contracts', 'service', 'root'],
  root: [...LAYERS, 'service', 'root'],
};

const BASE_FOLDERS = ['kernel/', 'infrastructure/', 'config/'];

const isKernel = (path: string) => path.startsWith('kernel/');

function locate(path: string) {
  const [area, module, folder, action] = path.split('/');
  if (area !== 'modules' || !module) return undefined;
  const layer: Layer =
    LAYERS.find((name) => name === folder) ??
    (folder === 'services' || folder?.endsWith('.service.ts')
      ? 'service'
      : 'root');
  return {
    module,
    layer,
    action,
    isIndex: path === `modules/${module}/index.ts`,
  };
}

function checkModuleImport(from: string, to: string): string | undefined {
  const source = locate(from);
  const target = locate(to);
  const isSpec = from.endsWith('.spec.ts');

  if (!source) {
    if (isKernel(from) && !isSpec && !isKernel(to)) {
      return 'kernel no depende de ninguna otra carpeta';
    }
    if (!target) return undefined;
    if (BASE_FOLDERS.some((folder) => from.startsWith(folder))) {
      return 'kernel, infrastructure y config no dependen de ningún módulo';
    }
    return target.isIndex ? undefined : 'solo se entra por index.ts';
  }

  const isInner = source.layer === 'domain' || source.layer === 'contracts';

  if (!target) {
    if (isSpec) return undefined;
    if (isInner && !isKernel(to)) {
      return `${source.layer} solo usa kernel`;
    }
    if (
      (source.layer === 'use-cases' || source.layer === 'service') &&
      (to.startsWith('infrastructure/adapters/') ||
        to.startsWith('infrastructure/auth/') ||
        to.startsWith('infrastructure/http/'))
    ) {
      return 'un caso de uso o servicio no conoce adaptadores ni HTTP';
    }
    return undefined;
  }

  if (source.module !== target.module) {
    if (!target.isIndex) return 'solo se entra a otro módulo por su index.ts';
    return isInner ? `${source.layer} no usa otros módulos` : undefined;
  }

  if (isSpec) return undefined;
  if (target.isIndex) return 'un módulo no se importa a sí mismo por index.ts';
  if (!ALLOWED_LAYERS[source.layer].includes(target.layer)) {
    return `${source.layer} no puede usar ${target.layer}`;
  }
  if (
    source.layer === 'use-cases' &&
    target.layer === 'use-cases' &&
    source.action !== target.action
  ) {
    return 'un caso de uso no llama a otro de su módulo';
  }
  return undefined;
}

function checkPackage(from: string, name: string): string | undefined {
  if (from.endsWith('.spec.ts')) return undefined;
  if (isKernel(from)) return 'kernel no usa paquetes';
  const source = locate(from);
  if (!source) return undefined;
  const allowed = ALLOWED_PACKAGES[source.layer];
  return allowed && !allowed.includes(name)
    ? `${source.layer} no puede usar este paquete`
    : undefined;
}

/** Un servicio en otra carpeta escaparía de los límites de su capa. */
function checkPlace(path: string): string[] {
  const place = locate(path);
  const isMisplaced =
    place && place.layer !== 'service' && path.endsWith('.service.ts');
  return isMisplaced
    ? [`${path}: un servicio va en services o en la raíz del módulo`]
    : [];
}

export function findViolations(files: readonly SourceFile[]): string[] {
  return files.flatMap(({ path, imports }) => [
    ...checkPlace(path),
    ...imports.flatMap((specifier) => {
      const isRelative = specifier.startsWith('.');
      const target = isRelative
        ? posix.join(posix.dirname(path), specifier).replace(/\.js$/, '.ts')
        : specifier;
      const problem = isRelative
        ? checkModuleImport(path, target)
        : checkPackage(path, target);
      return problem ? [`${path} → ${target}: ${problem}`] : [];
    }),
  ]);
}

export function readSourceFiles(root: string): SourceFile[] {
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.ts'))
    .map((path) => ({
      path: path.replaceAll('\\', '/'),
      imports: ts
        .preProcessFile(readFileSync(join(root, path), 'utf8'))
        .importedFiles.map(({ fileName }) => fileName),
    }));
}
