import path from 'path'

import { AST_NODE_TYPES, TSESLint, TSESTree } from '@typescript-eslint/utils'

export type MappingPath = {
  absoluteSrcPath: string
  distPath: string
  isExactMatch: boolean
}

// The absolute path of the file being linted.
export const getLintingFilePath = (context: { filename: string }) => path.resolve(context.filename)

// An import specifier separates its parts with '/' on every OS, so it is not split on path.sep.
export const isRelativeImportPath = (importPath: string) =>
  importPath.split('/').some((subPath) => subPath === '.' || subPath === '..')

// A file-system path written as an import specifier, with '/' separators.
export const toImportPath = (filePath: string) => filePath.split(path.sep).join('/')

export const findMappingPath = (mappingPaths: MappingPath[], absoluteImportPath: string) => {
  const importPath = absoluteImportPath.toLowerCase()
  return mappingPaths.find(({ absoluteSrcPath, isExactMatch }) =>
    isExactMatch ? importPath === absoluteSrcPath.toLowerCase() : importPath.startsWith(absoluteSrcPath.toLowerCase()),
  )
}

// Calls whose first argument is a module path, as in `require('../a')` or `jest.mock('../a')`.
const MODULE_PATH_CALLS = new Set([
  'require',
  'require.resolve',
  'jest.createMockFromModule',
  'jest.doMock',
  'jest.dontMock',
  'jest.mock',
  'jest.requireActual',
  'jest.requireMock',
  'jest.setMock',
  'jest.unmock',
  'vi.doMock',
  'vi.doUnmock',
  'vi.importActual',
  'vi.importMock',
  'vi.mock',
  'vi.unmock',
])

const getCalleeName = (callee: TSESTree.Expression) => {
  if (callee.type === AST_NODE_TYPES.Identifier) {
    return callee.name
  }
  if (
    callee.type === AST_NODE_TYPES.MemberExpression &&
    !callee.computed &&
    callee.object.type === AST_NODE_TYPES.Identifier &&
    callee.property.type === AST_NODE_TYPES.Identifier
  ) {
    return `${callee.object.name}.${callee.property.name}`
  }
  return null
}

/**
 * Listeners that call `check` with every module path written as a string in the file, and the node it belongs to:
 * import and export declarations, `import()`, `import x = require()`, `import('...')` types,
 * `require()` and the module calls of Jest and Vitest.
 */
export const getImportSourceListeners = (
  check: (node: TSESTree.Node, source: TSESTree.StringLiteral) => void,
): TSESLint.RuleListener => {
  const checkSource = (node: TSESTree.Node, source: TSESTree.Node | null | undefined) => {
    if (source?.type === AST_NODE_TYPES.Literal && typeof source.value === 'string') {
      check(node, source as TSESTree.StringLiteral)
    }
  }

  return {
    ImportDeclaration: (node) => checkSource(node, node.source),
    ExportNamedDeclaration: (node) => checkSource(node, node.source),
    ExportAllDeclaration: (node) => checkSource(node, node.source),
    ImportExpression: (node) => checkSource(node, node.source),
    TSImportEqualsDeclaration: (node) => {
      if (node.moduleReference.type === AST_NODE_TYPES.TSExternalModuleReference) {
        checkSource(node, node.moduleReference.expression)
      }
    },
    TSImportType: (node) => {
      if (node.argument.type === AST_NODE_TYPES.TSLiteralType) {
        checkSource(node, node.argument.literal)
      }
    },
    CallExpression: (node) => {
      const name = node.callee.type === AST_NODE_TYPES.Super ? null : getCalleeName(node.callee)
      if (name !== null && MODULE_PATH_CALLS.has(name)) {
        checkSource(node, node.arguments[0])
      }
    },
  }
}

// Reports a module path that is not `preferredPath`, with a fix that rewrites it in the same quotes.
export const reportPreferredImport = <MessageId extends string>(
  context: Readonly<TSESLint.RuleContext<MessageId, unknown[]>>,
  messageId: MessageId,
  node: TSESTree.Node,
  source: TSESTree.StringLiteral,
  preferredPath: string,
) => {
  if (preferredPath === source.value) {
    return
  }

  const quote = source.raw[0]
  context.report({
    node,
    messageId,
    data: { filePath: preferredPath },
    fix: (fixer) => fixer.replaceText(source, `${quote}${preferredPath}${quote}`),
  })
}
