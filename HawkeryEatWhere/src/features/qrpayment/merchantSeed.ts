export type Merchant = { id: string; name: string; stallNumber: string; centreId: string; isSupermarket: boolean; qrPayload: string }
// ponytail, merchants are a static simulated catalogue. Move to a signed registry when merchant onboarding exists.
export const merchantSeed: Merchant[] = [
  { id: 'm1', name: 'Market Pantry Supermarket', stallNumber: '01-01', centreId: 'Chinatown Complex', isSupermarket: true, qrPayload: 'HEW-MERCHANT:m1' },
  { id: 'm2', name: 'Uncle Lim Chicken Rice', stallNumber: '02-12', centreId: 'Chinatown Complex', isSupermarket: false, qrPayload: 'HEW-MERCHANT:m2' },
  { id: 'm3', name: 'Pandan Kopi', stallNumber: '01-08', centreId: 'Maxwell Food Centre', isSupermarket: false, qrPayload: 'HEW-MERCHANT:m3' },
]
