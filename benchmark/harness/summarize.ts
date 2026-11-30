// Collect all evaluated runs into one summary and compute the structural distances per variant.
// Usage: node harness/summarize.ts [outRoot] > summary.json
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { distance } from '../metric/src/distance.ts';
import { extract } from '../metric/src/extract.ts';
import type { StructureModel } from '../metric/src/model.ts';

const outRoot = process.argv[2] ?? process.env['CHEVRON_RUNS'] ?? join(homedir(), 'chevron-runs');

function readJson(path: string): any {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

interface Run {
  runId: string;
  variant: string;
  agent: string;
  auth: string;
  meta: any;
  tscOk: boolean;
  testsPassed: number;
  testsTotal: number;
  tokens: number;
  // Billed cost of an API-key run. Null for subscription runs and tools that report no cost.
  apiCostUsd: number | null;
  // Subscription runs only: what the run would have cost at API list prices. Not billed, not a cost.
  listPriceEstimateUsd: number | null;
  model: StructureModel | null;
  // Chevron findings incl. those a baseline suppressed; null if the run was not checked.
  chevronFindings: number | null;
  chevronByRule: Record<string, number> | null;
}

const runs: Run[] = [];
for (const name of readdirSync(outRoot).sort()) {
  const dir = join(outRoot, name);
  const meta = readJson(join(dir, 'meta.json'));
  if (!meta || !existsSync(join(dir, 'eval'))) {
    continue;
  }
  const acceptance = readJson(join(dir, 'eval/acceptance.json'));
  const hasSource = existsSync(join(dir, 'work/src'));
  const auth = meta.auth ?? 'key';
  const tokens = readJson(join(dir, 'eval/tokens.json'));
  const chevron = readJson(join(dir, 'eval/chevron.json'));
  const chevronRules: Record<string, number> = {};
  for (const finding of chevron?.findings ?? []) {
    chevronRules[finding.ruleId] = (chevronRules[finding.ruleId] ?? 0) + 1;
  }
  const costUsd: number | null = typeof tokens?.costUsd === 'number' ? tokens.costUsd : null;
  runs.push({
    runId: meta.runId,
    variant: meta.variant,
    agent: meta.agent,
    auth,
    meta,
    tscOk: readJson(join(dir, 'eval/tsc.json'))?.ok === true,
    testsPassed: acceptance?.numPassedTests ?? 0,
    testsTotal: acceptance?.numTotalTests ?? 67,
    tokens: tokens?.totalTokens ?? 0,
    // The basis comes from meta.json, so runs evaluated before tokens.json had costBasis are split too.
    apiCostUsd: auth === 'subscription' ? null : costUsd,
    listPriceEstimateUsd: auth === 'subscription' ? costUsd : null,
    model: hasSource ? extract(join(dir, 'work')) : null,
    chevronFindings: chevron === null ? null : chevron.findings.length + (chevron.suppressed ?? 0),
    chevronByRule: chevron === null ? null : chevronRules,
  });
}

const variants = [...new Set(runs.map((r) => r.variant))].sort();
const byVariant = variants.map((variant) => {
  const vr = runs.filter((r) => r.variant === variant && r.model !== null);
  const within: number[] = [];
  const between: number[] = [];
  for (let i = 0; i < vr.length; i += 1) {
    for (let j = i + 1; j < vr.length; j += 1) {
      const d = distance(vr[i]!.model!, vr[j]!.model!).total;
      (vr[i]!.agent === vr[j]!.agent ? within : between).push(d);
    }
  }
  const mean = (xs: number[]): number | null =>
    xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length;
  const median = (xs: number[]): number | null =>
    [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? null;
  const present = (xs: (number | null)[]): number[] => xs.filter((x): x is number => x !== null);
  const all = runs.filter((r) => r.variant === variant);
  const apiCosts = present(all.map((r) => r.apiCostUsd));
  const estimates = present(all.map((r) => r.listPriceEstimateUsd));
  const checked = present(all.map((r) => r.chevronFindings));
  return {
    variant,
    runs: all.length,
    runsWithCode: vr.length,
    meanPairwiseDistance: mean([...within, ...between]),
    meanWithinAgent: mean(within),
    meanBetweenAgents: mean(between),
    testPassRate: mean(all.map((r) => r.testsPassed / r.testsTotal)),
    tscPassRate: mean(all.map((r) => (r.tscOk ? 1 : 0))),
    medianTokens: median(all.map((r) => r.tokens)),
    // Kept apart on purpose: billed API cost and list-price estimates of subscription runs.
    medianApiCostUsd: median(apiCosts),
    runsWithApiCost: apiCosts.length,
    medianListPriceEstimateUsd: median(estimates),
    runsWithListPriceEstimate: estimates.length,
    medianChevronFindings: median(checked),
    chevronCleanRate: mean(checked.map((n) => (n === 0 ? 1 : 0))),
    runsChevronChecked: checked.length,
  };
});

process.stdout.write(
  JSON.stringify(
    {
      outRoot,
      variants: byVariant,
      runs: runs.map(({ model, ...r }) => ({
        ...r,
        meta: undefined,
        depths: model?.depths ?? null,
        stats: model?.stats ?? null,
      })),
    },
    null,
    2,
  ) + '\n',
);
