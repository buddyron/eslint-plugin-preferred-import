import path from 'path'

import { createRule } from '../utils/createRule'
import {
  findMappingPath,
  getLintingFilePath,
  isRelativeImportPath,
  MappingPath,
  reportPreferredImport,
  toImportPath,
} from '../utils/path'

type Options = [
  {
    resolveAlias?: { [key in string]: string }
    ignoreCurrentDirectoryImport?: boolean
  },
]

type MessageIds = 'hasPreferredImport'

export default createRule<Options, MessageIds>({
  name: 'js-imports',
  meta: {
    docs: {
      description: 'Check for replaceable to absolute paths',
    },
    fixable: 'code',
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: {
          resolveAlias: {
            description: 'Alias for path',
            type: 'object',
            additionalProperties: { type: 'string' },
          },
          ignoreCurrentDirectoryImport: {
            description: 'Ignore lint for import of current folder reference (`./`)',
            type: 'boolean',
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      hasPreferredImport: `has preferred import '{{filePath}}'`,
    },
  },
  defaultOptions: [
    {
      resolveAlias: {},
      ignoreCurrentDirectoryImport: true,
    },
  ],
  create(context, [{ resolveAlias = {}, ignoreCurrentDirectoryImport }]) {
    // An alias ending in '$' matches only that exact path, as in webpack's resolve.alias.
    const mappingPaths: MappingPath[] = Object.entries(resolveAlias).map(([distPath, absoluteSrcPath]) => {
      const isExactMatch = distPath.endsWith('$')
      return {
        absoluteSrcPath,
        distPath: isExactMatch ? distPath.slice(0, -1) : distPath,
        isExactMatch,
      }
    })

    return {
      ImportDeclaration(node): void {
        const importPath = node.source.value

        if (!isRelativeImportPath(importPath)) {
          return
        }

        if (ignoreCurrentDirectoryImport && importPath.startsWith('./')) {
          return
        }

        const lintingDirectoryPath = path.dirname(getLintingFilePath(context))
        const absoluteImportPath = path.resolve(lintingDirectoryPath, importPath)

        const mappingPath = findMappingPath(mappingPaths, absoluteImportPath)
        if (!mappingPath) {
          return
        }

        const rest = toImportPath(absoluteImportPath.slice(mappingPath.absoluteSrcPath.length))
        reportPreferredImport(context, 'hasPreferredImport', node, `${mappingPath.distPath}${rest}`)
      },
    }
  },
})
