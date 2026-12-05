import path from 'path'

import { TSESLint, TSESTree } from '@typescript-eslint/utils'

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

// Reports an import whose source is not `preferredPath`, with a fix that rewrites it in the same quotes.
export const reportPreferredImport = <MessageId extends string>(
  context: Readonly<TSESLint.RuleContext<MessageId, unknown[]>>,
  messageId: MessageId,
  node: TSESTree.ImportDeclaration,
  preferredPath: string,
) => {
  const { source } = node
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
