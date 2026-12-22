import { inspectStoredZip, writeStoredZip, type ZipReader } from '../../src/storage/zip'

async function archive(files: Record<string, string>): Promise<ZipReader> {
  const chunks: Uint8Array[] = []
  await writeStoredZip(Object.entries(files).map(([path, text]) => { const bytes = Buffer.from(text); return { path, bytes: bytes.length, read: async (offset: number, length: number) => bytes.subarray(offset, offset + length) } }), { write: async (bytes) => { chunks.push(bytes) } })
  const all = Buffer.concat(chunks)
  return { size: all.length, read: async (offset, length) => all.subarray(offset, offset + length) }
}

describe('stored archive inspection', () => {
  it('rejects an archive whose only manifest is differently cased', async () => {
    await expect(inspectStoredZip(await archive({ 'MANIFEST.json': '{}' }))).rejects.toThrow('Archive has missing or undeclared data.')
  })
  it('accepts the exact manifest name', async () => {
    await expect(inspectStoredZip(await archive({ 'manifest.json': '{}' }))).resolves.toHaveLength(1)
  })
})
