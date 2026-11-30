import path from 'node:path';

/** Layer directories allowed directly below a module root (RULES.md, CHV010). */
export const LAYERS = ['domain', 'ports', 'services', 'use-cases', 'adapters'] as const;

export type Layer = (typeof LAYERS)[number];

export type ModulePath = {
  /** Module directory name, e.g. 'gate-registry'. */
  readonly moduleName: string;
  /** Absolute path of the module root directory. */
  readonly moduleRoot: string;
  /** Path segments below the module root, e.g. ['services', 'gate-lookup.service.ts']. */
  readonly segments: readonly string[];
};

/**
 * Locates a file inside `.../src/modules/<module>/...`. Returns undefined for files outside a
 * module. Spike: the modules directory is fixed to 'src/modules'; RULES.md makes it configurable.
 */
export function resolveModulePath(fileName: string): ModulePath | undefined {
  const parts = path.resolve(fileName).split(path.sep);
  for (let index = parts.length - 3; index >= 0; index -= 1) {
    const moduleName = parts[index + 2];
    if (parts[index] === 'src' && parts[index + 1] === 'modules' && moduleName !== undefined) {
      const segments = parts.slice(index + 3);
      if (segments.length === 0) {
        return undefined;
      }
      return {
        moduleName,
        moduleRoot: parts.slice(0, index + 3).join(path.sep),
        segments,
      };
    }
  }
  return undefined;
}

export function isLayer(name: string): name is Layer {
  return LAYERS.some((layer: Layer) => layer === name);
}

export type ContractKind = 'service' | 'use-case';

export type ContractFile = {
  readonly kind: ContractKind;
  /** File name without suffix, e.g. 'gate-lookup'. */
  readonly baseName: string;
  readonly role: 'contract' | 'impl';
};

const CONTRACT_FILE_PATTERN = /^([a-z0-9-]+)\.(service|use-case)(\.impl)?\.ts$/;

/** Classifies `<x>.service.ts`, `<x>.service.impl.ts`, `<x>.use-case.ts`, `<x>.use-case.impl.ts`. */
export function classifyContractFile(fileName: string): ContractFile | undefined {
  const match = CONTRACT_FILE_PATTERN.exec(path.basename(fileName));
  const baseName = match?.[1];
  const kind = match?.[2];
  if (baseName === undefined || (kind !== 'service' && kind !== 'use-case')) {
    return undefined;
  }
  return { kind, baseName, role: match?.[3] === undefined ? 'contract' : 'impl' };
}

export function partnerFileName(file: ContractFile): string {
  const suffix = file.role === 'contract' ? '.impl.ts' : '.ts';
  return `${file.baseName}.${file.kind}${suffix}`;
}

const KEBAB = '[a-z0-9]+(?:-[a-z0-9]+)*';
const KEBAB_TWO_WORDS = '[a-z0-9]+(?:-[a-z0-9]+)+';

/** Allowed file name patterns per location (CHV011). Tests add '.test' before '.ts'. */
const FILE_PATTERNS: Readonly<Record<Layer, { readonly pattern: RegExp; readonly hint: string }>> =
  {
    domain: { pattern: new RegExp(`^${KEBAB}$`), hint: '<name>.ts' },
    ports: { pattern: new RegExp(`^${KEBAB}\\.port$`), hint: '<name>.port.ts' },
    services: {
      pattern: new RegExp(`^${KEBAB}\\.service(?:\\.impl)?$`),
      hint: "'<name>.service.ts' or '<name>.service.impl.ts'",
    },
    'use-cases': {
      pattern: new RegExp(`^${KEBAB_TWO_WORDS}\\.use-case(?:\\.impl)?$`),
      hint: "'<verb>-<noun>.use-case.ts' or '<verb>-<noun>.use-case.impl.ts'",
    },
    adapters: {
      pattern: new RegExp(`^${KEBAB_TWO_WORDS}\\.adapter$`),
      hint: '<technology>-<name>.adapter.ts',
    },
  };

export type FileNameCheck = { readonly ok: true } | { readonly ok: false; readonly hint: string };

