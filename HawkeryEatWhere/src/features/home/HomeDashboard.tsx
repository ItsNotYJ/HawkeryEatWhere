import { useEffect, useSyncExternalStore } from 'react'
import { getModel, observeRewards, retryRewards, subscribe } from '../rewards/rewardsStore'
import { tierFor } from '../rewards/rewardsData'
import TierIcon from '../rewards/TierIcon'
import VoucherCarousel from './VoucherCarousel'
import HomeFavourites from './HomeFavourites'
import NearbyMap from './NearbyMap'
import logo from '../auth/assets/HawkeryEatWhere_Logo.png'

type Props = {
  onSearch: (query: string, saved?: boolean) => void
  onCentre: (id: string, saved?: boolean) => void
  onTrails: (view: 'Explore' | 'Challenges') => void
  onWallet: () => void
  onRewards: (section?: 'Vouchers' | 'Wallet' | 'Points', rewardId?: string) => void
}

function HomeDashboard({ onSearch, onCentre, onWallet, onRewards, onTrails }: Props) {
  const rewards = useSyncExternalStore(subscribe, getModel)
  useEffect(observeRewards, [])
  const tier = tierFor(rewards.pointsEarnedYear).current

  return <div className="home-dashboard">
    <header className="home-brand">
      <img className="home-logo" src={logo} alt="HawkeryEatWhere" width="104" height="104" />
      <h1 className="home-welcome">Make room for a little shiok.</h1>
        <button className="home-points-button" type="button" onClick={() => onRewards('Vouchers')} aria-label="Redeem Hawker Points">
          <span role="status">{rewards.mode === 'loading' ? 'Loading…' : rewards.mode === 'live' ? rewards.pointsBalance.toLocaleString('en-SG') : 'Unavailable'}</span>
          <small>Hawker Points</small>
        </button>
      <button className="home-tier-button" type="button" onClick={() => onRewards('Points')} aria-label={rewards.mode === 'live' ? `View ${tier.name} membership` : 'View membership'}>
        {rewards.mode === 'live' ? <TierIcon tier={tier.name} /> : <span aria-hidden="true">◇</span>}
        <span>{rewards.mode === 'live' ? tier.name : 'Tier'}</span>
      </button>
    </header>
    {rewards.notice && <div className="home-account-notice" role="status"><p>{rewards.notice}</p>{rewards.canRetry && <button className="home-retry" type="button" onClick={() => void retryRewards()}>Retry points</button>}</div>}

    <section className="home-essentials" aria-labelledby="home-essentials-title">
      <h2 id="home-essentials-title">At your fingertips</h2>
      <div className="home-quick-links">
        <button type="button" onClick={onWallet}><span className="home-quick-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h15V7M20 11h-6v6h6" /></svg></span><strong>MyWallet</strong><small>Payments &amp; CDC</small></button>
        <button type="button" onClick={() => onRewards('Wallet')}><span className="home-quick-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM15 6v3m0 2v2m0 2v3" /></svg></span><strong>MyVouchers</strong><small>Your rewards</small></button>
        <button type="button" onClick={() => onTrails('Challenges')}><span className="home-quick-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v3a4 4 0 0 0 4 4M17 5h4v3a4 4 0 0 1-4 4M12 15v5m-4 1h8" /></svg></span><strong>MyChallenges</strong><small>Your challenges</small></button>
        <button type="button" onClick={() => onTrails('Explore')}><span className="home-quick-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18h3a3 3 0 0 0 3-3v-3a3 3 0 0 1 3-3" /></svg></span><strong>MyTrails</strong><small>Explore trails</small></button>
      </div>
    </section>

    <NearbyMap onOpen={id => id ? onCentre(id, false) : onSearch('')} />
    <VoucherCarousel onReward={id => onRewards('Vouchers', id)} />
    <HomeFavourites onViewAll={() => onSearch('', true)} />
  </div>
}

export default HomeDashboard
