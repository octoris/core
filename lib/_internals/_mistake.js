// Where Octoris itself lives, to tell its lines in a stack trace from the ones of an app
const ownFolder = new URL('..', import.meta.url).href

/**
 * Checks if a line of a stack trace is from Octoris, Node.js or the language itself
 * @private
 * @sig isInternal : String -> Boolean
 */
function isInternal (line) {
  return line.includes(ownFolder) || line.includes('node:') || line.endsWith('(<anonymous>)')
}

/**
 * Makes the stack trace start at the code of the developer, that is where the mistake is.
 * It is left alone when none of their code is in there.
 * @private
 * @sig startAtCaller : TypeError -> TypeError
 */
function startAtCaller (error) {
  const title = `${error.name}: ${error.message}\n`

  // Tools can change what a stack looks like
  if (typeof error.stack === 'string' && error.stack.startsWith(title)) {
    const lines = error.stack.slice(title.length).split('\n')
    const caller = lines.findIndex(line => !isInternal(line))

    error.stack = title + lines.slice(Math.max(caller, 0)).join('\n')
  }

  return error
}

/**
 * Makes an error that helps a developer fix a mistake, inspired by the Elm compiler.
 * It says what is wrong, shows an example that works, and can give a hint.
 * Supports a code that can be searched
 * @private
 * @sig _mistake : { code : String, problem : String, example : String, hint : String | undefined } -> TypeError
 * @param {{ code: string, problem: string, example: string, hint?: string }} mistake
 * @returns {TypeError & { code: string }}
 */
export function _mistake ({ code, problem, example, hint }) {
  const indented = example.split('\n').map(line => `    ${line}`).join('\n')
  const parts = [problem, 'Try something like this:', indented]

  const error = new TypeError((hint ? [...parts, `Hint: ${hint}`] : parts).join('\n\n') + '\n')

  return Object.assign(startAtCaller(error), { code })
}
