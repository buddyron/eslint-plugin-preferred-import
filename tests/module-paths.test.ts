import path from 'path'

import { RuleTester } from '@typescript-eslint/rule-tester'

import rule from '../src/rules/js-imports'

const ruleTester = new RuleTester({ languageOptions: { parser: require('@typescript-eslint/parser') } })

const srcRoot = path.resolve('src')
const filename = path.join(srcRoot, 'feature', 'main.ts')
const options: [{ resolveAlias: Record<string, string> }] = [{ resolveAlias: { '@src': srcRoot } }]
const errors = (filePath = '@src/util/one') => [{ messageId: 'hasPreferredImport' as const, data: { filePath } }]

// Each way a file names another module, rewritten from '../util/one' to '@src/util/one'
const rewrites = [
  "import { one } from '../util/one'",
  "import type { One } from '../util/one'",
  "import '../util/one'",
  "export { one } from '../util/one'",
  "export type { One } from '../util/one'",
  "export * from '../util/one'",
  "export * as one from '../util/one'",
  "const one = import('../util/one')",
  "const one = require('../util/one')",
  "const one = require.resolve('../util/one')",
  "import one = require('../util/one')",
  "type One = typeof import('../util/one')",
  "jest.mock('../util/one', () => ({}))",
  "jest.doMock('../util/one')",
  "jest.unmock('../util/one')",
  "jest.dontMock('../util/one')",
  "jest.requireActual('../util/one')",
  "jest.requireMock('../util/one')",
  "jest.createMockFromModule('../util/one')",
  "jest.setMock('../util/one', {})",
  "vi.mock('../util/one')",
  "vi.doMock('../util/one')",
  "vi.unmock('../util/one')",
  "vi.doUnmock('../util/one')",
  "vi.importActual('../util/one')",
  "vi.importMock('../util/one')",
]

ruleTester.run('js-imports - every module path', rule, {
  valid: [
    'export const one = 1',
    'export { one }',
    'const one = require(name)',
    'const one = require(`../util/one`)',
    "const one = import('../util/' + name)",
    "const one = foo.require('../util/one')",
    "jest['mock']('../util/one')",
    "jest[mock]('../util/one')",
    'const one = require(1)',
    'const one = import(null)',
    "jest.fn('../util/one')",
    "const one = notRequire('../util/one')",
    "const one = new require('../util/one')",
    "const path = '../util/one'",
    "import { one } from '@src/util/one'",
    "import { one } from 'lodash'",
    "const one = require('@src/util/one')",
  ].map((code) => ({ code, filename, options })),
  invalid: [
    ...rewrites.map((code) => ({
      code,
      output: code.replace("'../util/one'", "'@src/util/one'"),
      errors: errors(),
      filename,
      options,
    })),
    {
      code: 'const one = require("../util/one")',
      output: 'const one = require("@src/util/one")',
      errors: errors(),
      filename,
      options,
    },
    {
      code: "jest.mock('../util/one')\nconst one = require('../util/two')",
      output: "jest.mock('@src/util/one')\nconst one = require('@src/util/two')",
      errors: [...errors(), ...errors('@src/util/two')],
      filename,
      options,
    },
  ],
})
