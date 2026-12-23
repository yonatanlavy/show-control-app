import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourcePath = path.join(root, 'src', 'design', 'tokens.json')
const outputPath = path.join(root, 'src', 'design', 'tokens.native.ts')
const guidePath = path.join(root, 'DESIGN.md')
const source = JSON.parse(await readFile(sourcePath, 'utf8'))

const value = (token) => {
  const raw = token.$value
  return raw && typeof raw === 'object' && 'value' in raw ? raw.value : raw
}

const key = (name) => (/^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name))
const rename = (name) => ({ '2xs': 'xxs', '2xl': 'xxl', '3xl': 'xxxl' })[name] ?? name
const literal = (token, section) => {
  const raw = value(token)
  if (section === 'weight') return JSON.stringify(String(raw))
  return typeof raw === 'string' ? JSON.stringify(raw) : String(raw)
}
const objectLine = (record, section) => Object.entries(record)
  .map(([name, token]) => `${key(rename(name))}: ${literal(token, section)}`)
  .join(', ')

const color = Object.entries(source.color)
  .map(([name, token]) => `  ${key(name)}: ${literal(token)},`)
  .join('\n')
const space = Object.entries(source.space)
  .map(([name, token]) => `  ${key(rename(name))}: ${literal(token)},`)
  .join('\n')
const size = Object.entries(source.size)
  .map(([name, token]) => `  ${key(name)}: ${literal(token)},`)
  .join('\n')

const generated = `/** Generated from tokens.json. DESIGN.md says how to use each value; do not add feature-level values here. */

export const color = {
${color}
} as const

export const space = {
${space}
} as const

export const size = {
${size}
} as const

export const radius = { ${objectLine(source.radius)} } as const

export const font = {
  family: { ${objectLine(source.font.family)} },
  size: { ${objectLine(source.font.size)} },
  lineHeight: { ${objectLine(source.font.lineHeight)} },
  scale: { ${objectLine(source.font.scale)} },
  tracking: { ${objectLine(source.font.tracking)} },
  weight: { ${objectLine(source.font.weight, 'weight')} },
} as const

export const motion = { ${objectLine(source.motion)} } as const
export const opacity = { ${objectLine(source.opacity)} } as const
export const press = { ${objectLine(source.press)} } as const

export const tokens = { color, space, size, radius, font, motion, opacity, press } as const
export type Tokens = typeof tokens
`

// DESIGN.md quotes the values it explains. Its tables are written from the same source, so the guide cannot drift from the app.
const use = (token) => token.$description ?? ''
const table = (head, body) => [head, head.map(() => '---'), ...body].map((cells) => `| ${cells.join(' | ')} |`).join('\n')
const themed = (theme, name) => {
  const suffix = { surfaceRaised: 'Raised', surfacePressed: 'Pressed' }[name] ?? name[0].toUpperCase() + name.slice(1)
  return source.color[theme + suffix]
}
const listed = (record) => Object.entries(record).filter(([, token]) => use(token)).map(([name, token]) => [`\`${rename(name)}\``, String(value(token)), use(token)])
const roles = Object.entries(source.color).filter(([, token]) => use(token))
const blocks = {
  color: table(['Role', 'Dark Blue', 'Purple Night', 'Cobra', 'Use it for'], roles.map(([name, token]) => {
    const own = [themed('purple', name), themed('cobra', name)].map((other) => other ? `\`${value(other)}\`` : 'same')
    return [`\`${name}\``, `\`${value(token)}\``, ...own, use(token)]
  })),
  type: table(['Tone', 'Size / line', 'Latin tracking', 'Use it for'], Object.entries(source.font.size).map(([name, token]) => [`\`${name}\``, `${value(token)} / ${value(source.font.lineHeight[name])}`, String(source.font.tracking[name] ? value(source.font.tracking[name]) : 0), use(token)])),
  space: table(['Token', 'dp', 'Use it for'], listed(source.space)),
  size: table(['Token', 'dp', 'Use it for'], listed(source.size)),
  radius: table(['Token', 'dp', 'Use it for'], listed(source.radius)),
  motion: table(['Token', 'ms', 'Use it for'], listed(source.motion)),
}
const guide = (await readFile(guidePath, 'utf8')).replaceAll('\r\n', '\n')
const nextGuide = Object.entries(blocks).reduce((text, [name, block]) => {
  const pattern = new RegExp(`(<!-- tokens:${name} -->\n)[\\s\\S]*?(<!-- /tokens:${name} -->)`)
  if (!pattern.test(text)) throw new Error(`DESIGN.md has no tokens:${name} block`)
  return text.replace(pattern, (_, open, close) => `${open}${block}\n${close}`)
}, guide)

if (process.argv.includes('--check')) {
  const current = await readFile(outputPath, 'utf8')
  if (current.replaceAll('\r\n', '\n') !== generated) {
    console.error('tokens.native.ts is stale. Run pnpm generate:tokens.')
    process.exitCode = 1
  }
  if (nextGuide !== guide) {
    console.error('The token tables in DESIGN.md are stale. Run pnpm generate:tokens.')
    process.exitCode = 1
  }
} else {
  await writeFile(outputPath, generated, 'utf8')
  await writeFile(guidePath, nextGuide, 'utf8')
  console.log('Generated src/design/tokens.native.ts and the token tables in DESIGN.md')
}
