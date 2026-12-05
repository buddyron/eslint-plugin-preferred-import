import path from 'path'

import { RuleTester } from '@typescript-eslint/rule-tester'

import jsImports from '../src/rules/js-imports'
import tsImports from '../src/rules/ts-imports'

const fixture = path.join(__dirname, 'package-imports')
const filename = path.join(fixture, 'src', 'feature', 'main.ts')
const options: [{ usePackageImports: boolean }] = [{ usePackageImports: true }]

const jsTester = new RuleTester({ languageOptions: { parser: require('@typescript-eslint/parser') } })
const tsTester = new RuleTester({
  languageOptions: {
    parser: require('@typescript-eslint/parser'),
    parserOptions: { projectService: true, tsconfigRootDir: fixture },
  },
})

// [the import as written, what it becomes] in src/feature/main.ts of the fixture package
const rewrites: [string, string][] = [
  ['../util/one', '#src/util/one'],
  ['../../src/util/one', '#src/util/one'],
  ['../util/one.ts', '#src/util/one.ts'],
  ['../../lib/a.js', '#lib/a.js'],
  // An exact key wins over a pattern that also names the file
  ['../config', '#config'],
  ['../config.ts', '#config'],
  ['../config.js', '#config'],
  ['../../lib/settings', '#src/settings'],
  ['../../elsewhere/x', '#src/elsewhere/x'],
  // Conditions that all name one file count; `#utils` names two (types and default), so `#src/*` is used
  ['../same', '#same'],
  ['../utils', '#src/utils'],
  ['../utils/index.js', '#src/utils/index.js'],
  // Of a fallback array, the first path is the one Node.js takes
  ['../../dist/x', '#dist/x'],
  ['../../dist/utils/index.js', '#dist/utils/index.js'],
]

// Relative imports that no subpath import names
const kept = [
  // `#lib/*.js` names only paths that end in .js
  '../../lib/a',
  // A pattern key with a plain target is not a pattern
  '../../mismatch/file.ts',
  // Keys that do not start with '#', exclusions (null) and package targets name no file here
  '../../other/not-hash',
  '../../hidden/x',
  '../../some-package',
  '../../src',
  '../../outside/x',
  // `#src/*` would name these, but Node.js resolves the specifier through a more specific key:
  // `#src/settings` (lib/settings.ts), `#src/elsewhere/*` (./elsewhere) and the excluded `#src/hidden/*`
  '../settings',
  '../elsewhere/x',
  '../hidden/x',
  // A later fallback entry, or a path only some conditions name, depends on who resolves it
  '../../fallback/y',
  '../../node/x',
  // A current directory import is ignored by default
  './two',
]

jsTester.run('js-imports - package.json imports', jsImports, {
  valid: [
    ...kept.map((importPath) => ({ code: `import x from '${importPath}'`, filename, options })),
    // Off unless asked for
    { code: "import x from '../util/one'", filename },
    { code: "import x from '../util/one'", filename, options: [{ usePackageImports: false }] },
    // The nearest package.json counts, even one without imports
    {
      code: "import x from '../../src/util/one'",
      filename: path.join(fixture, 'no-imports', 'src', 'main.ts'),
      options,
    },
  ],
  invalid: [
    ...rewrites.map(([from, to]) => ({
      code: `import x from '${from}'`,
      output: `import x from '${to}'`,
      errors: [{ messageId: 'hasPreferredImport' as const, data: { filePath: to } }],
      filename,
      options,
    })),
    {
      code: "import x from './two'",
      output: "import x from '#src/feature/two'",
      errors: [{ messageId: 'hasPreferredImport' as const }],
      filename,
      options: [{ usePackageImports: true, ignoreCurrentDirectoryImport: false }],
    },
    {
      // An alias in the options comes first
      code: "import x from '../util/one'",
      output: "import x from '@app/util/one'",
      errors: [{ messageId: 'hasPreferredImport' as const }],
      filename,
      options: [{ usePackageImports: true, resolveAlias: { '@app': path.join(fixture, 'src') } }],
    },
    {
      code: "jest.mock('../util/one')",
      output: "jest.mock('#src/util/one')",
      errors: [{ messageId: 'hasPreferredImport' as const }],
      filename,
      options,
    },
  ],
})

tsTester.run('ts-imports - package.json imports', tsImports, {
  valid: [
    { code: "import { one } from '../util/one'", filename },
    { code: "import { one } from '#src/util/one'", filename, options },
    // A bare specifier is never read as a path in the package
    { code: "import { one } from 'src/util/one'", filename, options },
  ],
  invalid: [
    {
      code: "import { one } from '../util/one'",
      output: "import { one } from '#src/util/one'",
      errors: [{ messageId: 'hasTsPathsImport' as const, data: { filePath: '#src/util/one' } }],
      filename,
      options,
    },
    {
      code: "export { config } from '../config'",
      output: "export { config } from '#config'",
      errors: [{ messageId: 'hasTsPathsImport' as const, data: { filePath: '#config' } }],
      filename,
      options,
    },
  ],
})
