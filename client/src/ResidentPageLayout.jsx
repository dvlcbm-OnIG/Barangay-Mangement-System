import { useState } from 'react'
import ResidentSidebar from './ResidentSidebar.jsx'

export default function ResidentPageLayout({ session, title, activePage, onNavigate, onSignOut, children }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  return <div className="resident-shell">
    <ResidentSidebar activePage={activePage} mobileNavOpen={mobileNavOpen} setMobileNavOpen={setMobileNavOpen} onNavigate={onNavigate} onSignOut={onSignOut} />
    <main className="resident-main">
      <header className="resident-topbar">
        <button className="mobile-menu-button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation">☰</button>
        <div className="topbar-heading"><span className="crumb">Resident Portal</span><span className="crumb-slash">/</span><strong>{title}</strong></div>
        <span className="topbar-resident-label">{session?.user?.email || 'Resident account'}</span>
      </header>
      {children}
    </main>
  </div>
}
