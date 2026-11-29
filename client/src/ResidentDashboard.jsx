import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase.js'
import ResidentSidebar from './ResidentSidebar.jsx'
import './ResidentDashboard.css'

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

export default function ResidentDashboard({ session, onSignOut, onReports, onTransactions, onDocuments, onNotifications, onProfile }) {
  const [resident, setResident] = useState(null)
  const [requests, setRequests] = useState([])
  const [complaints, setComplaints] = useState([])
  const [announcements, setAnnouncements] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [unreadNotifications, setUnreadNotifications] = useState(() => {
    try { const saved = JSON.parse(localStorage.getItem('resident-notifications-v1')); return saved ? saved.filter((item) => !item.read).length : 0 } catch { return 0 }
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
        if (active) {
          let localRequests = []
          try { localRequests = JSON.parse(localStorage.getItem(`resident-document-requests-${session.user.id}`) || '[]') || [] } catch { localRequests = [] }
          setResident(results[0].data)
          setRequests([...(results[1].data || []), ...localRequests.map((item) => ({ id: item.id, document_type: item.document, created_at: item.submittedAt, status: item.status }))])
          setComplaints(results[2].data || [])
          setAnnouncements(results[3].data || [])
        }
      } catch (loadError) { if (active) setError(loadError.message || 'Dashboard information could not be loaded.') }
      finally { if (active) setLoading(false) }
    }
    void load()
    return () => { active = false }
  }, [session.user.id])

  const name = resident?.full_name || resident?.first_name || 'Resident'
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening'
  const formatDate = (value) => value ? new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'
  const statusOf = (value) => {
    const status = (value || '').toLowerCase()
    if (/action required|required|additional information/.test(status)) return 'Requirements needed'
    if (['under review', 'validated', 'in progress', 'processing'].includes(status)) return 'In progress'
    if (['resolved', 'completed'].includes(status)) return 'Completed'
    if (['approved', 'ready for pickup', 'awaiting pickup'].includes(status)) return 'Ready for pickup'
    return 'Pending review'
  }
  const activity = [...requests.map((item) => ({ title: item.document_type || 'Document request', reference: item.reference_number || (typeof item.id === 'string' ? item.id : `REQ-${String(item.id).slice(0, 8)}`), date: item.created_at || item.date_requested, status: item.status })), ...complaints.map((item) => ({ title: item.subject || 'Complaint', reference: item.complaint_id || `CMP-${String(item.id).slice(0, 8)}`, date: item.created_at, status: item.status }))].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5)
  const displayActivity = activity
  const statuses = ['Pending review', 'Processing', 'Requirements needed', 'Ready for release', 'Completed']
  const counts = Object.fromEntries(statuses.map((status) => [status, requests.filter((item) => {
    const current = statusOf(item.status)
    if (status === 'Processing') return current === 'In progress'
    if (status === 'Ready for release') return current === 'Ready for pickup'
    return current === status
  }).length]))
  const announcementsPreview = announcements

  const navigate = (route) => {
    const actions = { home: () => {}, transactions: onTransactions, documents: onDocuments, notifications: onNotifications, complaints: onReports, profile: onProfile }
    if (actions[route]) actions[route]()
  }

  return <div className="resident-shell" id="home">
    <ResidentSidebar activePage="home" mobileNavOpen={mobileNavOpen} setMobileNavOpen={setMobileNavOpen} onNavigate={navigate} onSignOut={onSignOut} unreadCount={unreadNotifications}/>
    <main className="resident-main">
      <header className="resident-topbar"><button className="mobile-menu-button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Icon name="menu"/></button><div className="topbar-heading"><span className="crumb">Resident Portal</span><span className="crumb-slash">/</span><strong>Dashboard</strong></div>
        <div className="topbar-actions"><div className="topbar-popover-wrap"><button className="notification-trigger" onClick={() => { setNotificationsOpen(!notificationsOpen); setProfileOpen(false) }} aria-label={`Notifications, ${unreadNotifications} unread`}><Icon name="bell" size={19}/>{unreadNotifications > 0 && <i/>}</button>{notificationsOpen && <div className="topbar-popover notifications-popover"><div className="popover-heading"><strong>Notifications</strong><span>{unreadNotifications} unread</span></div><p className="notification-empty">Open Notifications to see updates for your account.</p><button className="popover-link" onClick={() => { setNotificationsOpen(false); onNotifications?.() }}>See all notifications</button></div>}</div>
          <div className="topbar-popover-wrap"><button className="user-chip" onClick={() => { setProfileOpen(!profileOpen); setNotificationsOpen(false) }}><span className="avatar small-avatar">{initials}</span><span className="user-chip-name">{name}</span><Icon name="chevron" size={15}/></button>{profileOpen && <div className="topbar-popover profile-popover"><div className="profile-popover-person"><span className="avatar">{initials}</span><span><strong>{name}</strong><small>Resident account</small></span></div><button onClick={() => { setProfileOpen(false); onProfile?.() }}><Icon name="user" size={16}/> My account</button><button onClick={onSignOut}><Icon name="logout" size={16}/> Sign out</button></div>}</div>
        </div>
      </header>
      <div className="resident-content">
        {error && <div className="dashboard-error" role="alert">{error}</div>}
        <section className="dashboard-intro"><p className="eyebrow">HOME</p><h1>{greeting}, {name.split(' ')[0]}</h1><p>Request barangay documents, track your applications, and contact your barangay online.</p></section>
        <section className="resident-welcome"><div className="welcome-copy"><p className="eyebrow">YOUR BARANGAY SERVICES</p><h2>What do you need help with?</h2><p>Apply for documents and follow each request from your account.</p>{resident?.account_status && <span className="account-pill"><i/>{resident.account_status}</span>}<button className="welcome-cta" onClick={onDocuments}>Request a document <Icon name="arrow" size={16}/></button></div></section>
        <section className="dashboard-section" id="services"><div className="section-heading"><div><p className="eyebrow">GETTING STARTED</p><h2>Common tasks</h2></div></div><div className="quick-grid">
          <button className="quick-card" onClick={onDocuments}><span className="quick-icon"><Icon name="file" size={21}/></span><span className="quick-title">Request a document</span><span className="quick-description">Browse certificates and apply online.</span><span className="quick-cta">Browse documents <Icon name="arrow" size={15}/></span></button>
          <button className="quick-card" onClick={onTransactions}><span className="quick-icon"><Icon name="file" size={21}/></span><span className="quick-title">View my requests</span><span className="quick-description">Check applications and reports submitted to the barangay.</span><span className="quick-cta">View requests <Icon name="arrow" size={15}/></span></button>
          {counts['Requirements needed'] > 0 && <button className="quick-card" onClick={onTransactions}><span className="quick-title">Complete a request</span><span className="quick-description">The barangay needs more information or documents for one of your requests.</span><span className="quick-cta">Review requests <Icon name="arrow" size={15}/></span></button>}
          <button className="quick-card" onClick={onReports}><span className="quick-icon"><Icon name="message" size={21}/></span><span className="quick-title">Report a concern</span><span className="quick-description">Send a complaint or community concern to the barangay.</span><span className="quick-cta">Report a concern <Icon name="arrow" size={15}/></span></button>
        </div></section>
        <section className="dashboard-section" id="transactions"><div className="section-heading"><div><p className="eyebrow">REQUEST PROGRESS</p><h2>My document requests</h2></div><button className="section-link" onClick={onTransactions}>View all requests <Icon name="arrow" size={14}/></button></div><div className="status-grid">{statuses.map((status, index) => <div key={status} className={`status-card status-card-${index}`}><span className="status-label">{status}</span><strong>{loading ? '—' : counts[status]}</strong></div>)}</div></section>
        <section className="dashboard-section recent-section" id="recent-requests"><div className="section-heading"><div><p className="eyebrow">LATEST UPDATES ON YOUR REQUESTS</p><h2>Recent requests</h2></div><button className="section-link" onClick={onTransactions}>View all requests <Icon name="arrow" size={14}/></button></div><div className="request-table-wrap">{loading ? <p className="table-empty">Loading your latest requests…</p> : error ? <p className="table-empty">Your requests could not be loaded. Please try again later.</p> : displayActivity.length ? <><table className="request-table"><thead><tr><th>Request / transaction</th><th>Reference number</th><th>Date submitted</th><th>Current status</th><th>Details</th></tr></thead><tbody>{displayActivity.map((item) => <tr key={item.reference}><td><span className="table-request-icon"><Icon name={item.title.toLowerCase().includes('complaint') ? 'message' : 'file'} size={16}/></span><strong>{item.title}</strong></td><td className="reference-cell">{item.reference}</td><td>{formatDate(item.date)}</td><td><span className={`activity-status status-${statusOf(item.status).toLowerCase().replaceAll(' ', '-')}`}>{statusOf(item.status)}</span></td><td><button className="request-view-button" onClick={onTransactions}>View details</button></td></tr>)}</tbody></table><div className="mobile-request-list">{displayActivity.map((item) => <article className="mobile-request-card" key={`mobile-${item.reference}`}><strong>{item.title}</strong><small>Reference: {item.reference}</small><small>Submitted: {formatDate(item.date)}</small><span className={`activity-status status-${statusOf(item.status).toLowerCase().replaceAll(' ', '-')}`}>{statusOf(item.status)}</span><button className="request-view-button" onClick={onTransactions}>View details</button></article>)}</div></> : <div className="dashboard-empty"><strong>No requests yet</strong><p>Your document requests and reports will appear here after you submit them.</p><a className="welcome-cta" href="#services">Start a request <Icon name="arrow" size={16}/></a></div>}</div></section>
        <section className="dashboard-section" id="announcements"><div className="section-heading"><div><p className="eyebrow">BARANGAY UPDATES</p><h2>Important announcements</h2></div></div>{loading ? <div className="dashboard-empty">Loading announcements…</div> : error ? <div className="dashboard-empty">Announcements could not be loaded. Please try again later.</div> : announcementsPreview.length ? <div className="announcement-list">{announcementsPreview.map((item) => <article className="announcement-card" key={item.id}><div className="announcement-meta"><time>{formatDate(item.date_published)}</time></div><h3>{item.title}</h3><p>{item.content}</p></article>)}</div> : <div className="dashboard-empty"><strong>No announcements right now</strong><p>Important updates from your barangay will appear here.</p></div>}</section>
        <footer className="resident-footer">For account help, contact your barangay office.</footer>
      </div>
    </main>
  </div>
}
