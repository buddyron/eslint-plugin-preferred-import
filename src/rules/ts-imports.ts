import path from 'path'

import { ESLintUtils } from '@typescript-eslint/utils'

import { createRule } from '../utils/createRule'
import { findPackageImport } from '../utils/packageImports'
import {
  findMappingPath,
  getImportSourceListeners,
  getLintingFilePath,
  isRelativeImportPath,
  MappingPath,
  reportPreferredImport,
  toImportPath,
} from '../utils/path'

type Options = [
  {
    ignoreCurrentDirectoryImport?: boolean
    usePackageImports?: boolean
  },
]

type MessageIds = 'hasTsPathsImport'

const TARGET_PATH_POSTFIXES = ['.tsx', '.ts', '/index.tsx', '/index.ts', '.js', '/index.js']

export default createRule<Options, MessageIds>({
  name: 'ts-imports',
  meta: {
    docs: {
      description: 'Disallow replaceable imports defined in paths of tsconfig.json',
    },
    fixable: 'code',
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: {
          ignoreCurrentDirectoryImport: {
            description: 'Ignore lint for import of current folder reference (`./`)',
            type: 'boolean',
          },
          usePackageImports: {
            description: 'Also prefer the `#` subpath imports of the nearest package.json',
            type: 'boolean',
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      hasTsPathsImport: `has replaceable import '{{filePath}}'`,
    },
  },
  defaultOptions: [
    {
      ignoreCurrentDirectoryImport: true,
      usePackageImports: false,
    },
  ],
  create(context, [{ ignoreCurrentDirectoryImport, usePackageImports }]) {
    const { program } = ESLintUtils.getParserServices(context)

    const { paths = {}, baseUrl = program.getCurrentDirectory() } = program.getCompilerOptions()

    // `paths` of tsconfig.json, from the absolute path each entry points at to the short path that replaces it
    const mappingPaths: MappingPath[] = Object.entries(paths).flatMap(([distPath, srcPaths]) =>
      srcPaths.map((srcPath) => {
        if (srcPath.endsWith('/*') && distPath.endsWith('/*')) {
          // Applies to all files in that folder
          return {
            absoluteSrcPath: path.resolve(baseUrl, srcPath.slice(0, -1)),
            distPath: distPath.slice(0, -1),
            isExactMatch: false,
          }
        }
        // Applies only to this file
        return { absoluteSrcPath: path.resolve(baseUrl, srcPath), distPath, isExactMatch: true }
      }),
    )

    // A path that resolves to a library's file is the library's own import, never replaced.
    const isLibraryPath = (absolutePath: string) =>
      TARGET_PATH_POSTFIXES.some((postfix) => {
        const sourceFile = program.getSourceFile(`${absolutePath}${postfix}`)
        return (
          !!sourceFile &&
          (program.isSourceFileDefaultLibrary(sourceFile) || program.isSourceFileFromExternalLibrary(sourceFile))
        )
      })

    return getImportSourceListeners((node, source) => {
      const importFilePath = source.value

      if (ignoreCurrentDirectoryImport && importFilePath.startsWith('./')) {
        return
      }

      const directoryPath = path.dirname(getLintingFilePath(context))
      const isRelative = isRelativeImportPath(importFilePath)
      const absoluteImportFilePath = path.resolve(isRelative ? directoryPath : baseUrl, importFilePath)

      if (isLibraryPath(absoluteImportFilePath)) {
        return
      }

      const mappingPath = findMappingPath(mappingPaths, absoluteImportFilePath)
      const preferredPath = mappingPath
        ? mappingPath.isExactMatch
          ? mappingPath.distPath
          : path.posix.join(
              mappingPath.distPath,
              toImportPath(absoluteImportFilePath.slice(mappingPath.absoluteSrcPath.length)),
            )
        : usePackageImports && isRelative
          ? findPackageImport(directoryPath, absoluteImportFilePath)
          : null
      if (preferredPath !== null) {
        reportPreferredImport(context, 'hasTsPathsImport', node, source, preferredPath)
      }
    })
  },
})
