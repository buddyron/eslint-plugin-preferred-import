import path from 'path'

import { Linter } from 'eslint'

import plugin from '../src'

// The plugin as ESLint 8.57, 9 and 10 load it: each version's own package, the shipped configs, autofix on.
const parser = require('@typescript-eslint/parser')
const { ESLint: ESLintV8 } = require('eslint-v8')
const { Linter: LinterV9 } = require('eslint-v9')

// Flat config matches files under the working directory only, so the linted files live under it.
const simpleProject = path.resolve(__dirname, 'simple')
const tsFile = path.join(simpleProject, 'main.ts')
const srcRoot = path.resolve('src')
const jsFile = path.join(srcRoot, 'feature', 'main.ts')
const jsImportsOptions = { resolveAlias: { '@src': srcRoot } }
const typedLanguageOptions = { parser, parserOptions: { projectService: true, tsconfigRootDir: simpleProject } }

describe('plugin', () => {
  it('names itself for the config cache', () => {
    expect(plugin.meta.name).toBe('eslint-plugin-preferred-import')
    expect(plugin.meta.version).toBe(require('../package.json').version)
  })

  it('turns ts-imports on for TypeScript files in both shipped configs', () => {
    const { recommended } = plugin.configs
    const legacy = plugin.configs['recommended-legacy']
    expect(recommended.rules).toEqual({ 'preferred-import/ts-imports': 'error' })
    expect(recommended.files).toEqual(['**/*.{ts,tsx,mts,cts}'])
    expect(recommended.plugins?.['preferred-import']).toBe(plugin)
    expect(legacy.plugins).toEqual(['preferred-import'])
    expect(legacy.overrides).toEqual([
      { files: ['*.ts', '*.tsx', '*.mts', '*.cts'], rules: { 'preferred-import/ts-imports': 'error' } },
    ])
  })

  describe.each([
    ['ESLint 10', Linter],
    ['ESLint 9', LinterV9],
  ])('%s', (_, LinterClass) => {
    const linter = new LinterClass({ configType: 'flat' })

    it('the recommended config rewrites an import to its tsconfig path', () => {
      const config = [{ files: ['**/*.ts'], languageOptions: typedLanguageOptions }, plugin.configs.recommended]
      const { output } = linter.verifyAndFix("import { Bar } from 'share/bar'\n", config, tsFile)
      expect(output).toBe("import { Bar } from '@share/bar'\n")
    })

    it('js-imports rewrites a parent import to its alias and leaves a current directory import alone', () => {
      const config = [
        {
          files: ['**/*.ts'],
          languageOptions: { parser },
          plugins: { 'preferred-import': plugin },
          rules: { 'preferred-import/js-imports': ['error', jsImportsOptions] },
        },
      ]
      const code = "import { one } from '../util/one'\nimport { two } from './two'\n"
      const { output, messages } = linter.verifyAndFix(code, config, jsFile)
      expect(output).toBe("import { one } from '@src/util/one'\nimport { two } from './two'\n")
      expect(messages).toEqual([])
    })
  })

  describe('ESLint 8.57', () => {
    const lint = async (code: string, filePath: string, overrideConfig: object) => {
      const eslint = new ESLintV8({
        cwd: path.resolve('.'),
        useEslintrc: false,
        fix: true,
        plugins: { 'preferred-import': plugin },
        overrideConfig: { parser: require.resolve('@typescript-eslint/parser'), ...overrideConfig },
      })
      const [result] = await eslint.lintText(code, { filePath })
      return result
    }

    it('the recommended-legacy config rewrites an import to its tsconfig path', async () => {
      const result = await lint("import { Bar } from 'share/bar'\n", tsFile, {
        ...plugin.configs['recommended-legacy'],
        parserOptions: typedLanguageOptions.parserOptions,
      })
      expect(result.messages).toEqual([])
      expect(result.output).toBe("import { Bar } from '@share/bar'\n")
    })

    it('js-imports rewrites a parent import to its alias', async () => {
      const result = await lint("import { one } from '../util/one'\n", jsFile, {
        plugins: ['preferred-import'],
        rules: { 'preferred-import/js-imports': ['error', jsImportsOptions] },
      })
      expect(result.output).toBe("import { one } from '@src/util/one'\n")
    })
  })
})
