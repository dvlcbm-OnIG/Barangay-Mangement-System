import { useMemo, useState } from 'react'
import ResidentSidebar from './ResidentSidebar.jsx'
import './NotificationsPage.css'

const storageKey = 'resident-notifications-v1'
const categories = ['All categories', 'Document Requests', 'Complaints & Reports', 'Announcements', 'Account / System']
const settingsSeed = { inApp: { docs: true, complaints: true, announcements: true, account: true }, email: { docs: true, complaints: true, announcements: false, account: true }, sms: { important: false } }
const loadNotifications = () => { try { return (JSON.parse(localStorage.getItem(storageKey)) || []).filter((item) => item.category !== 'Community Events') } catch { return [] } }
const loadSettings = () => { try { return { ...settingsSeed, ...JSON.parse(localStorage.getItem('resident-notification-preferences-v1')) } } catch { return settingsSeed } }
const iconPaths = {
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
  shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
  megaphone: <><path d="m3 11 18-5v12L3 13v-2Z"/><path d="M11.6 14.8 13 21H8l-2.2-7.6M5 13H3a2 2 0 0 1 0-4h2"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.4.8l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.4-.8l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.7l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.4-.8l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.4.8l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.7Z"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
}
const getGroup = (dateValue) => {
  const today = new Date('2026-11-28T23:59:00+08:00')
  const target = new Date(dateValue)
  const days = Math.floor((new Date(today.toDateString()) - new Date(target.toDateString())) / 86400000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return 'This Week'
  return 'Earlier'
}
const formatDate = (value, time = false) => new Date(value).toLocaleString(undefined, time ? { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function NotificationIcon({ name }) { return <span className={`notification-icon notification-icon-${name}`} aria-hidden="true"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{iconPaths[name] || iconPaths.bell}</svg></span> }
function NotificationCategoryBadge({ category }) { return <span className="notification-category">{category}</span> }
function NotificationEmptyState({ title, description, onClear }) { return <div className="notification-empty"><NotificationIcon name="bell"/><h3>{title}</h3><p>{description}</p>{onClear && <button className="notification-link" onClick={onClear}>Clear filters</button>}</div> }

export default function NotificationsPage({ session, onBack, onSignOut, onNavigate }) {
  const [items, setItems] = useState(loadNotifications)
  const [tab, setTab] = useState('All')
  const [category, setCategory] = useState('All categories')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('newest')
  const [detail, setDetail] = useState(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settings, setSettings] = useState(loadSettings)
  const [saved, setSaved] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const unreadCount = items.filter((item) => !item.read).length
  const importantCount = items.filter((item) => item.important).length
  const visible = useMemo(() => {
    const filtered = items.filter((item) => (tab === 'All' || (tab === 'Unread' ? !item.read : item.read)) && (category === 'All categories' || item.category === category) && `${item.title} ${item.message} ${item.reference || ''}`.toLowerCase().includes(query.trim().toLowerCase()))
    return filtered.sort((a, b) => sort === 'newest' ? new Date(b.date) - new Date(a.date) : new Date(a.date) - new Date(b.date))
  }, [items, tab, category, query, sort])
  const grouped = ['Today', 'Yesterday', 'This Week', 'Earlier'].map((label) => [label, visible.filter((item) => getGroup(item.date) === label)]).filter(([, group]) => group.length)
  const persist = (next) => { setItems(next); localStorage.setItem(storageKey, JSON.stringify(next)) }
  const markAllRead = () => persist(items.map((item) => ({ ...item, read: true })))
  const dismiss = (item) => { if (window.confirm(`Dismiss “${item.title}” from your notifications?`)) { persist(items.filter((entry) => entry.id !== item.id)); if (detail?.id === item.id) setDetail(null) } }
  const toggleSetting = (group, key) => setSettings((current) => ({ ...current, [group]: { ...current[group], [key]: !current[group][key] } }))
  const saveSettings = () => { localStorage.setItem('resident-notification-preferences-v1', JSON.stringify(settings)); setSaved(true); window.setTimeout(() => setSaved(false), 2500) }
  const openItem = (item) => { if (!item.read) { const next = items.map((entry) => entry.id === item.id ? { ...entry, read: true } : entry); persist(next); setDetail({ ...item, read: true }) } else setDetail(item) }
  return <div className="resident-shell notification-shell">
    <ResidentSidebar activePage="notifications" mobileNavOpen={mobileNav} setMobileNavOpen={setMobileNav} unreadCount={unreadCount} onSignOut={onSignOut} onNavigate={(route) => { if (route === 'home') onBack?.(); else onNavigate?.(route) }}/>
    <main className="resident-main"><header className="resident-topbar"><button className="mobile-menu-button" onClick={() => setMobileNav(true)} aria-label="Open navigation">☰</button><div className="topbar-heading"><span className="crumb">Resident Portal</span><span className="crumb-slash">/</span><strong>Notifications</strong></div><div className="topbar-actions"><span className="notification-user-email">{session?.user?.email || 'Resident account'}</span></div></header>
      <div className="resident-content notification-content"><div className="notification-breadcrumb"><button onClick={onBack}>Dashboard</button><span>/</span><strong>Notifications</strong></div>
        <header className="notification-page-heading"><div><p className="eyebrow">YOUR UPDATES</p><h1>Notifications</h1><p>See updates about your requests and important Pasonanca services.</p></div><div className="notification-heading-actions"><span className="unread-count-pill"><i/>{unreadCount} unread</span><button className="notification-link" onClick={markAllRead} disabled={!unreadCount}>Mark all as read</button><button className="notification-settings-button" onClick={() => setSettingsOpen(true)}><span>⚙</span> Settings</button></div></header>
        <section className="notification-summary" aria-label="Notification summary"><div><span>Total notifications</span><strong>{items.length}</strong></div><div><span>Unread</span><strong>{unreadCount}</strong></div><div><span>Important</span><strong>{importantCount}</strong></div></section>
        <section className="notification-feed-section"><div className="notification-toolbar"><div className="notification-tabs" role="tablist" aria-label="Notification status">{['All', 'Unread', 'Read'].map((item) => <button key={item} role="tab" aria-selected={tab === item} className={tab === item ? 'selected' : ''} onClick={() => setTab(item)}>{item}{item === 'Unread' && unreadCount > 0 && <span>{unreadCount}</span>}</button>)}</div><label className="notification-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notifications" aria-label="Search notifications"/>{query && <button onClick={() => setQuery('')} aria-label="Clear search">×</button>}</label><label className="notification-sort">Sort<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label></div>
          <div className="notification-category-filters" aria-label="Filter by category">{categories.map((item) => <button key={item} className={category === item ? 'selected' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
          {grouped.length ? <div className="notification-groups">{grouped.map(([label, group]) => <section className="notification-group" key={label}><h2>{label}<span>{group.length}</span></h2><div className="notification-list">{group.map((item) => <article key={item.id} className={`notification-item ${item.read ? 'is-read' : 'is-unread'}`}><button className="notification-main" onClick={() => openItem(item)}><NotificationIcon name={item.icon}/><span className="notification-copy"><span className="notification-title-row"><strong>{item.title}</strong>{!item.read && <i className="unread-dot"/>}</span><span className="notification-message">{item.message}</span><span className="notification-meta"><NotificationCategoryBadge category={item.category}/>{item.reference && <span className="notification-reference">{item.reference}</span>}<time dateTime={item.date}>{formatDate(item.date)}</time></span></span></button><button className="notification-dismiss" onClick={() => dismiss(item)} aria-label={`Dismiss ${item.title}`} title="Dismiss notification">×</button></article>)}</div></section>)}</div> : <NotificationEmptyState title={items.length ? (tab === 'Unread' ? 'You’re all caught up' : 'No matching notifications') : 'No notifications yet'} description={items.length ? 'Try changing your search or filters to see more updates.' : 'Updates about your requests to Pasonanca and its services will appear here.'} onClear={(query || category !== 'All categories' || tab !== 'All') ? () => { setQuery(''); setCategory('All categories'); setTab('All') } : null}/>}
        </section><footer className="resident-footer">Notifications help you stay informed. For urgent concerns, contact the Pasonanca barangay office.</footer>
      </div>
    </main>

    {detail && <div className="notification-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetail(null) }}><section className="notification-detail" role="dialog" aria-modal="true" aria-labelledby="notification-detail-title"><div className="notification-detail-header"><div><NotificationIcon name={detail.icon}/><NotificationCategoryBadge category={detail.category}/></div><button className="notification-close" onClick={() => setDetail(null)} aria-label="Close details">×</button></div><h2 id="notification-detail-title">{detail.title}</h2><p className="notification-detail-message">{detail.message}</p><dl className="notification-detail-facts"><div><dt>Received</dt><dd>{formatDate(detail.date, true)}</dd></div>{detail.reference && <div><dt>Reference number</dt><dd>{detail.reference}</dd></div>}{detail.status && <div><dt>Current status</dt><dd>{detail.status}</dd></div>}</dl>{detail.category === 'Document Requests' && <div className="notification-extra"><strong>Next steps</strong><p>Pasonanca barangay staff will contact you if additional information or an in-person verification is needed. Bring a valid ID when collecting an approved document.</p></div>}{detail.action && <button className="primary-button notification-detail-action" onClick={() => { const destination = detail.destination; setDetail(null); onNavigate?.(destination) }}>{detail.action} →</button>}</section></div>}

    {settingsOpen && <div className="notification-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false) }}><section className="notification-settings-panel" role="dialog" aria-modal="true" aria-labelledby="notification-settings-title"><div className="settings-heading"><div><p className="eyebrow">PREFERENCES</p><h2 id="notification-settings-title">Notification settings</h2><p>Choose how you receive Pasonanca updates.</p></div><button className="notification-close" onClick={() => setSettingsOpen(false)} aria-label="Close settings">×</button></div><h3>In-app notifications</h3><p className="settings-intro">Updates will continue to appear in your notification center.</p>{[['docs','Document request updates'],['complaints','Complaint and report updates'],['announcements','Announcements'],['account','Account and security notices']].map(([key,label]) => <label className="preference-row" key={`inapp-${key}`}><span>{label}<small>In-app</small></span><input type="checkbox" aria-label={`${label} in-app`} checked={settings.inApp[key]} onChange={() => toggleSetting('inApp',key)}/></label>)}<h3>Email notifications</h3><p className="settings-intro">Sent to <strong>{session?.user?.email || 'your account email'}</strong></p>{[['docs','Document request updates'],['complaints','Complaint and report updates'],['announcements','Announcements'],['account','Important account updates']].map(([key,label]) => <label className="preference-row" key={`email-${key}`}><span>{label}<small>Email</small></span><input type="checkbox" aria-label={`${label} email`} checked={settings.email[key]} onChange={() => toggleSetting('email',key)}/></label>)}<h3>SMS notifications</h3><p className="settings-intro">Registered mobile: <strong>On file in your resident profile</strong></p><label className="preference-row"><span>Important updates by SMS<small>Availability depends on system configuration; SMS may incur costs.</small></span><input type="checkbox" aria-label="Important updates by SMS" checked={settings.sms.important} onChange={() => toggleSetting('sms','important')}/></label><div className="settings-actions">{saved && <span role="status">Preferences saved</span>}<button className="secondary-button" onClick={() => setSettingsOpen(false)}>Close</button><button className="primary-button" onClick={saveSettings}>Save preferences</button></div></section></div>}
  </div>
}

