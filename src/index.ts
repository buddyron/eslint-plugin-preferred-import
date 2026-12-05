import { TSESLint } from '@typescript-eslint/utils'

import jsImports from './rules/js-imports'
import tsImports from './rules/ts-imports'

const { name, version } = require('../package.json') as { name: string; version: string }

// ts-imports reads tsconfig.json through type information, so it only runs where the TypeScript parser does.
// js-imports needs the project's aliases in its options, so a shared config cannot turn it on.
const recommendedRules: TSESLint.Linter.RulesRecord = {
  'preferred-import/ts-imports': 'error',
}

const plugin = {
  meta: { name, version },
  rules: {
    'ts-imports': tsImports,
    'js-imports': jsImports,
  },
  configs: {} as {
    recommended: TSESLint.FlatConfig.Config
    'recommended-legacy': TSESLint.ClassicConfig.Config
  },
}

// A flat config names the plugin object itself, so it is added once the object exists.
plugin.configs.recommended = {
  name: 'preferred-import/recommended',
  files: ['**/*.{ts,tsx,mts,cts}'],
  plugins: { 'preferred-import': plugin as unknown as TSESLint.FlatConfig.Plugin },
  rules: recommendedRules,
}
plugin.configs['recommended-legacy'] = {
  plugins: ['preferred-import'],
  overrides: [{ files: ['*.ts', '*.tsx', '*.mts', '*.cts'], rules: recommendedRules }],
}

export = plugin
