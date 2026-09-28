import { useState } from 'react'
import QRPaymentScreen from '../qrpayment/QRPaymentScreen'
import RewardsScreen from '../rewards/RewardsScreen'
import SearchScreen from '../search/SearchScreen'
import TrailsScreen from '../trails/TrailsScreen'
import './home.css'

const pages = ['Home', 'Search Centres', 'Scan QR Payment', 'Rewards', 'Trails'] as const
type Page = (typeof pages)[number]

function HomeScreen() {
  const [activePage, setActivePage] = useState<Page>('Home')
  const screen = {
    Home: <h1 className="home-title">Home</h1>,
    'Search Centres': <SearchScreen />,
    'Scan QR Payment': <QRPaymentScreen />,
    Rewards: <RewardsScreen />,
    Trails: <TrailsScreen />,
  }[activePage]

  return (
    <main className="home-screen">
      {screen}
      <nav className="home-nav" aria-label="Main navigation">
        {pages.map((page) => (
          <button
            key={page}
            type="button"
            className={`home-nav-item${activePage === page ? ' is-active' : ''}`}
            aria-current={activePage === page ? 'page' : undefined}
            onClick={() => setActivePage(page)}
          >
            {page}
          </button>
        ))}
      </nav>
    </main>
  )
}

export default HomeScreen
