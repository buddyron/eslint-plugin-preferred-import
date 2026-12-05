import path from 'path'

import { RuleTester } from '@typescript-eslint/rule-tester'

import rule from '../../src/rules/ts-imports'

const ruleTester = new RuleTester({
  languageOptions: {
    parser: require('@typescript-eslint/parser'),
    parserOptions: { projectService: true, tsconfigRootDir: __dirname },
  },
})

const filename = path.join(__dirname, 'main.ts')
const options: [{ ignoreCurrentDirectoryImport: boolean }] = [{ ignoreCurrentDirectoryImport: false }]
const error = (filePath: string) => [{ messageId: 'hasTsPathsImport' as const, data: { filePath } }]

ruleTester.run('ts-imports - every module path', rule, {
  valid: [
    "export { Foo } from '@share/foo'",
    'export const one = 1',
    "const lodash = require('lodash')",
    "jest.mock('@standalone')",
  ].map((code) => ({ code, filename, options })),
  invalid: [
    ["export { Bar } from 'share/bar'", "export { Bar } from '@share/bar'", '@share/bar'],
    ["export * from './standalone'", "export * from '@standalone'", '@standalone'],
    ["const s = import('./standalone')", "const s = import('@standalone')", '@standalone'],
    ["const s = require('./standalone')", "const s = require('@standalone')", '@standalone'],
    ["jest.mock('./share/bar')", "jest.mock('@share/bar')", '@share/bar'],
    ["vi.mock('./share/bar')", "vi.mock('@share/bar')", '@share/bar'],
    ["type S = typeof import('./standalone')", "type S = typeof import('@standalone')", '@standalone'],
    ["import s = require('./standalone')", "import s = require('@standalone')", '@standalone'],
  ].map(([code, output, filePath]) => ({ code, output, errors: error(filePath), filename, options })),
})
