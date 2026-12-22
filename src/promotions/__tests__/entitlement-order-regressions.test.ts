import { cachePromotionEntitlement, getCachedPromotionEntitlement, resetPromotionEntitlementCacheForTests } from '../entitlementCache'

let mockRelease: (() => void) | undefined
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: {
  getItem: () => new Promise<string | null>((resolve) => { mockRelease = () => resolve(null) }), setItem: async () => undefined,
} }))
beforeEach(() => { resetPromotionEntitlementCacheForTests(); mockRelease = undefined })

it('does not let an earlier uncertain result replace a newer known one', async () => {
  const pending = cachePromotionEntitlement({ owned: false, status: 'pending' })
  await Promise.resolve()
  await cachePromotionEntitlement({ owned: false, status: 'not_owned' })
  mockRelease?.(); await pending
  expect(getCachedPromotionEntitlement()).toMatchObject({ hydrated: true, owned: false, status: 'not_owned' })
})
