import { constructorInjection } from './constructor-injection.js';
import { declarationNaming } from './declaration-naming.js';
import { fileNaming } from './file-naming.js';
import { implOnlyInCompositionRoot } from './impl-only-in-composition-root.js';
import { layerImports } from './layer-imports.js';
import { modulePublicApi } from './module-public-api.js';
import { interfaceForContractsOnly } from './interface-for-contracts-only.js';
import { noDefaultExport } from './no-default-export.js';
import { noInheritance } from './no-inheritance.js';
import { noThrowInCore } from './no-throw-in-core.js';
import { oneContractOneImpl } from './one-contract-one-impl.js';
import { pureCore } from './pure-core.js';
import { resultReturn } from './result-return.js';
import { singleBarrel } from './single-barrel.js';
import { taggedErrors } from './tagged-errors.js';
import { tryCatchOnlyInAdapters } from './try-catch-only-in-adapters.js';
import { useCaseShape } from './use-case-shape.js';

/**
 * Custom Chevron rules. Rule names are the lower-case Chevron IDs, so `chevron/chv021` maps 1:1
 * to RULES.md. Per ADR 0002 they only look at the linted file (and, for typed rules, at the type
 * information of the program), never at the file system.
 */
export const chevronRules = {
  chv011: fileNaming,
  chv012: declarationNaming,
  chv013: noDefaultExport,
  chv014: singleBarrel,
  chv020: oneContractOneImpl,
  chv021: noInheritance,
  chv022: interfaceForContractsOnly,
  chv023: useCaseShape,
  chv024: constructorInjection,
  chv025: implOnlyInCompositionRoot,
  chv030: layerImports,
  chv031: modulePublicApi,
  chv033: pureCore,
  chv040: noThrowInCore,
  chv041: tryCatchOnlyInAdapters,
  chv042: resultReturn,
  chv043: taggedErrors,
};
