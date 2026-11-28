import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase.js'
import ResidentSidebar from './ResidentSidebar.jsx'

const paths = {
  home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>, file: <><path d="M7 3h8l5 5v13H7z"/><path d="M15 3v6h5M10 14h7M10 18h5"/></>,
  message: <><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-4-.9L3 21l1.9-5.5a8.4 8.4 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8z"/><path d="M12 8v4M12 16h.01"/></>,
  news: <><path d="M4 4h16v16H4z"/><path d="M8 8h8M8 12h8M8 16h5"/></>, calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>, user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>, menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>, close: <><path d="m18 6-12 12M6 6l12 12"/></>, chevron: <><path d="m7 10 5 5 5-5"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>, pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2"/></>,
  shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/></>, siren: <><path d="M5 18h14M7 18v-5a5 5 0 0 1 10 0v5M12 2v3M4 7l2 2M20 7l-2 2M3 13h2M19 13h2"/></>,
  logout: <><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></>, sparkle: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/></>,
}

function Icon({ name, size = 20 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

export default function ResidentDashboard({ session, onSignOut, onReports, onTransactions, onDocuments, onNotifications, onAssistance, onProfile, onAppointments, onFeedback, onAnnouncements }) {
  const [resident, setResident] = useState(null)
  const [requests, setRequests] = useState([])
  const [complaints, setComplaints] = useState([])
  const [announcements, setAnnouncements] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [unreadNotifications, setUnreadNotifications] = useState(() => {
    try { const saved = JSON.parse(localStorage.getItem('resident-notifications-v1')); return saved ? saved.filter((item) => !item.read).length : 4 } catch { return 4 }
  })

  useEffect(() => {
    const syncUnreadCount = (event) => {
      if (event.key !== 'resident-notifications-v1') return
      try { setUnreadNotifications((JSON.parse(event.newValue) || []).filter((item) => !item.read).length) } catch { setUnreadNotifications(0) }
    }
    window.addEventListener('storage', syncUnreadCount)
    return () => window.removeEventListener('storage', syncUnreadCount)
  }, [])

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        const { data: link, error: linkError } = await supabase.from('app_user_profiles').select('resident_id, role').eq('user_id', session.user.id).maybeSingle()
        if (linkError) throw linkError
        if (link?.role !== 'resident' || !link.resident_id) throw new Error('This account is not linked to a resident profile.')
        const results = await Promise.all([
          supabase.from('residents').select('full_name, first_name, account_status').eq('id', link.resident_id).maybeSingle(),
          supabase.from('document_requests').select('id, document_type, date_requested, created_at, status').eq('resident_id', link.resident_id).order('created_at', { ascending: false }).limit(50),
          supabase.from('complaints').select('id, complaint_id, subject, created_at, status').eq('resident_id', link.resident_id).order('created_at', { ascending: false }).limit(20),
          supabase.from('announcements').select('id, title, content, date_published').lte('date_published', new Date().toISOString().slice(0, 10)).order('date_published', { ascending: false }).limit(3),
        ])
        const failed = results.find((result) => result.error)
        if (failed) throw failed.error
        if (active) { setResident(results[0].data); setRequests(results[1].data || []); setComplaints(results[2].data || []); setAnnouncements(results[3].data || []) }
      } catch (loadError) { if (active) setError(loadError.message || 'Dashboard information could not be loaded.') }
      finally { if (active) setLoading(false) }
    }
    void load()
    return () => { active = false }
  }, [session.user.id])

  const unavailable = (label) => setNotice(`${label} will be available here soon. Please check back later.`)
  const name = resident?.full_name || resident?.first_name || 'Resident'
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening'
  const formatDate = (value) => value ? new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'
  const statusOf = (value) => {
    const status = (value || '').toLowerCase()
    if (['under review', 'validated', 'in progress', 'processing'].includes(status)) return 'In progress'
    if (['resolved', 'completed'].includes(status)) return 'Completed'
    if (['approved', 'ready for pickup', 'awaiting pickup'].includes(status)) return 'Ready for pickup'
    return 'Pending'
  }
  const activity = [...requests.map((item) => ({ title: item.document_type || 'Document request', reference: `BR-${String(item.id).slice(0, 8)}`, date: item.created_at || item.date_requested, status: item.status })), ...complaints.map((item) => ({ title: item.subject || 'Complaint', reference: item.complaint_id || `BR-${String(item.id).slice(0, 8)}`, date: item.created_at, status: item.status }))].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5)
  const displayActivity = activity.length ? activity : [
    { title: 'Barangay Clearance', reference: 'BR-2026-00124', date: '2026-11-27', status: 'Pending' },
    { title: 'Certificate of Residency', reference: 'BR-2026-00118', date: '2026-11-25', status: 'In progress' },
    { title: 'Complaint: Noise Disturbance', reference: 'BR-2026-00109', date: '2026-11-22', status: 'Under review' },
  ]
  const statuses = ['Pending', 'In progress', 'Ready for pickup', 'Completed']
  const counts = Object.fromEntries(statuses.map((status) => [status, requests.filter((item) => statusOf(item.status) === status).length]))
  const eventData = [
    { day: '30', month: 'NOV', title: 'Community Clean-Up Drive', time: 'Saturday · 7:00 AM', location: 'Barangay Hall grounds', kind: 'Community' },
    { day: '04', month: 'DEC', title: 'Barangay Assembly', time: 'Thursday · 3:00 PM', location: 'Covered Court', kind: 'Meeting' },
    { day: '08', month: 'DEC', title: 'Health Awareness Program', time: 'Monday · 9:00 AM', location: 'Health Center', kind: 'Health' },
  ]
  const announcementsPreview = announcements.length ? announcements.map((item, index) => ({ ...item, category: ['Community', 'Public advisory', 'Official notice'][index % 3] })) : [
    { id: 'clean-up', title: 'Community Clean-Up Drive this Saturday', content: 'Join your neighbors as we work together to keep our streets and shared spaces clean.', date_published: '2026-11-27', category: 'Community' },
    { id: 'schedule', title: 'Updated schedule for document processing', content: 'Please take note of the updated service hours at the barangay office this week.', date_published: '2026-11-25', category: 'Official notice' },
    { id: 'water', title: 'Public advisory: water interruption', content: 'Water service interruption is expected in selected areas on Sunday morning.', date_published: '2026-11-23', category: 'Public advisory' },
  ]

  const navigate = (route) => {
    const actions = { home: () => {}, transactions: onTransactions, documents: onDocuments, notifications: onNotifications, complaints: onReports, appointments: onAppointments, profile: onProfile, feedback: onFeedback, announcements: onAnnouncements, events: onAnnouncements }
    if (actions[route]) actions[route]()
    else if (['announcements', 'events'].includes(route)) document.getElementById(route)?.scrollIntoView({ behavior: 'smooth' })
    else unavailable(route === 'support' ? 'Barangay support' : route)
  }

  return <div className="resident-shell" id="home">
    <ResidentSidebar activePage="home" mobileNavOpen={mobileNavOpen} setMobileNavOpen={setMobileNavOpen} onNavigate={navigate} onSignOut={onSignOut} unreadCount={unreadNotifications}/>
    <main className="resident-main">
      <header className="resident-topbar"><button className="mobile-menu-button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Icon name="menu"/></button><div className="topbar-heading"><span className="crumb">Resident Portal</span><span className="crumb-slash">/</span><strong>Dashboard</strong></div>
        <div className="topbar-actions"><div className="topbar-popover-wrap"><button className="notification-trigger" onClick={() => { setNotificationsOpen(!notificationsOpen); setProfileOpen(false) }} aria-label={`Notifications, ${unreadNotifications} unread`}><Icon name="bell" size={19}/>{unreadNotifications > 0 && <i/>}</button>{notificationsOpen && <div className="topbar-popover notifications-popover"><div className="popover-heading"><strong>Notifications</strong><span>{unreadNotifications} unread</span></div><div className="popover-item"><i/><span><strong>Your clearance is under review</strong><small>Today · 10:42 AM</small></span></div><div className="popover-item"><i/><span><strong>New community announcement</strong><small>Yesterday · 8:15 AM</small></span></div><button className="popover-link" onClick={() => { setNotificationsOpen(false); onNotifications?.() }}>See all updates</button></div>}</div>
          <div className="topbar-popover-wrap"><button className="user-chip" onClick={() => { setProfileOpen(!profileOpen); setNotificationsOpen(false) }}><span className="avatar small-avatar">{initials}</span><span className="user-chip-name">{name}</span><Icon name="chevron" size={15}/></button>{profileOpen && <div className="topbar-popover profile-popover"><div className="profile-popover-person"><span className="avatar">{initials}</span><span><strong>{name}</strong><small>Resident account</small></span></div><button onClick={() => { setProfileOpen(false); onProfile?.() }}><Icon name="user" size={16}/> My account</button><button onClick={onSignOut}><Icon name="logout" size={16}/> Sign out</button></div>}</div>
        </div>
      </header>
      <div className="resident-content">
        {notice && <div className="dashboard-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}{error && <div className="dashboard-error" role="alert">{error}</div>}
        <section className="resident-welcome"><div className="welcome-copy"><p className="eyebrow"><span className="welcome-live-dot"/>YOUR BARANGAY, WITH YOU</p><h1>{greeting}, {name.split(' ')[0]}.</h1><p>Your barangay services, requests, and community updates — all in one place.</p>{resident?.account_status && <span className="account-pill"><i/>{resident.account_status}</span>}<a className="welcome-cta" href="#services">Explore services <Icon name="arrow" size={16}/></a></div>
          <div className="welcome-art" aria-hidden="true"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-sun"/><div className="art-building"><div className="building-roof"/><div className="building-body"><span/><span/><span/><span/><b/></div></div><div className="art-leaf leaf-one"/><div className="art-leaf leaf-two"/><div className="art-ground"/><span className="art-sparkle"><Icon name="sparkle" size={18}/></span></div></section>
        <section className="dashboard-section" id="services"><div className="section-heading"><div><p className="eyebrow">HERE WHEN YOU NEED US</p><h2>How can we help you today?</h2></div></div><div className="quick-grid">{[
          ['file', 'Request a Document', 'Request barangay certificates and other official documents.', 'Request now'], ['calendar', 'Book an Appointment', 'Choose a time for an in-person barangay transaction.', 'Choose a time'], ['shield', 'File a Complaint', 'Submit a complaint and follow its progress.', 'File complaint'], ['siren', 'Report an Incident', 'Report situations that need barangay attention.', 'Report incident'], ['message', 'Submit a Concern', 'Share suggestions, feedback, or community concerns.', 'Submit concern'],
        ].map(([icon, title, description, cta]) => <button key={title} className="quick-card" onClick={() => title === 'Request a Document' ? onDocuments?.() : title === 'Book an Appointment' ? onAppointments?.() : ['File a Complaint', 'Report an Incident'].includes(title) ? onReports?.() : onAssistance?.()}><span className={`quick-icon icon-${icon}`}><Icon name={icon} size={21}/></span><span className="quick-title">{title}</span><span className="quick-description">{description}</span><span className="quick-cta">{cta}<Icon name="arrow" size={15}/></span></button>)}</div></section>
        <section className="dashboard-section" id="transactions"><div className="section-heading"><div><p className="eyebrow">AT A GLANCE</p><h2>Your activity</h2></div><a className="section-link" href="#recent-requests">View all requests <Icon name="arrow" size={14}/></a></div><div className="status-grid">{statuses.map((status, index) => <div key={status} className={`status-card status-card-${index}`}><span className="status-icon-wrap"><Icon name={['clock', 'file', 'file', 'shield'][index]} size={17}/></span><span className="status-label">{status}</span><strong>{loading ? '—' : counts[status]}</strong><small>Your submitted transactions</small></div>)}</div></section>
        <section className="dashboard-section recent-section" id="recent-requests"><div className="section-heading"><div><p className="eyebrow">LATEST UPDATES ON YOUR REQUESTS</p><h2>Recent requests</h2></div><a className="section-link" href="#transactions">View all requests <Icon name="arrow" size={14}/></a></div><div className="request-table-wrap"><table className="request-table"><thead><tr><th>Request / transaction</th><th>Reference number</th><th>Date submitted</th><th>Current status</th><th>Last updated</th></tr></thead><tbody>{!loading && displayActivity.map((item) => <tr key={item.reference}><td><span className="table-request-icon"><Icon name={item.title.toLowerCase().includes('complaint') ? 'message' : 'file'} size={16}/></span><strong>{item.title}</strong></td><td className="reference-cell">{item.reference}</td><td>{formatDate(item.date)}</td><td><span className={`activity-status status-${statusOf(item.status).toLowerCase().replaceAll(' ', '-')}`}>{item.status || 'Pending'}</span></td><td>{formatDate(item.date)}</td></tr>)}</tbody></table>{loading && <p className="table-empty">Loading your latest requests…</p>}{!loading && <div className="mobile-request-list">{displayActivity.map((item) => <article className="mobile-request-card" key={`mobile-${item.reference}`}><div><span className="table-request-icon"><Icon name={item.title.toLowerCase().includes('complaint') ? 'message' : 'file'} size={16}/></span><strong>{item.title}</strong></div><small>{item.reference} · {formatDate(item.date)}</small><span className={`activity-status status-${statusOf(item.status).toLowerCase().replaceAll(' ', '-')}`}>{item.status || 'Pending'}</span></article>)}</div>}</div></section>
        <div className="dashboard-columns community-columns"><section className="dashboard-section" id="announcements"><div className="section-heading"><div><p className="eyebrow">FROM YOUR BARANGAY</p><h2>Barangay announcements</h2></div><button className="section-link" onClick={onAnnouncements}>View all <Icon name="arrow" size={14}/></button></div><div className="announcement-list">{announcementsPreview.map((item, index) => <article className="announcement-card" key={item.id}><div className="announcement-meta"><span className={`announcement-category category-${index % 3}`}>{item.category}</span><time>{formatDate(item.date_published)}</time></div><h3>{item.title}</h3><p>{item.content}</p><button className="announcement-read" onClick={onAnnouncements}>Read more <Icon name="arrow" size={14}/></button></article>)}</div></section>
          <section className="dashboard-section" id="events"><div className="section-heading"><div><p className="eyebrow">BE PART OF IT</p><h2>Upcoming community events</h2></div><a className="section-link" href="#events" onClick={(event) => { event.preventDefault(); unavailable('All events') }}>All events <Icon name="arrow" size={14}/></a></div><div className="event-list">{eventData.map((event) => <article className="event-row" key={event.title}><div className="event-date"><strong>{event.day}</strong><span>{event.month}</span></div><div className="event-info"><div className="event-title-line"><h3>{event.title}</h3><span>{event.kind}</span></div><p><Icon name="clock" size={13}/>{event.time}</p><p><Icon name="pin" size={13}/>{event.location}</p></div></article>)}</div><div className="notification-summary" id="notifications"><div className="notification-summary-title"><span className="notification-summary-icon"><Icon name="bell" size={16}/></span><strong>Recent updates</strong><span className="unread-count">2 new</span></div><div className="update-row"><i/><span><strong>Your Barangay Clearance request is under review.</strong><small>Today · 10:42 AM</small></span></div><div className="update-row"><i/><span><strong>Your complaint has been received.</strong><small>Yesterday · 2:18 PM</small></span></div></div></section></div>
        <footer className="resident-footer">For account help, contact your barangay office.</footer>
      </div>
    </main>
  </div>
}
