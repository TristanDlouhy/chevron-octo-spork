import path from 'node:path';

import { ESLintUtils, type TSESTree } from '@typescript-eslint/utils';
import ts from 'typescript';

import { chevronMessage, createRule } from './create-rule.js';
import { classifyContractFile, resolveModulePath } from './module-path.js';

type Declaration = { readonly node: ts.Declaration; readonly fileName: string };

/** Follows import aliases to the declaration a name refers to. */
function resolveDeclaration(checker: ts.TypeChecker, node: ts.Node): Declaration | undefined {
  const symbol = checker.getSymbolAtLocation(node);
  if (symbol === undefined) {
    return undefined;
  }
  const target =
    (symbol.flags & ts.SymbolFlags.Alias) === 0 ? symbol : checker.getAliasedSymbol(symbol);
  const declaration = target.declarations?.[0];
  return declaration === undefined
    ? undefined
    : { node: declaration, fileName: declaration.getSourceFile().fileName };
}

/** A contract interface (port, service or use case) or a `type` from `domain/`, in any module. */
function isInjectableType(declaration: Declaration): boolean {
  const modulePath = resolveModulePath(declaration.fileName);
  if (modulePath?.segments.length !== 2) {
    return false;
  }
  const fileName = path.basename(declaration.fileName);
  if (ts.isTypeAliasDeclaration(declaration.node)) {
    return modulePath.segments[0] === 'domain';
  }
  return (
    ts.isInterfaceDeclaration(declaration.node) &&
    (/\.port\.ts$/.test(fileName) || classifyContractFile(fileName)?.role === 'contract')
  );
}

function implementedContract(declaration: ts.Declaration): string | undefined {
  if (!ts.isClassDeclaration(declaration)) {
    return undefined;
  }
  const clause = declaration.heritageClauses?.find(
    (heritage: ts.HeritageClause) => heritage.token === ts.SyntaxKind.ImplementsKeyword,
  );
  return clause?.types[0]?.expression.getText();
}

/**
 * CHV024: implementations receive every dependency as a `private readonly` constructor parameter
 * typed as a contract or a domain type; they never instantiate project classes and hold no
 * module-level mutable state.
 */
export const constructorInjection = createRule({
  name: 'chv024',
  meta: {
    type: 'problem',
    docs: {
      description: 'Dependencies only via the constructor, typed as a contract (CHV024).',
    },
    schema: [],
    messages: { violation: chevronMessage('CHV024', 'constructor-injection') },
  },
  defaultOptions: [],
  create(context) {
    const modulePath = resolveModulePath(context.filename);
    if (modulePath === undefined || classifyContractFile(context.filename)?.role !== 'impl') {
      return {};
    }
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();
    const fileName = path.basename(context.filename);
    const moduleFile = `${modulePath.moduleName}.module.ts`;
    const report = (node: TSESTree.Node, finding: string, fix: string): void => {
      context.report({ node, messageId: 'violation', data: { finding, fix } });
    };

    function checkParameter(parameter: TSESTree.Parameter): void {
      const injected = parameter.type === 'TSParameterProperty' ? parameter.parameter : parameter;
      const name =
        injected.type === 'Identifier' || injected.type === 'AssignmentPattern'
          ? context.sourceCode.getText(injected.type === 'Identifier' ? injected : injected.left)
          : context.sourceCode.getText(injected);
      if (
        parameter.type !== 'TSParameterProperty' ||
        parameter.accessibility !== 'private' ||
        !parameter.readonly
      ) {
        report(
          parameter,
          `Constructor parameter '${name}' in '${fileName}' is not 'private readonly'`,
          `Declare it as 'private readonly ${name}'`,
        );
        return;
      }
      const annotation =
        injected.type === 'Identifier' ? injected.typeAnnotation?.typeAnnotation : undefined;
      const declaration =
        annotation?.type === 'TSTypeReference'
          ? resolveDeclaration(checker, services.esTreeNodeToTSNodeMap.get(annotation.typeName))
          : undefined;
      if (declaration === undefined || !isInjectableType(declaration)) {
        report(
          parameter,
          `Constructor parameter '${name}' in '${fileName}' is typed '${annotation === undefined ? 'nothing' : context.sourceCode.getText(annotation)}'`,
          "Type it as a port, service or use case interface, or as a 'type' from 'domain/'",
        );
      }
    }

    return {
      'MethodDefinition[kind="constructor"]'(node: TSESTree.MethodDefinition): void {
        for (const parameter of node.value.params) {
          checkParameter(parameter);
        }
      },
      NewExpression(node: TSESTree.NewExpression): void {
        const declaration = resolveDeclaration(
          checker,
          services.esTreeNodeToTSNodeMap.get(node.callee),
        );
        if (
          declaration === undefined ||
          declaration.fileName.includes(`${path.sep}node_modules${path.sep}`) ||
          declaration.fileName.includes('/node_modules/') ||
          services.program.isSourceFileDefaultLibrary(declaration.node.getSourceFile())
        ) {
          return;
        }
        const contract = implementedContract(declaration.node);
        report(
          node,
          `'new ${context.sourceCode.getText(node.callee)}()' inside '${fileName}'`,
          `Add a constructor parameter typed as '${contract ?? 'its contract'}' and wire it in '${moduleFile}'`,
        );
      },
      'Program > VariableDeclaration, Program > ExportNamedDeclaration > VariableDeclaration'(
        node: TSESTree.VariableDeclaration,
      ): void {
        if (node.kind === 'let' || node.kind === 'var') {
          report(
            node,
            `Module-level '${node.kind}' in '${fileName}'`,
            'Keep state in the instance or behind a port; module-level state is shared by all instances',
          );
        }
      },
    };
  },
});
