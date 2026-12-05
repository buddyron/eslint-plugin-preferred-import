import { TSESLint } from '@typescript-eslint/utils'

// Runs `rule` with `options` in every test case, so a test file states its options once.
export const getOptionsInjectedRule = <MessageIds extends string, Options extends readonly unknown[]>(
  rule: TSESLint.RuleModule<MessageIds, Options>,
  options: Options,
): TSESLint.RuleModule<MessageIds, Options> => ({
  ...rule,
  create: (context) => {
    const injectedContext = { ...context, options }

    // Keep the context's prototype, where ESLint puts filename, sourceCode and the rest
    Object.setPrototypeOf(injectedContext, Object.getPrototypeOf(context))

    return rule.create(injectedContext)
  },
})
