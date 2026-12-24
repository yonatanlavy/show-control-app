import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const source = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8').replaceAll('\r\n', '\n')
export const between = (text: string, start: string, end: string) => {
  const from = text.indexOf(start); const to = text.indexOf(end, from + 1)
  if (from < 0 || to < 0) throw new Error(`Native boundary changed: ${start}`)
  return text.slice(from, to)
}
/** Rows of a table that Kotlin and Swift are both held to. */
export const table = (name: string) => source(`tests/native/${name}`).split('\n').filter((line) => line.trim() && !line.startsWith('#')).map((line) => line.trim().split(/ +/))

/** `if a, let b, c(d, e)` has three conditions: a comma inside brackets separates arguments. */
const conditions = (text: string) => {
  const parts = ['']; let depth = 0
  for (const character of text) {
    if (character === '(') depth += 1
    if (character === ')') depth -= 1
    if (character === ',' && depth === 0) parts.push(''); else parts[parts.length - 1] += character
  }
  return parts.map((part) => `(${part.trim().replace(/^let (\w+)$/, '$1 != null')})`).join(' && ')
}

/**
 * Swift is not compiled in this repository. A policy made only of guards, comparisons and returns reads the same
 * in JavaScript, so its own text runs here. Anything else in the function makes this throw or fail its table.
 */
export function swiftPolicy(file: string, name: string, constants: Record<string, unknown> = {}) {
  const text = source(file); const start = text.indexOf(`func ${name}(`)
  if (start < 0) throw new Error(`No Swift policy ${name}`)
  const [signature = '', body = ''] = between(text.slice(start), `func ${name}(`, '\n}').split(/ -> [^{]+\{\n/)
  const names = [...signature.matchAll(/(\w+): [\w?.]+/g)].map(([, parameter]) => parameter!)
  const script = body.split('\n').filter((line) => !line.trim().startsWith('//')).map((line) => line
    .replace(/^(\s*)if (.+) \{ return (.+) \}$/, (_, indent: string, condition: string, value: string) => `${indent}if (${conditions(condition)}) return ${value};`)
    .replace(/^(\s*)let (\w+)(?:: \w+\??)? = /, '$1const $2 = ')
    .replace(/(\(|, )\w+: /g, '$1').replace(/return \.(\w+)/, "return '$1'").replace(/\bnil\b/g, 'null')).join('\n')
  const run = new Function(...Object.keys(constants), ...names, script)
  return (...values: unknown[]) => run(...Object.values(constants), ...values) as unknown
}
/** `let name: Double = 400` at the top of a policy file. */
export function swiftNumber(file: string, name: string): number {
  const found = new RegExp(`^let ${name}(?:: \\w+)? = ([\\d_.]+)$`, 'm').exec(source(file))?.[1]
  if (!found) throw new Error(`No Swift constant ${name}`)
  return Number(found.replaceAll('_', ''))
}
