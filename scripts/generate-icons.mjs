/**
 * Renders the source-owned icon art to template PNGs (alpha only, tinted at runtime)
 * and the provisional app icon. No dependencies: shapes are flattened and covered
 * with an exact distance function, so output is identical on every machine.
 * `--check` verifies the committed files without writing.
 */
import { Buffer } from 'node:buffer'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync, inflateSync } from 'node:zlib'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const check = process.argv.includes('--check')
const source = JSON.parse(readFileSync(join(root, 'assets/icons/icons.json'), 'utf8'))
// The app icon has its own inks, so a change to the app's palette never repaints what is on the home screen.
const ink = (name) => [1, 3, 5].map((at) => Number.parseInt(source.brand[name].slice(at, at + 2), 16))

const crcTable = Array.from({ length: 256 }, (_, index) => { let value = index; for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1; return value >>> 0 })
const crc = (bytes) => { let value = 0xffffffff; for (const byte of bytes) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8); return (value ^ 0xffffffff) >>> 0 }
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]); const out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4); return out }
function rows(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) raw.set(pixel(x + 0.5, y + 0.5).map((part) => Math.round(part)), y * (size * 4 + 1) + 1 + x * 4)
  return raw
}
function png(size, raw) {
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}
// Compare pixels, not compressed bytes: zlib output can differ between Node versions.
const pixelsOf = (file) => { const parts = []; for (let at = 8; at < file.length;) { const length = file.readUInt32BE(at); if (file.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + length)); at += length + 12 } return inflateSync(Buffer.concat(parts)) }

function arc([x1, y1], rx, ry, large, sweep, [x2, y2]) {
  const dx = (x1 - x2) / 2; const dy = (y1 - y2) / 2
  const scale = Math.max(1, Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry))); const a = rx * scale; const b = ry * scale
  const factor = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (a * a * b * b - a * a * dy * dy - b * b * dx * dx) / (a * a * dy * dy + b * b * dx * dx)))
  const cx = factor * a * dy / b; const cy = -factor * b * dx / a
  const start = Math.atan2((dy - cy) / b, (dx - cx) / a); let turn = Math.atan2((-dy - cy) / b, (-dx - cx) / a) - start
  if (sweep && turn < 0) turn += 2 * Math.PI; if (!sweep && turn > 0) turn -= 2 * Math.PI
  const steps = Math.max(4, Math.ceil(Math.abs(turn) * 12))
  return Array.from({ length: steps }, (_, index) => { const angle = start + turn * (index + 1) / steps; return [cx + (x1 + x2) / 2 + a * Math.cos(angle), cy + (y1 + y2) / 2 + b * Math.sin(angle)] })
}
const arity = { M: 2, L: 2, H: 1, V: 1, C: 6, A: 7, Z: 0 }
function flatten(path) {
  const parts = path.match(/[a-zA-Z]|-?\d*\.?\d+/g); const points = []; let at = 0; let command = 'M'; let here = [0, 0]
  while (at < parts.length) {
    if (/[a-zA-Z]/.test(parts[at])) command = parts[at++]
    const kind = command.toUpperCase(); if (!(kind in arity)) throw new Error(`Unsupported path command ${command}`)
    if (kind === 'Z') { points.push(points[0]); continue }
    const value = parts.slice(at, at += arity[kind]).map(Number); const [ox, oy] = command === kind ? [0, 0] : here
    if (kind === 'H') points.push([value[0] + ox, here[1]])
    else if (kind === 'V') points.push([here[0], value[0] + oy])
    else if (kind === 'A') points.push(...arc(here, value[0], value[1], value[3], value[4], [value[5] + ox, value[6] + oy]))
    else if (kind === 'C') { const [a, b, c, d, e, f] = value.map((part, index) => part + (index % 2 ? oy : ox)); const [x, y] = here; for (let step = 1; step <= 16; step += 1) { const t = step / 16; const u = 1 - t; points.push([u ** 3 * x + 3 * u * u * t * a + 3 * u * t * t * c + t ** 3 * e, u ** 3 * y + 3 * u * u * t * b + 3 * u * t * t * d + t ** 3 * f]) } }
    else points.push([value[0] + ox, value[1] + oy])
    here = points.at(-1)
  }
  return points
}
function distance(points, x, y) {
  let best = Infinity
  for (let index = 1; index < points.length; index += 1) { const [ax, ay] = points[index - 1]; const dx = points[index][0] - ax; const dy = points[index][1] - ay; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy)) }
  return best
}
function inside(points, x, y) { let result = false; for (let index = 1; index < points.length; index += 1) { const [ax, ay] = points[index - 1]; const [bx, by] = points[index]; if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) result = !result } return result }
const coverage = (signed, scale) => Math.max(0, Math.min(1, 0.5 - signed * scale))

