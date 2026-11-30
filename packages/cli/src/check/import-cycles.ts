import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { resolveModulePath, resolveRelativeImport } from 'eslint-plugin-chevron';
import ts from 'typescript';

import { createFinding, type ChevronFinding } from './finding.js';

type Edge = { readonly target: string; readonly line: number };

type Graph = ReadonlyMap<string, readonly Edge[]>;

const FIX_FILE_CYCLE =
  'Break the cycle by moving the shared part into one file that both import, or invert one dependency through a contract';
const FIX_MODULE_CYCLE =
  'Break the cycle by moving the shared operation into one module and exposing it through its index.ts only';

/**
 * CHV032: the import graph is acyclic on file and on module level. Needs the whole project, so it
 * runs in the CLI (ADR 0002). Type-only imports count like value imports (RULES.md CHV030).
 */
export function checkImportCycles(projectDir: string, sourceDir: string): ChevronFinding[] {
  const files = walk(path.join(projectDir, sourceDir));
  const known = new Set(files);
  const fileGraph = new Map<string, Edge[]>();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const edges = ts
      .preProcessFile(text, true, false)
      .importedFiles.flatMap((reference: ts.FileReference): Edge[] => {
        const target = resolveRelativeImport(file, reference.fileName);
        return target !== undefined && known.has(target)
          ? [{ target, line: lineOf(text, reference.pos) }]
          : [];
      });
    fileGraph.set(file, edges);
  }

  const findings: ChevronFinding[] = [];
  for (const component of stronglyConnected(fileGraph)) {
    const modules = new Set(component.map((file: string) => moduleOf(file) ?? ''));
    // A cycle across modules is reported once, as a module cycle below.
    if (modules.size > 1) {
      continue;
    }
    const cycle = cycleThrough(fileGraph, component);
    const first = cycle[0] ?? '';
    const edge = fileGraph.get(first)?.find((candidate: Edge) => candidate.target === cycle[1]);
    findings.push(
      createFinding({
        ruleId: 'CHV032',
        file: path.relative(projectDir, first),
        line: edge?.line ?? 1,
        column: 1,
        message: `Import cycle ${cycle.map((file: string) => path.relative(projectDir, file)).join(' -> ')}`,
        fix: FIX_FILE_CYCLE,
        source: 'chevron-cli',
      }),
    );
  }

  const moduleRoots = new Map<string, string>();
  const moduleGraph = new Map<string, Edge[]>();
  for (const [file, edges] of fileGraph) {
    const from = resolveModulePath(file);
    if (from === undefined) {
      continue;
    }
    moduleRoots.set(from.moduleName, from.moduleRoot);
    const targets = moduleGraph.get(from.moduleName) ?? [];
    for (const edge of edges) {
      const to = moduleOf(edge.target);
      if (to !== undefined && to !== from.moduleName) {
        targets.push({ target: to, line: 1 });
      }
    }
    moduleGraph.set(from.moduleName, targets);
  }
  for (const component of stronglyConnected(moduleGraph)) {
    const cycle = cycleThrough(moduleGraph, component);
    const first = cycle[0] ?? '';
    findings.push(
      createFinding({
        ruleId: 'CHV032',
        file: path.relative(projectDir, moduleRoots.get(first) ?? first),
        line: 1,
        column: 1,
        message: `Module cycle ${cycle.join(' -> ')}`,
        fix: FIX_MODULE_CYCLE,
        source: 'chevron-cli',
      }),
    );
  }
  return findings;
}

function moduleOf(file: string): string | undefined {
  return resolveModulePath(file)?.moduleName;
}

function lineOf(text: string, position: number): number {
  return text.slice(0, position).split('\n').length;
}

/** Tarjan's algorithm; returns components that contain a cycle (size > 1 or a self-import). */
function stronglyConnected(graph: Graph): string[][] {
  let counter = 0;
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components: string[][] = [];

  const visit = (node: string): void => {
    index.set(node, counter);
    low.set(node, counter);
    counter += 1;
    stack.push(node);
    onStack.add(node);
    for (const { target } of graph.get(node) ?? []) {
      if (!index.has(target)) {
        visit(target);
        low.set(node, Math.min(low.get(node) ?? 0, low.get(target) ?? 0));
      } else if (onStack.has(target)) {
        low.set(node, Math.min(low.get(node) ?? 0, index.get(target) ?? 0));
      }
    }
    if (low.get(node) !== index.get(node)) {
      return;
    }
    const component: string[] = [];
    let member = stack.pop();
    while (member !== undefined) {
      onStack.delete(member);
      component.push(member);
      if (member === node) {
        break;
      }
      member = stack.pop();
    }
    const selfLoop = (graph.get(node) ?? []).some((edge: Edge) => edge.target === node);
    if (component.length > 1 || selfLoop) {
      components.push(component.sort());
    }
  };

  for (const node of [...graph.keys()].sort()) {
    if (!index.has(node)) {
      visit(node);
    }
  }
  return components.sort((left: string[], right: string[]) =>
    (left[0] ?? '').localeCompare(right[0] ?? ''),
  );
}

/** Shortest cycle from the first node of a component back to itself, staying inside it. */
function cycleThrough(graph: Graph, component: readonly string[]): string[] {
  const start = component[0] ?? '';
  const members = new Set(component);
  const previous = new Map<string, string>();
  const queue: string[] = [start];
  for (let head = 0; head < queue.length; head += 1) {
    const node = queue[head] ?? '';
    for (const { target } of graph.get(node) ?? []) {
      if (target === start) {
        const path: string[] = [start];
        for (let step: string | undefined = node; step !== start; step = previous.get(step)) {
          if (step === undefined) {
            break;
          }
          path.splice(1, 0, step);
        }
        return [...path, start];
      }
      if (members.has(target) && !previous.has(target)) {
        previous.set(target, node);
        queue.push(target);
      }
    }
  }
  return [start, start];
}

function walk(directory: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(directory).sort();
  } catch {
    return [];
  }
  return entries.flatMap((entry: string): string[] => {
    const entryPath = path.join(directory, entry);
    if (statSync(entryPath).isDirectory()) {
      return entry === 'node_modules' ? [] : walk(entryPath);
    }
    return /\.[cm]?ts$/.test(entry) && !entry.endsWith('.d.ts') ? [entryPath] : [];
  });
}
