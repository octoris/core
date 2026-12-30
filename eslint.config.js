import neostandard from 'neostandard'

export default [
  // Generated files, on its own so that it counts for every rule below
  { ignores: ['coverage/**', 'site/**', 'types/**'] },
  ...neostandard(),
  {
    rules: {
      // Named functions use the function keyword, arrows are for callbacks
      'func-style': ['error', 'declaration'],
      // Define things before they are used
      'no-use-before-define': ['error', { functions: true, classes: true, variables: true }]
    }
  }
]
