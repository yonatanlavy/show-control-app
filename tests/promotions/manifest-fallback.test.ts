import { activePromotions, type PromoManifestV1 } from '../../src/promotions'

describe('untrusted promotion manifests', () => {
  it.each([null, undefined, 0, 'manifest', true, []])('falls back to no placement for %p instead of throwing', (manifest) => {
    expect(() => activePromotions(manifest as unknown as PromoManifestV1, 15)).not.toThrow()
    expect(activePromotions(manifest as unknown as PromoManifestV1, 15)).toEqual([])
  })
  it('still returns a valid placement', () => {
    const manifest: PromoManifestV1 = { schemaVersion: 1, revision: 1, placements: [
      { id: 'promo', surface: 'settings', title: 'A', body: 'B', actionLabel: 'Open', actionUrl: 'https://promo.example/path' }] }
    expect(activePromotions(manifest, 15).map((item) => item.id)).toEqual(['promo'])
  })
})
