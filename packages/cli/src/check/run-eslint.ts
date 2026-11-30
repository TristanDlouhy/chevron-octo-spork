import { readFileSync } from 'node:fs';

import { ESLint } from 'eslint';
import { chevron, toChevronFindings } from 'eslint-plugin-chevron';

import { checkInlineConfig } from './inline-config.js';
import type { ChevronFinding } from './finding.js';

/**
 * Runs the per-file rules through ESLint's Node API with a configuration that Chevron owns
 * (ADR 0002). The project's own eslint.config.js, nested configs and inline directives have no
 * effect, and there are no `--rule` style overrides. The CHV090 scan still reports every directive.
 */
export async function runEslint(
  projectDir: string,
  patterns: readonly string[],
): Promise<ChevronFinding[]> {
  const eslint = new ESLint({
    cwd: projectDir,
    overrideConfigFile: true,
    allowInlineConfig: false,
    // A fresh project has no 'src/' yet; that is no error, the layout rules report what is missing.
    errorOnUnmatchedPattern: false,
    overrideConfig: chevron.configs.recommended({
      tsconfigRootDir: projectDir,
      files: [...patterns],
    }),
  });
  const results = await eslint.lintFiles([...patterns]);
  const directives = results.flatMap((result: ESLint.LintResult) =>
    checkInlineConfig(projectDir, result.filePath, readFileSync(result.filePath, 'utf8')),
  );
  return [...toChevronFindings(results, projectDir), ...directives];
}