const files = new Map()
for (const [name, art] of Object.entries(source.icons)) {
  const fills = (art.fill ?? []).map(flatten); const strokes = (art.stroke ?? []).map(flatten)
  for (const density of [1, 2, 3, 4]) {
    const size = source.grid * density
    files.set(`assets/icons/${name}${density === 1 ? '' : `@${density}x`}.png`, { size, raw: rows(size, (px, py) => {
      const x = px / density; const y = py / density; let alpha = 0
      for (const points of fills) alpha = Math.max(alpha, coverage(inside(points, x, y) ? -distance(points, x, y) : distance(points, x, y), density))
      for (const points of strokes) alpha = Math.max(alpha, coverage(distance(points, x, y) - source.strokeWidth / 2, density))
      return [255, 255, 255, alpha * 255]
    }) })
  }
}

// The brand mark is the three-bar level mark used in the app masthead.
const mix = (from, to, amount) => from.map((part, index) => part + (to[index] - part) * amount)
const bars = [[-0.19, 0.17], [0, 0.31], [0.19, 0.23]]
function brand(size, { background, scale = 1, monochrome = false }) {
  const top = ink('accentSurface'); const canvas = ink('canvas'); const accent = ink('accent'); const text = ink('text')
  return { size, raw: rows(size, (px, py) => {
    const x = px / size - 0.5; const y = py / size - 0.5
    const base = background ? mix(mix(canvas, top, 0.9), canvas, Math.min(1, Math.hypot(x * 0.9, y + 0.5) * 1.15)) : [255, 255, 255]
    let alpha = 0; let colour = accent
    bars.forEach(([offset, height], index) => { const reach = height * scale; const cover = coverage(Math.hypot(x - offset * scale, Math.max(0, Math.abs(y) - reach + 0.055 * scale)) - 0.055 * scale, size); if (cover > alpha) { alpha = cover; colour = index === 1 ? text : mix(accent, text, 0.12) } })
    if (monochrome) return [255, 255, 255, alpha * 255]
    return background ? [...mix(base, colour, alpha), 255] : [...colour, alpha * 255]
  }) }
}
files.set('assets/app-icon.png', brand(1024, { background: true }))
// Android masks adaptive layers to the centre 66 dp of 108 dp.
files.set('assets/adaptive-foreground.png', brand(432, { background: false, scale: 0.68 }))
files.set('assets/adaptive-monochrome.png', brand(432, { background: false, scale: 0.68, monochrome: true }))

const stale = []
for (const [path, { size, raw }] of files) {
  const target = join(root, path)
  if (check) { let matches = false; try { matches = pixelsOf(readFileSync(target)).equals(raw) } catch { matches = false } if (!matches) stale.push(path); continue }
  mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, png(size, raw))
}
const names = Object.keys(source.icons)
const moduleText = `// Generated by scripts/generate-icons.mjs from assets/icons/icons.json. Do not edit by hand.\nimport type { ImageSourcePropType } from 'react-native'\n\nexport const iconAssets = {\n${names.map((name) => `  ${/^[a-z]+$/.test(name) ? name : `'${name}'`}: require('../../assets/icons/${name}.png') as ImageSourcePropType,`).join('\n')}\n} as const\n`
const modulePath = join(root, 'src/ui/icon-assets.ts')
if (check) { let current = ''; try { current = readFileSync(modulePath, 'utf8').replace(/\r\n/g, '\n') } catch { current = '' } if (current !== moduleText) stale.push('src/ui/icon-assets.ts') } else writeFileSync(modulePath, moduleText)
if (stale.length) { console.error(`Stale icon files:\n${stale.join('\n')}\nRun pnpm run generate:icons`); process.exit(1) }
console.log(check ? `Icons match their source (${names.length}).` : `Generated ${files.size} images for ${names.length} icons.`)
