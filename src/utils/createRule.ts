import { ESLintUtils } from '@typescript-eslint/utils'

export const createRule = ESLintUtils.RuleCreator(
  (name) => `https://github.com/buddyron/eslint-plugin-preferred-import/blob/main/documents/${name}.md`,
)
