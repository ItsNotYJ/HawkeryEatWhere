import type { PurchasePayload } from '../../contract/featureInterfaces'
export type CdcWallet = { generalCents: number; supermarketCents: number; generalExpiry: number; supermarketExpiry: number; householdId: string; simulated: true; linked?: boolean }
export type WalletEvent = { id: string; kind: 'credit' | 'deduction'; generalDeltaCents: number; supermarketDeltaCents: number; reason: string; at: number }
export type PaymentTransaction = { transactionId: string; merchantId: string; merchantName: string; stallNumber: string; centreId: string; amountCents: number; allocation: PurchasePayload['allocation']; pointsEarned: number; originalAmountCents?: number; cashbackCents?: number; cashbackPercent?: number; membershipTier?: string; at: number; simulated: true; voucherId?: string }
export type DigitalReceipt = PaymentTransaction & { cdcAppliedCents: number; voucherAppliedCents: number; pointsBalanceBefore?: number; pointsBalanceAfter?: number }
