import { useEffect, useState } from 'react'
import ErrorPopup from '../qrpayment/ErrorPopup'
import QRPaymentScreen from '../qrpayment/QRPaymentScreen'
import RewardsScreen from '../rewards/RewardsScreen'
import SearchScreen from '../search/SearchScreen'
import TrailsScreen from '../trails/TrailsScreen'
import MerchantCdcScreen from '../qrpayment/MerchantCdcScreen'
import { hasMerchantAccess } from '../qrpayment/cdcQrService'
import HomeDashboard from './HomeDashboard'
import SettingsScreen from '../auth/SettingsScreen'
import './home.css'

// Navbar labels and icons, order here sets their display order.
const pages = [
  {
    label: 'Home',
    icon: <svg viewBox="0 0 24 24"><path d="m3.5 10 8.5-7 8.5 7v10.5h-6v-7h-5v7h-6z" /></svg>,
  },
  {
    label: 'Search',
    icon: <svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>,
  },
  {
    label: 'Scan QR',
    icon: <svg viewBox="0 0 24 24"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM19 14h2M19 18v3M14 20h3" /></svg>,
  },
  {
    label: 'Rewards',
    icon: <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="5.5" /><path d="m8.5 13-1 8 4.5-2.5 4.5 2.5-1-8M12 5.5l.8 1.7 1.9.3-1.4 1.4.3 1.9-1.6-.9-1.6.9.3-1.9-1.4-1.4 1.9-.3z" /></svg>,
  },
  {
    label: 'Trails',
    icon: <svg viewBox="0 0 24 24"><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18h3a3 3 0 0 0 3-3v-3a3 3 0 0 1 3-3" /></svg>,
  },
  {
    label: 'Settings',
    icon: <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4 21v-3a8 8 0 0 1 16 0v3" /></svg>,
  },
] as const
type Page = (typeof pages)[number]['label']

function HomeScreen() {
  // Track the selected tab and hide navigation on fullscreen pages.
  const [cameraWarning, setCameraWarning] = useState('')
  const [activePage, setActivePage] = useState<Page>('Home')
  const [searchEntry, setSearchEntry] = useState({ query: '', saved: false })
  const [paymentEntry, setPaymentEntry] = useState<'pay' | 'wallet'>('pay')
  const [centreEntry, setCentreEntry] = useState<string | undefined>()
  const [rewardsEntry, setRewardsEntry] = useState<{ section: 'Vouchers' | 'Wallet' | 'Points'; rewardId?: string }>({ section: 'Vouchers' })
  const [trailsEntry, setTrailsEntry] = useState<'Explore' | 'Challenges'>('Explore')
  const [merchantAllowed, setMerchantAllowed] = useState(false)
  const [merchantMode, setMerchantMode] = useState(false)
  useEffect(() => {
    let active = true
    void hasMerchantAccess().then(allowed => { if (active) setMerchantAllowed(allowed) }).catch(() => {})
    return () => { active = false }
  }, [])

  if (merchantAllowed && merchantMode) return <main className="home-screen home-screen-scanner"><MerchantCdcScreen onBack={() => setMerchantMode(false)} /></main>

  // Maps each selected tab to its screen component.
  const screen = {
    Home: <HomeDashboard onTrails={view => { setTrailsEntry(view); setActivePage('Trails') }} onSearch={(query, saved = false) => { setCentreEntry(undefined); setSearchEntry({ query, saved }); setActivePage('Search') }} onCentre={(id, saved = true) => { setCentreEntry(id); setSearchEntry({ query: '', saved }); setActivePage('Search') }} onWallet={() => { setPaymentEntry('wallet'); setActivePage('Scan QR') }} onRewards={(section = 'Vouchers', rewardId) => { setRewardsEntry({ section, rewardId }); setActivePage('Rewards') }} />,
    Search: <SearchScreen initialQuery={searchEntry.query} initialSaved={searchEntry.saved} initialCentreId={centreEntry} onBack={() => setActivePage('Home')} />,
    'Scan QR': <QRPaymentScreen initialMode={paymentEntry} onBack={warning => { setCameraWarning(warning ?? ''); setActivePage('Home') }} />,
    Rewards: <RewardsScreen initialSection={rewardsEntry.section} initialRewardId={rewardsEntry.rewardId} />,
    Trails: <TrailsScreen key={trailsEntry} initialView={trailsEntry} />,
    Settings: <SettingsScreen />,
  }[activePage]

  return (
    <main className={`home-screen${activePage === 'Scan QR' || activePage === 'Search' ? ' home-screen-scanner' : ''}${activePage === 'Rewards' ? ' home-screen--rewards' : ''}`}>
      <ErrorPopup title="Camera access required" message={cameraWarning} onDismiss={() => setCameraWarning('')} />
      {/* Changing this key replays the page entrance transition. */}
      <section key={activePage} className="home-page">
        {activePage === 'Home' && merchantAllowed && <button className="home-merchant-toggle" type="button" onClick={() => setMerchantMode(true)}>Switch to merchant mode</button>}
        {screen}
      </section>
      
      {/* Navbar buttons update activePage and expose the selected destination. */}
      {activePage !== 'Scan QR' && activePage !== 'Search' && <nav className="home-nav" aria-label="Main navigation">
        {pages.map((page) => (
          <button
            key={page.label}
            type="button"
            className={`home-nav-item${activePage === page.label ? ' is-active' : ''}`}
            aria-current={activePage === page.label ? 'page' : undefined}
            onClick={() => { setSearchEntry({ query: '', saved: false }); setCentreEntry(undefined); setPaymentEntry('pay'); setTrailsEntry('Explore'); setRewardsEntry({ section: 'Vouchers' }); setActivePage(page.label) }}
          >
            <span className="home-nav-icon" aria-hidden="true">{page.icon}</span>
            <span>{page.label}</span>
          </button>
        ))}
      </nav>}
    </main>
  )
}

export default HomeScreen
