import jsImports from './rules/js-imports'
import tsImports from './rules/ts-imports'

const { name, version } = require('../package.json') as { name: string; version: string }

export = {
  meta: { name, version },
  rules: {
    'ts-imports': tsImports,
    'js-imports': jsImports,
  },
}