/** CHV011: is the file name allowed at its place in the module? Nested files are left to CHV010. */
export function checkFileName(modulePath: ModulePath): FileNameCheck {
  const fileName = modulePath.segments[modulePath.segments.length - 1] ?? '';
  const stem = fileName.replace(/(?:\.test)?\.ts$/, '');
  if (modulePath.segments.length === 1) {
    const ok = stem === 'index' || stem === `${modulePath.moduleName}.module`;
    return ok ? { ok } : { ok, hint: `'index.ts' or '${modulePath.moduleName}.module.ts'` };
  }
  const layer = modulePath.segments[0] ?? '';
  if (modulePath.segments.length !== 2 || !isLayer(layer)) {
    return { ok: true };
  }
  const { pattern, hint } = FILE_PATTERNS[layer];
  return pattern.test(stem) ? { ok: true } : { ok: false, hint };
}

export function pascalCase(kebab: string): string {
  return kebab
    .split('-')
    .map((part: string) => (part === '' ? '' : `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`))
    .join('');
}

export type MainDeclaration = {
  readonly kind: 'interface' | 'class' | 'function';
  readonly name: string;
  /** Prefix that additional exported type aliases must start with; undefined = no other exports. */
  readonly typePrefix: string | undefined;
};

/** CHV012: the declaration a module file must export, derived from its path. */
export function mainDeclaration(modulePath: ModulePath): MainDeclaration | undefined {
  const fileName = modulePath.segments[modulePath.segments.length - 1] ?? '';
  if (fileName.endsWith('.test.ts')) {
    return undefined;
  }
  if (modulePath.segments.length === 1) {
    if (fileName !== `${modulePath.moduleName}.module.ts`) {
      return undefined;
    }
    const base = pascalCase(modulePath.moduleName);
    return { kind: 'function', name: `create${base}Module`, typePrefix: base };
  }
  if (modulePath.segments.length !== 2) {
    return undefined;
  }
  const port = /^([a-z0-9-]+)\.port\.ts$/.exec(fileName);
  if (port?.[1] !== undefined) {
    const name = pascalCase(port[1]);
    return { kind: 'interface', name, typePrefix: name };
  }
  const adapter = /^([a-z0-9-]+)\.adapter\.ts$/.exec(fileName);
  if (adapter?.[1] !== undefined) {
    return { kind: 'class', name: pascalCase(adapter[1]), typePrefix: undefined };
  }
  const contract = classifyContractFile(fileName);
  if (contract === undefined) {
    return undefined;
  }
  const base = pascalCase(contract.baseName);
  const name = contract.kind === 'service' ? `${base}Service` : base;
  return contract.role === 'contract'
    ? { kind: 'interface', name, typePrefix: base }
    : { kind: 'class', name: `${name}Impl`, typePrefix: undefined };
}

/** Role of a file inside its module, as used by the import matrix (CHV030). */
export type FileRole =
  | 'domain'
  | 'ports'
  | 'services-contract'
  | 'services-impl'
  | 'use-cases-contract'
  | 'use-cases-impl'
  | 'adapters'
  | 'module'
  | 'index';

/** Undefined for tests, nested files and anything CHV010/CHV011 already reject. */
export function fileRole(modulePath: ModulePath): FileRole | undefined {
  const fileName = modulePath.segments[modulePath.segments.length - 1] ?? '';
  if (fileName.endsWith('.test.ts')) {
    return undefined;
  }
  if (modulePath.segments.length === 1) {
    if (fileName === 'index.ts') {
      return 'index';
    }
    return fileName === `${modulePath.moduleName}.module.ts` ? 'module' : undefined;
  }
  const layer = modulePath.segments[0] ?? '';
  if (modulePath.segments.length !== 2 || !isLayer(layer)) {
    return undefined;
  }
  if (layer === 'services' || layer === 'use-cases') {
    const contract = classifyContractFile(fileName);
    return contract === undefined ? undefined : `${layer}-${contract.role}`;
  }
  return layer;
}

/**
 * Resolves a relative import specifier to the `.ts` file it names without touching the file system
 * (`./x.js` -> `x.ts`, `./x.port` -> `x.port.ts`, `../dir` -> `dir/index.ts`). Under NodeNext every
 * file import carries an extension, so an extensionless specifier is a directory. Returns undefined
 * for package imports.
 */
export function resolveRelativeImport(importer: string, specifier: string): string | undefined {
  if (!specifier.startsWith('.')) {
    return undefined;
  }
  const target = path.resolve(path.dirname(importer), specifier);
  if (/\.[cm]?ts$/.test(target)) {
    return target;
  }
  if (/\.[cm]?js$/.test(target)) {
    return target.replace(/js$/, 'ts');
  }
  return specifier.endsWith('/') || path.extname(target) === ''
    ? path.join(target, 'index.ts')
    : `${target}.ts`;
}
