import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../../lib/supabase.js'
import ResidentSidebar from '../../../ResidentSidebar.jsx'
import '../transactions.css'
import '../actions.css'

const date = (value, withTime = false) => value ? new Date(value).toLocaleString(undefined, withTime
  ? { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }
  : { month: 'short', day: 'numeric', year: 'numeric' }) : '—'

function badgeClass(status = '') {
  const value = status.toLowerCase()
  if (/reject|cancel|closed/.test(value)) return 'tx-badge danger'
  if (/approv|resolved|complete|released/.test(value)) return 'tx-badge success'
  if (/review|process|validat|scheduled/.test(value)) return 'tx-badge info'
  return 'tx-badge pending'
}

export default function TransactionsPage({ session, onBack, onSignOut, onNavigate, onServiceNavigate }) {
  const [items, setItems] = useState([])
  const [selected, setSelected] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [type, setType] = useState('all')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('newest')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true); setError('')
      try {
        const { data: profile, error: profileError } = await supabase.from('app_user_profiles').select('resident_id, role').eq('user_id', session.user.id).maybeSingle()
        if (profileError) throw profileError
        if (profile?.role !== 'resident' || !profile.resident_id) throw new Error('This account is not linked to a resident profile.')
        const [complaints, documents, assistance, appointments] = await Promise.all([
          supabase.from('complaints').select('id, complaint_id, subject, complaint_type, description, status, created_at, updated_at, resolved_at, incident_location, scheduled_at, scheduled_instructions, resolution_details, closure_note').eq('resident_id', profile.resident_id),
          supabase.from('document_requests').select('id, reference_number, document_type, date_requested, status, created_at, updated_at').eq('resident_id', profile.resident_id),
          supabase.from('assistance_requests').select('id, tracking_number, category, description, status, created_at, updated_at, preferred_date, preferred_time, visit_location').eq('resident_id', profile.resident_id),
          supabase.from('appointments').select('id, reference, status, purpose, resident_instructions, created_at, updated_at, appointment_types(name), appointment_availability(available_date, starts_at, ends_at, location)').eq('resident_id', profile.resident_id),
        ])
        if (complaints.error) throw complaints.error
        if (documents.error) throw documents.error
        if (assistance.error) throw assistance.error
        if (appointments.error) throw appointments.error
        const records = [
          ...(complaints.data || []).map((row) => ({ ...row, service: 'complaint', name: row.subject || row.complaint_type || 'Complaint', reference: row.complaint_id || `CMP-${String(row.id).padStart(8, '0')}`, submitted: row.created_at, updated: row.updated_at || row.created_at, href: '#complaints' })),
          ...(documents.data || []).map((row) => ({ ...row, service: 'document_request', name: row.document_type || 'Document request', reference: row.reference_number || `REQ-${String(row.id).padStart(8, '0')}`, submitted: row.created_at || row.date_requested, updated: row.updated_at || row.created_at || row.date_requested, href: '#documents' })),
          ...(assistance.data || []).map((row) => ({ ...row, service: 'assistance', name: row.category || 'Assistance request', reference: row.tracking_number, submitted: row.created_at, updated: row.updated_at || row.created_at, href: '#assistance' })),
          ...(appointments.data || []).map((row) => ({ ...row, service: 'appointment', name: row.appointment_types?.name || 'Appointment', reference: row.reference, submitted: row.created_at, updated: row.updated_at || row.created_at, appointment: row.appointment_availability, href: '#appointments' })),
        ]
        if (active) setItems(records)
      } catch (loadError) { if (active) setError(loadError.message || 'Transactions could not be loaded.') }
      finally { if (active) setLoading(false) }
    }
    void load()
    return () => { active = false }
  }, [session.user.id])

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase()
    return items.filter((item) => (!search || item.name.toLowerCase().includes(search) || item.reference.toLowerCase().includes(search)) && (type === 'all' || item.service === type) && (status === 'all' || item.status === status))
      .sort((a, b) => sort === 'oldest' ? new Date(a.submitted) - new Date(b.submitted) : sort === 'updated' ? new Date(b.updated) - new Date(a.updated) : new Date(b.submitted) - new Date(a.submitted))
  }, [items, query, type, status, sort])

  async function openDetail(item) {
    setSelected(item); setHistory([])
    const sources = {
      complaint: () => supabase.from('complaint_activity').select('to_status, body, created_at, activity_type').eq('complaint_id', item.id).eq('resident_visible', true).order('created_at'),
      assistance: () => supabase.from('assistance_request_events').select('status, message, created_at, event_type').eq('request_id', item.id).eq('resident_visible', true).order('created_at'),
      appointment: () => supabase.from('appointment_change_history').select('action, created_at').eq('appointment_id', item.id).order('created_at'),
      document_request: () => supabase.from('transaction_status_history').select('status, resident_message, created_at').eq('service_type', item.service).eq('record_id', item.id).order('created_at'),
    }
    const { data, error: historyError } = await sources[item.service]()
    if (!historyError) setHistory((data || []).map((entry) => ({ ...entry, status: entry.status || entry.to_status || entry.action || entry.event_type || 'Update', resident_message: entry.resident_message || entry.body || entry.message })))
  }
  const clear = () => { setQuery(''); setType('all'); setStatus('all'); setSort('newest') }
  const statuses = [...new Set(items.map((item) => item.status).filter(Boolean))]

  return <div className="resident-shell">
    <ResidentSidebar activePage="transactions" mobileNavOpen={mobileNavOpen} setMobileNavOpen={setMobileNavOpen} onNavigate={onNavigate} onSignOut={onSignOut}/>
    <main className="resident-main"><header className="resident-topbar"><button className="mobile-menu-button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation">☰</button><span>Resident Portal <span className="crumb">/ My Transactions{selected ? ' / Details' : ''}</span></span><button className="user-chip" onClick={onBack}>Back to portal</button></header>
      <div className="resident-content tx-content">
        {selected ? <>
          <button className="tx-back" onClick={() => setSelected(null)}>← All transactions</button>
          <section className="tx-detail-head"><div><p className="eyebrow">Transaction details</p><h1>{selected.name}</h1><p className="tx-reference">Reference number <strong>{selected.reference}</strong></p></div><div className="tx-state"><span className={badgeClass(selected.status)}>{selected.status || 'Submitted'}</span>{selected.status === 'Action Required' && <strong>Resident action required</strong>}</div></section>
          <div className="tx-detail-grid"><section className="tx-panel"><h2>Overview</h2><dl className="tx-facts"><div><dt>Submitted</dt><dd>{date(selected.submitted, true)}</dd></div><div><dt>Last updated</dt><dd>{date(selected.updated, true)}</dd></div>{selected.service === 'complaint' && <><div><dt>Complaint type</dt><dd>{selected.complaint_type || '—'}</dd></div><div className="wide"><dt>Description</dt><dd>{selected.description || '—'}</dd></div>{selected.incident_location && <div><dt>Location</dt><dd>{selected.incident_location}</dd></div>}{selected.scheduled_at && <div><dt>Scheduled</dt><dd>{date(selected.scheduled_at, true)}</dd></div>}{selected.scheduled_instructions && <div className="wide"><dt>Barangay instructions</dt><dd>{selected.scheduled_instructions}</dd></div>}{selected.resolution_details && <div className="wide"><dt>Resolution</dt><dd>{selected.resolution_details}</dd></div>}{selected.closure_note && <div className="wide"><dt>Update</dt><dd>{selected.closure_note}</dd></div>}</>}{selected.service === 'document_request' && <div><dt>Document requested</dt><dd>{selected.document_type || '—'}</dd></div>}{selected.service === 'assistance' && <><div><dt>Request category</dt><dd>{selected.category}</dd></div><div className="wide"><dt>Details</dt><dd>{selected.description}</dd></div>{selected.preferred_date && <div><dt>Preferred visit</dt><dd>{selected.preferred_date} {selected.preferred_time || ''}</dd></div>}{selected.visit_location && <div><dt>Visit location</dt><dd>{selected.visit_location}</dd></div>}</>}{selected.service === 'appointment' && <><div><dt>Appointment date</dt><dd>{selected.appointment?.available_date ? date(`${selected.appointment.available_date}T${selected.appointment.starts_at}`, true) : '—'}</dd></div><div><dt>Time</dt><dd>{selected.appointment?.starts_at || '—'}{selected.appointment?.ends_at ? `–${selected.appointment.ends_at}` : ''}</dd></div><div><dt>Location</dt><dd>{selected.appointment?.location || '—'}</dd></div><div><dt>Purpose</dt><dd>{selected.purpose || '—'}</dd></div>{selected.resident_instructions && <div className="wide"><dt>Instructions</dt><dd>{selected.resident_instructions}</dd></div>}</>}</dl><button className="tx-service-link" onClick={() => onServiceNavigate?.(selected.service)}>Open dedicated service page →</button></section>
            <section className="tx-panel"><h2>Status timeline</h2>{history.length ? <ol className="tx-timeline">{history.map((entry, index) => <li key={`${entry.created_at}-${index}`}><span className="timeline-marker"/><div><strong>{entry.status}</strong><time>{date(entry.created_at, true)}</time>{entry.resident_message && <p>{entry.resident_message}</p>}</div></li>)}</ol> : <div className="tx-empty">{selected.status || 'Submitted'}<p>History is recorded from the service workflow as updates are made.</p></div>}</section></div>
          {selected.status === 'Action Required' && <button className="tx-action-needed" onClick={() => onServiceNavigate?.(selected.service)}>Respond to barangay request →</button>}
          <p className="tx-privacy-note">Only updates and information released for resident viewing appear here.</p>
        </> : <>
          <div className="tx-page-heading"><div><p className="eyebrow">Service tracking</p><h1>My Transactions</h1><p>Track your document requests and complaints in one place.</p></div><span className="tx-count">{items.length} {items.length === 1 ? 'transaction' : 'transactions'}</span></div>
          <section className="tx-filters" aria-label="Search and filter transactions"><label className="tx-search"><span>Search</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or reference number" /></label><label><span>Type</span><select value={type} onChange={(event) => setType(event.target.value)}><option value="all">All types</option><option value="document_request">Document requests</option><option value="complaint">Complaints</option><option value="assistance">Assistance requests</option><option value="appointment">Appointments</option></select></label><label><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option>{statuses.map((value) => <option key={value}>{value}</option>)}</select></label><label><span>Sort by</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="updated">Recently updated</option></select></label><button className="tx-clear" onClick={clear}>Clear filters</button></section>
          {loading ? <div className="tx-empty" role="status">Loading your transactions…</div> : error ? <div className="tx-empty tx-error" role="alert">{error}<button onClick={() => window.location.reload()}>Retry</button></div> : filtered.length ? <div className="tx-list">{filtered.map((item) => <article className="tx-row" key={`${item.service}-${item.id}`}><div className="tx-row-main"><div className="tx-row-title"><h2>{item.name}</h2><span className={badgeClass(item.status)}>{item.status || 'Submitted'}</span></div><p className="tx-reference">{item.reference}</p>{item.service === 'appointment' && item.appointment && <p className="tx-appointment-preview">Appointment · {date(`${item.appointment.available_date}T${item.appointment.starts_at}`, true)} · {item.appointment.location}</p>}<div className="tx-row-meta"><span><b>Submitted</b>{date(item.submitted)}</span><span><b>Last update</b>{date(item.updated)}</span></div></div><button className="tx-open" onClick={() => void openDetail(item)}>View details <span aria-hidden="true">→</span></button></article>)}</div> : <div className="tx-empty"><strong>{items.length ? 'No matching transactions' : 'No transactions yet'}</strong><p>{items.length ? 'Try another search or clear your filters.' : 'Your document requests, complaints, assistance requests, and appointments will appear here when submitted.'}</p>{items.length > 0 && <button onClick={clear}>Clear filters</button>}</div>}
        </>}
      </div>
    </main>
  </div>
}
