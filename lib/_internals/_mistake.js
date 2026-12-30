/**
 * Makes an error that helps a developer fix a mistake, inspired by the Elm compiler.
 * It says what is wrong, shows an example that works, and can give a hint.
 * @private
 * @sig _mistake : { problem : String, example : String, hint : String | undefined } -> TypeError
 */
export function _mistake ({ problem, example, hint }) {
  const code = example.split('\n').map(line => `    ${line}`).join('\n')
  const parts = [problem, 'Try something like this:', code]

  return new TypeError((hint ? [...parts, `Hint: ${hint}`] : parts).join('\n\n') + '\n')
}
