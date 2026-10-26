import { CATALOGUE } from './rewardsData'
import fairprice from './assets/fairprice-voucher.jpg'
import shengsiong from './assets/shengsiong-voucher.jpg'
import coldstorage from './assets/coldstorage-voucher.jpg'
import fairpriceLogo from './assets/ntuc-icon.png'
import shengsiongLogo from './assets/shengsiong.png'
import coldstorageLogo from './assets/coldstorage.jpg'
import './voucherArtwork.css'
import appLogo from '../auth/assets/HawkeryEatWhere_Logo.png'

const art = { fairprice, shengsiong, coldstorage }
const logos = { fairprice: fairpriceLogo, shengsiong: shengsiongLogo, coldstorage: coldstorageLogo }

export default function VoucherArtwork({ rewardId, valueCents, compact = false }: { rewardId: string; valueCents?: number; compact?: boolean }) {
  const reward = CATALOGUE.find(item => item.id === rewardId)
  if (!reward?.brand) return reward?.category === 'General' ? <img className={compact ? 'voucher-brand-icon' : 'voucher-general-art'} src={appLogo} alt="" loading="lazy" /> : <span className="reward-art" aria-hidden="true">🎟️</span>
  if (compact) return <img className="voucher-brand-icon" src={logos[reward.brand]} alt="" loading="lazy" />
  const amount = (valueCents ?? reward.faceValueCents ?? 0) / 100
  return <span className="voucher-artwork" aria-hidden="true">
    <img src={art[reward.brand]} alt="" loading="lazy" />
    <span className="voucher-artwork-value"><small>SGD</small>${amount}<small>Gift voucher</small></span>
    <span className="voucher-artwork-demo">Simulated</span>
  </span>
}
