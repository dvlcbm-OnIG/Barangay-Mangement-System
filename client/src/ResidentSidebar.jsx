import { useEffect, useState } from 'react'

const navItems = [
  ['home', 'Home', 'home'],
  ['file', 'Request Documents', 'documents'],
  ['file', 'My Requests', 'transactions'],
  ['bell', 'Notifications', 'notifications'],
  ['message', 'Make a Complaint', 'complaints'],
  ['news', 'Barangay Officials', 'officials'],
  ['user', 'My Profile', 'profile'],
]

const iconPaths = {
  home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>, file: <><path d="M7 3h8l5 5v13H7z"/><path d="M15 3v6h5M10 14h7M10 18h5"/></>,
  message: <><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-4-.9L3 21l1.9-5.5a8.4 8.4 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8z"/><path d="M12 8v4M12 16h.01"/></>,
  news: <><path d="M4 4h16v16H4z"/><path d="M8 8h8M8 12h8M8 16h5"/></>, calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>, user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  logout: <><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></>, arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
}

function Icon({ name, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[name]}</svg>
}

export default function ResidentSidebar({ activePage = 'home', mobileNavOpen, setMobileNavOpen, onNavigate, onSignOut, unreadCount }) {
  const [storedUnreadCount, setStoredUnreadCount] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('resident-notifications-v1'))
      return saved ? saved.filter((item) => !item.read).length : 0
    } catch { return 0 }
  })
  const displayedUnreadCount = unreadCount ?? storedUnreadCount

  useEffect(() => {
    const syncUnreadCount = (event) => {
      if (event.key !== 'resident-notifications-v1') return
      try { setStoredUnreadCount((JSON.parse(event.newValue) || []).filter((item) => !item.read).length) }
      catch { setStoredUnreadCount(0) }
    }
    window.addEventListener('storage', syncUnreadCount)
    return () => window.removeEventListener('storage', syncUnreadCount)
  }, [])

  const navigate = (event, route) => {
    event.preventDefault()
    setMobileNavOpen(false)
    onNavigate?.(route)
  }
  return <>
    <button className={`nav-scrim ${mobileNavOpen ? 'visible' : ''}`} onClick={() => setMobileNavOpen(false)} aria-label="Close navigation" />
    <aside className={`resident-sidebar resident-nav-rail ${mobileNavOpen ? 'sidebar-open' : ''}`}>
      <a className="brand" href="#home" aria-label="Pasonanca - Barangay Management System, Resident Portal" onClick={(event) => navigate(event, 'home')}><span>Pasonanca<small>Resident Portal</small></span></a>
      <p className="nav-label">YOUR SPACE</p>
      <nav aria-label="Resident portal navigation">{navItems.map(([icon, label, route]) => <a key={label} className={`resident-nav-link ${activePage === route ? 'active' : ''}`} href={`#${route}`} aria-current={activePage === route ? 'page' : undefined} onClick={(event) => navigate(event, route)}><Icon name={icon}/><span>{label}</span>{label === 'Notifications' && displayedUnreadCount > 0 && <i className="notification-nav-count">{displayedUnreadCount}</i>}</a>)}</nav>
      <div className="sidebar-help"><span className="help-icon"><Icon name="message" size={17}/></span><strong>Need a hand?</strong><span>Pasonanca barangay staff are here to help.</span><button onClick={() => onNavigate?.('support')}>Contact support <Icon name="arrow" size={14}/></button></div>
      <button className="resident-nav-link logout-link" onClick={onSignOut}><Icon name="logout"/><span>Sign out</span></button>
    </aside>
  </>
}
