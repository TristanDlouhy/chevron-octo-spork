/**
 * `chevron check` against the violations fixture (every planted violation, nothing more) and the
 * reference module (nothing). CHV005 is excluded from the planted list; it is a side effect of
 * the explicit 'any' parameter. Older fixture modules also return plain values from contracts, so
 * they carry CHV042 findings next to the violation they were planted for.
 */
import { cpSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { baseline, check } from '../src/check/check.js';
import type { ChevronFinding } from '../src/check/finding.js';

const here = import.meta.dirname;
const violations = path.join(here, 'fixtures', 'violations');
const reference = path.resolve(here, '..', '..', '..', 'examples', 'gate-registry');

const EXPECTED = [
  'CHV032 beacon:1',
  'CHV022 beacon/domain/beacon.ts:1',
  'CHV022 beacon/domain/beacon.ts:5',
  'CHV042 beacon/ports/beacon-store.port.ts:4',
  'CHV030 beacon/use-cases/ping-beacon.use-case.impl.ts:1',
  'CHV024 beacon/use-cases/ping-beacon.use-case.impl.ts:10',
  'CHV024 beacon/use-cases/ping-beacon.use-case.impl.ts:11',
  'CHV024 beacon/use-cases/ping-beacon.use-case.impl.ts:20',
  'CHV024 beacon/use-cases/ping-beacon.use-case.impl.ts:21',
  'CHV025 beacon/use-cases/ping-beacon.use-case.impl.ts:4',
  'CHV024 beacon/use-cases/ping-beacon.use-case.impl.ts:6',
  'CHV023 beacon/use-cases/ping-beacon.use-case.ts:1',
  'CHV042 beacon/use-cases/ping-beacon.use-case.ts:2',
  'CHV042 beacon/use-cases/ping-beacon.use-case.ts:3',
  'CHV023 beacon/use-cases/track-beacon.use-case.ts:2',
  'CHV042 beacon/use-cases/track-beacon.use-case.ts:2',
  'CHV032 dialing/domain/dial-tone.ts:1',
  'CHV030 dialing/domain/dial.ts:1',
  'CHV033 dialing/domain/dial.ts:7',
  'CHV042 dialing/ports/dial-log.port.ts:4',
  'CHV033 dialing/services/dial-plan.service.impl.ts:1',
  'CHV030 dialing/services/dial-plan.service.impl.ts:3',
  'CHV033 dialing/services/dial-plan.service.impl.ts:8',
  'CHV030 dialing/services/dial-plan.service.ts:1',
  'CHV042 dialing/services/dial-plan.service.ts:6',
  'CHV031 dialing/use-cases/start-dial.use-case.impl.ts:3',
  'CHV030 dialing/use-cases/start-dial.use-case.impl.ts:4',
  'CHV043 dialing/use-cases/start-dial.use-case.ts:8',
  'CHV010 energy-budget:1',
  'CHV010 energy-budget/helpers:1',
  'CHV010 energy-budget/NOTES.md:1',
  'CHV012 energy-budget/ports/audit-log.port.ts:1',
  'CHV022 energy-budget/ports/audit-log.port.ts:1',
  'CHV042 energy-budget/ports/audit-log.port.ts:2',
  'CHV021 energy-budget/ports/audit-log.port.ts:5',
  'CHV042 energy-budget/ports/audit-log.port.ts:6',
  'CHV011 energy-budget/services/base.ts:1',
  'CHV010 energy-budget/services/impl:1',
  'CHV020 energy-budget/services/impl/shadow.service.impl.ts:1',
  'CHV020 energy-budget/services/impl/shadow.service.impl.ts:1',
  'CHV002 energy-budget/services/reserve-energy.service.impl.ts:11',
  'CHV002 energy-budget/services/reserve-energy.service.impl.ts:12',
  'CHV002 energy-budget/services/reserve-energy.service.impl.ts:13',
  'CHV002 energy-budget/services/reserve-energy.service.impl.ts:13',
  'CHV012 energy-budget/services/reserve-energy.service.impl.ts:22',
  'CHV020 energy-budget/services/reserve-energy.service.impl.ts:22',
  'CHV090 energy-budget/services/reserve-energy.service.impl.ts:23',
  'CHV002 energy-budget/services/reserve-energy.service.impl.ts:24',
  'CHV020 energy-budget/services/reserve-energy.service.impl.ts:5',
  'CHV021 energy-budget/services/reserve-energy.service.impl.ts:6',
  'CHV042 energy-budget/services/reserve-energy.service.ts:6',
  'CHV020 energy-budget/use-cases/plan-connection.use-case.ts:1',
  'CHV042 energy-budget/use-cases/plan-connection.use-case.ts:4',
  'CHV040 energy-cell/domain/cell.ts:12',
  'CHV040 energy-cell/domain/cell.ts:13',
  'CHV043 energy-cell/domain/cell.ts:16',
  'CHV040 energy-cell/domain/cell.ts:7',
  'CHV043 energy-cell/ports/cell-store.port.ts:6',
  'CHV043 energy-cell/ports/cell-store.port.ts:7',
  'CHV041 energy-cell/use-cases/charge-cell.use-case.impl.ts:11',
  'CHV041 energy-cell/use-cases/charge-cell.use-case.impl.ts:13',
  'CHV021 shield/services/shield-control.service.impl.ts:3',
  'CHV042 shield/services/shield-control.service.ts:2',
  'CHV020 shield/use-cases/open-shield.use-case.impl.ts:1',
  'CHV020 shield/use-cases/open-shield.use-case.impl.ts:1',
  'CHV012 signal-relay/adapters/http-relay.adapter.ts:7',
  'CHV014 signal-relay/index.ts:1',
  'CHV014 signal-relay/index.ts:2',
  'CHV014 signal-relay/index.ts:3',
  'CHV014 signal-relay/services/index.ts:1',
  'CHV012 signal-relay/services/relay.service.ts:1',
  'CHV042 signal-relay/services/relay.service.ts:2',
  'CHV012 signal-relay/signal-relay.module.ts:1',
  'CHV013 signal-relay/signal-relay.module.ts:1',
  'CHV011 signal-relay/use-cases/SendSignal.ts:1',
  'CHV010 telemetry:1',
  'CHV010 telemetry:1',
  'CHV010 telemetry/README.md:1',
].sort();

function keys(findings: readonly ChevronFinding[]): string[] {
  return findings
    .filter((finding: ChevronFinding) => finding.ruleId !== 'CHV005')
    .map(
      (finding: ChevronFinding) =>
        `${finding.ruleId} ${finding.file.replace('src/modules/', '')}:${String(finding.line)}`,
    )
    .sort();
}

function copyFixture(): string {
  const target = mkdtempSync(path.join(tmpdir(), 'chevron-check-'));
  cpSync(violations, target, { recursive: true });
  writeFileSync(
    path.join(target, 'tsconfig.json'),
    JSON.stringify({
      extends: path.resolve(here, '..', '..', '..', 'tsconfig.base.json'),
      compilerOptions: { noEmit: true, types: [] },
      include: ['src'],
    }),
  );
  symlinkSync(path.resolve(here, '..', 'node_modules'), path.join(target, 'node_modules'));
  return target;
}

describe('chevron check', () => {
  it('finds every planted violation', async () => {
    const report = await check(violations);
    expect(keys(report.findings)).toEqual(EXPECTED);
  }, 30_000);

  it('reports nothing on the reference module', async () => {
    const report = await check(reference);
    expect(report.findings).toEqual([]);
  }, 30_000);

  it('checks a fresh project without sources and reports a lax tsconfig', async () => {
    const target = mkdtempSync(path.join(tmpdir(), 'chevron-tsconfig-'));
    writeFileSync(
      path.join(target, 'tsconfig.json'),
      [
        '{',
        '  "compilerOptions": {',
        '    "strict": true,',
        '    "noUncheckedIndexedAccess": false,',
        '    "exactOptionalPropertyTypes": true,',
        '    "noImplicitOverride": true,',
        '    "noImplicitReturns": true,',
        '    "noFallthroughCasesInSwitch": true,',
        '    "noPropertyAccessFromIndexSignature": true,',
        '    "verbatimModuleSyntax": true',
        '  }',
        '}',
      ].join('\n'),
    );
    const report = await check(target);
    expect(
      report.findings.map((finding: ChevronFinding) => [
        finding.ruleId,
        finding.line,
        finding.message,
      ]),
    ).toEqual([
      ['CHV001', 4, "'tsconfig.json' sets 'noUncheckedIndexedAccess' to false, not true"],
    ]);
  }, 30_000);

  it('emits the RULES.md JSON shape with a fix for every finding', async () => {
    const report = await check(violations);
    for (const finding of report.findings) {
      expect(finding).toMatchObject({
        ruleId: expect.stringMatching(/^CHV\d{3}$/),
        docs: expect.stringContaining('#chv'),
      });
      expect(finding.fix).not.toBe('');
    }
  }, 30_000);
});

describe('baseline ratchet (CHV091)', () => {
  it('tolerates recorded findings, fails on growth and on stale entries', async () => {
    const project = copyFixture();
    expect(await baseline(project, false)).toMatch(/^Created/);
    expect(await baseline(project, false)).toMatch(/may only shrink/);

    const clean = await check(project);
    expect(clean.findings.map((finding: ChevronFinding) => finding.ruleId)).toEqual(['CHV090']);

    const port = path.join(project, 'src/modules/energy-budget/ports/audit-log.port.ts');
    const original = readFileSync(port, 'utf8');
    writeFileSync(port, `${original}\nexport interface Gauge extends Auditable {}\n`);
    const grown = await check(project);
    expect(
      grown.findings.some((finding: ChevronFinding) => finding.message.includes('grew for CHV021')),
    ).toBe(true);

    writeFileSync(port, original.replace(' extends Auditable', ''));
    const stale = await check(project);
    expect(
      stale.findings.some((finding: ChevronFinding) =>
        finding.message.includes('stale for CHV021'),
      ),
    ).toBe(true);

    await baseline(project, true);
    const pruned = await check(project);
    expect(pruned.findings.map((finding: ChevronFinding) => finding.ruleId)).toEqual(['CHV090']);
  }, 60_000);
});
