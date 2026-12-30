import neostandard from 'neostandard'

export default [
  ...neostandard({
    ignores: ['dist/**', 'coverage/**']
  }),
  {
    rules: {
      // Named functions use the function keyword, arrows are for callbacks
      'func-style': ['error', 'declaration'],
      // Define things before they are used
      'no-use-before-define': ['error', { functions: true, classes: true, variables: true }]
    }
  }
]
