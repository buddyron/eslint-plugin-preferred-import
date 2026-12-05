import path from 'path'

import { Linter } from 'eslint'

import plugin from '../src'

// Runs the plugin through ESLint's own Linter with a flat config, the way a project on ESLint 9 or 10 loads it.
describe('plugin', () => {
  // Flat config matches files under the working directory only, so the linted file lives under it.
  const root = path.resolve('src')
  const linter = new Linter({ configType: 'flat' })
  const configWith = (options: object): Linter.Config[] => [
    {
      files: ['**/*.ts'],
      languageOptions: { parser: require('@typescript-eslint/parser') },
      plugins: { 'preferred-import': plugin as never },
      rules: { 'preferred-import/js-imports': ['error', options] },
    },
  ]
  const filename = path.join(root, 'feature', 'main.ts')

  it('names itself for the config cache', () => {
    expect(plugin.meta.name).toBe('eslint-plugin-preferred-import')
    expect(plugin.meta.version).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('rewrites a parent import to its alias', () => {
    const code = "import { one } from '../util/one'\n"
    const { output } = linter.verifyAndFix(code, configWith({ resolveAlias: { '@src': root } }), filename)
    expect(output).toBe("import { one } from '@src/util/one'\n")
  })

  it('leaves a current directory import alone when the option is left out', () => {
    const code = "import { one } from './one'\n"
    const messages = linter.verify(code, configWith({ resolveAlias: { '@src': root } }), filename)
    expect(messages).toEqual([])
  })
})
