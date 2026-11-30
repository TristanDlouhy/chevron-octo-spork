import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

import { createFinding, type ChevronFinding } from './finding.js';

/** RULES.md CHV001: flags every tsconfig that compiles Chevron code sets to true. */
const REQUIRED_FLAGS = [
  'strict',
  'noUncheckedIndexedAccess',
  'exactOptionalPropertyTypes',
  'noImplicitOverride',
  'noImplicitReturns',
  'noFallthroughCasesInSwitch',
  'noPropertyAccessFromIndexSignature',
  'useUnknownInCatchVariables',
  'verbatimModuleSyntax',
] as const;

/** Flags that `strict: true` switches on unless they are set explicitly. */
const STRICT_FAMILY: ReadonlySet<string> = new Set(['useUnknownInCatchVariables']);

const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set([
  'node_modules',
  'dist',
  'coverage',
  '.git',
]);

/**
 * CHV001: resolves every `tsconfig*.json` of the project, including `extends`, and reports each
 * required flag that is missing or false.
 */
export function checkStrictTsconfig(projectDir: string): ChevronFinding[] {
  return findConfigs(projectDir).flatMap((configPath: string) =>
    checkConfig(projectDir, configPath),
  );
}

function checkConfig(projectDir: string, configPath: string): ChevronFinding[] {
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  const relative = path.relative(projectDir, configPath);
  if (read.error !== undefined) {
    return [
      finding(relative, 1, `'${relative}' cannot be read`, 'Fix the JSON syntax of the file'),
    ];
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, path.dirname(configPath));
  const options: Readonly<Record<string, unknown>> = parsed.options;
  const text = readFileSync(configPath, 'utf8');
  return REQUIRED_FLAGS.flatMap((flag: string): ChevronFinding[] => {
    const value = options[flag];
    const effective = value === undefined && STRICT_FAMILY.has(flag) ? options['strict'] : value;
    if (effective === true) {
      return [];
    }
    const state = value === undefined ? 'does not set' : `sets '${flag}' to ${String(value)}, not`;
    return [
      finding(
        relative,
        lineOf(text, flag),
        value === undefined ? `'${relative}' ${state} '${flag}'` : `'${relative}' ${state} true`,
        `Set "${flag}": true in compilerOptions`,
      ),
    ];
  });
}

function finding(file: string, line: number, message: string, fix: string): ChevronFinding {
  return createFinding({
    ruleId: 'CHV001',
    file,
    line,
    column: 1,
    message,
    fix,
    source: 'chevron-cli',
  });
}

function lineOf(text: string, flag: string): number {
  const index = text.indexOf(`"${flag}"`);
  return index < 0 ? 1 : text.slice(0, index).split('\n').length;
}

function findConfigs(directory: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(directory).sort();
  } catch {
    return [];
  }
  return entries.flatMap((entry: string): string[] => {
    const entryPath = path.join(directory, entry);
    if (statSync(entryPath).isDirectory()) {
      return SKIPPED_DIRECTORIES.has(entry) ? [] : findConfigs(entryPath);
    }
    return /^tsconfig.*\.json$/.test(entry) ? [entryPath] : [];
  });
}
