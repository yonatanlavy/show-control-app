/**
 * Draws the covers a song, playlist or show wears until the user adds artwork:
 * dark fields with one soft light, original to this app (see DESIGN.md, Covers).
 * No dependencies and no randomness, so output is identical on every machine.
 * `--check` verifies the committed files without writing.
 */
import { Buffer } from 'node:buffer'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync, inflateSync } from 'node:zlib'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const check = process.argv.includes('--check')
const extent = 288

const crcTable = Array.from({ length: 256 }, (_, index) => { let value = index; for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1; return value >>> 0 })
const crc = (bytes) => { let value = 0xffffffff; for (const byte of bytes) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8); return (value ^ 0xffffffff) >>> 0 }
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]); const out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4); return out }
const png = (raw) => { const header = Buffer.alloc(13); header.writeUInt32BE(extent, 0); header.writeUInt32BE(extent, 4); header.set([8, 2, 0, 0, 0], 8); return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]) }
// Compare pixels, not compressed bytes: zlib output can differ between Node versions.
const pixelsOf = (file) => { const parts = []; for (let at = 8; at < file.length;) { const length = file.readUInt32BE(at); if (file.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + length)); at += length + 12 } return inflateSync(Buffer.concat(parts)) }

const clamp = (value) => Math.max(0, Math.min(1, value))
const smooth = (from, to, value) => { const t = clamp((value - from) / (to - from)); return t * t * (3 - 2 * t) }
const hex = (value) => [1, 3, 5].map((at) => (Number.parseInt(value.slice(at, at + 2), 16) / 255) ** 2.2)
const pool = (x, y, cx, cy, reach, squash = 1) => Math.exp(-(((x - cx) ** 2) + ((y - cy) / squash) ** 2) / (reach * reach))

// Each drawing returns how much of its two inks falls on a point: [body light, bright core]. x and y run from 0 to 1.
const drawings = {
  /** A lamp just outside the frame. */
  lamp: (x, y) => [pool(x, y, 0.86, 0.06, 0.62), pool(x, y, 0.94, -0.02, 0.3)],
  /** Light behind a disc. */
  eclipse: (x, y) => { const away = Math.hypot(x - 0.5, y - 0.52); const hide = smooth(0.255, 0.275, away); return [pool(x, y, 0.5, 0.44, 0.44) * hide, Math.exp(-(((away - 0.275) / 0.035) ** 2)) * hide * smooth(0.95, 0.1, y)] },
  /** The edge of a stage. */
  horizon: (x, y) => { const line = 0.62 + 0.09 * (x - 0.5) ** 2 * 4; const above = smooth(0.01, -0.005, y - line); return [above * Math.exp((y - line) / 0.24), above * Math.exp((y - line) / 0.05) * pool(x, 0, 0.5, 0, 0.42)] },
  /** One beam from above. */
  beam: (x, y) => { const spread = 0.035 + y * 0.2; const middle = 0.36 + y * 0.26; const across = Math.abs(x - middle) / spread; return [Math.exp(-(across ** 2)) * (1 - y * 0.55), Math.exp(-((across * 2.4) ** 2)) * (1 - y) ** 1.4] },
  /** A curtain in the light. */
  folds: (x, y) => { const wave = 0.5 + 0.5 * Math.sin((x + 0.04 * Math.sin(y * 5)) * Math.PI * 7); const lit = pool(x, y, 0.34, 0.2, 0.62); return [wave ** 1.6 * lit, wave ** 7 * pool(x, y, 0.3, 0.12, 0.4)] },
  /** Sound leaving a point. */
  rings: (x, y) => { const away = Math.hypot(x - 0.2, y - 0.82); const ring = 0.5 + 0.5 * Math.cos(away * Math.PI * 2 * 7.5); return [ring ** 2.4 * Math.exp(-away * 1.5), ring ** 9 * Math.exp(-away * 3)] },
}
// Dark field, body light, bright core. Twelve hues around the wheel, so neighbours in a playlist rarely match.
const covers = [
  ['lamp', '#140806', '#C8431F', '#FFC58A'], ['eclipse', '#070A16', '#2E5BD6', '#C6DCFF'], ['folds', '#13060F', '#B32A72', '#FFB4D6'],
  ['horizon', '#050E0D', '#178A78', '#C4FFE9'], ['beam', '#110D05', '#C08A1E', '#FFF0C2'], ['rings', '#0B0716', '#6D45D9', '#DCCBFF'],
  ['eclipse', '#140607', '#C22F3E', '#FFC9C0'], ['horizon', '#070915', '#4A55C9', '#FFCBB0'], ['lamp', '#050E12', '#1D86B4', '#CFF4FF'],
  ['folds', '#08100A', '#3F8F3C', '#E4FFC4'], ['beam', '#0F0815', '#A43CB8', '#FFD0F4'], ['rings', '#0D0C0B', '#8D8578', '#FFF6E6'],
]

const outputs = new Map(covers.map(([drawing, field, body, core], index) => {
  const [dark, light, bright] = [field, body, core].map(hex); const raw = Buffer.alloc(extent * (extent * 3 + 1))
  for (let py = 0; py < extent; py += 1) for (let px = 0; px < extent; px += 1) {
    const [glow, spark] = drawings[drawing]((px + 0.5) / extent, (py + 0.5) / extent)
    // A fixed 8 × 8 pattern hides the steps a dark gradient would show.
    let order = 0; for (let bit = 0; bit < 3; bit += 1) order = order << 2 | ((px >> bit & 1) ^ (py >> bit & 1)) << 1 | (py >> bit & 1)
    for (let part = 0; part < 3; part += 1) raw[py * (extent * 3 + 1) + 1 + px * 3 + part] = Math.floor(clamp((dark[part] + light[part] * clamp(glow) * 0.9 + bright[part] * clamp(spark) * 0.8) ** (1 / 2.2)) * 255 + (order + 0.5) / 64)
  }
  return [`assets/covers/${String(index + 1).padStart(2, '0')}.png`, raw]
}))

const mapName = 'src/ui/cover-assets.ts'
const map = `// Generated by scripts/generate-covers.mjs. The order is part of the design: a name always finds the same cover.\nimport type { ImageSourcePropType } from 'react-native'\n\nexport const coverAssets = [\n${[...outputs.keys()].map((name) => `  require('../../${name}') as ImageSourcePropType,`).join('\n')}\n] as const\n`

let stale = 0
if (check) { if (readFileSync(join(root, mapName), 'utf8').replaceAll('\r\n', '\n') !== map) { stale += 1; console.error(`${mapName} is stale. Run pnpm run generate:covers.`) } } else writeFileSync(join(root, mapName), map)
if (!check) mkdirSync(join(root, 'assets/covers'), { recursive: true })
for (const [name, raw] of outputs) {
  const path = join(root, name)
  if (!check) { writeFileSync(path, png(raw)); continue }
  try { if (!pixelsOf(readFileSync(path)).equals(raw)) throw new Error('differs') } catch { stale += 1; console.error(`${name} is stale. Run pnpm run generate:covers.`) }
}
if (stale) process.exitCode = 1
else console.log(check ? 'Covers match their source.' : `Generated ${outputs.size} covers.`)
