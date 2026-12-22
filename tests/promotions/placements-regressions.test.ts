import { activePromotions, type PromoManifestV1, type PromoPlacementV1 } from '../../src/promotions'

const placement = (id: string, surface: PromoPlacementV1['surface'], extra: Partial<PromoPlacementV1> = {}): PromoPlacementV1 =>
  ({ id, surface, title: 'A', body: 'B', actionLabel: 'Open', actionUrl: 'https://promo.example/path', ...extra })

describe('promotion placements per surface', () => {
  it('offers at most one active placement on each surface', () => {
    const manifest: PromoManifestV1 = { schemaVersion: 1, revision: 1, placements: [
      placement('first', 'library'), placement('second', 'library'), placement('settings', 'settings')] }
    expect(activePromotions(manifest, 15).map((item) => item.id)).toEqual(['first', 'settings'])
  })
  it('lets a later placement fill a surface whose earlier one is not active yet', () => {
    const manifest: PromoManifestV1 = { schemaVersion: 1, revision: 1, placements: [
      placement('later', 'library', { startsAtEpochMs: 100 }), placement('now', 'library')] }
    expect(activePromotions(manifest, 15).map((item) => item.id)).toEqual(['now'])
  })
})
