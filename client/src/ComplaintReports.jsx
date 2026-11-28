import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase.js'
import ResidentSidebar from './ResidentSidebar.jsx'
import './ComplaintReports.css'

const categories = ['Noise complaint', 'Neighborhood dispute', 'Public disturbance', 'Improper waste disposal', 'Road obstruction', 'Damaged streetlight', 'Stray animal', 'Public infrastructure concern', 'Safety concern', 'Other community issue']
const statuses = ['Submitted', 'Under Review', 'Action Required', 'Scheduled', 'In Progress', 'Resolved', 'Closed']
const meanings = { Submitted: 'The report was successfully received.', 'Under Review': 'Barangay officials are reviewing the report.', 'Action Required': 'You need to provide additional information.', Scheduled: 'A meeting or other action has been scheduled.', 'In Progress': 'The barangay is actively handling the report.', Resolved: 'The complaint has been addressed.', Closed: 'The transaction has been formally closed.' }
const maxBytes = 50 * 1024 * 1024
const accepted = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'application/pdf', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
const dateText = (value) => value ? new Date(value).toLocaleString() : '-'
const localDateTimeNow = () => {
  const now = new Date()
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset())
  return now.toISOString().slice(0, 16)
}

export default function ComplaintReports({ session, onSignOut, onBack, onDocuments, onNotifications, onAssistance, onTransactions, onAppointments, onProfile, onResidentReview, onNavigate }) {
  const [profile, setProfile] = useState(null)
  const [reports, setReports] = useState([])
  const [selected, setSelected] = useState(null)
  const [activity, setActivity] = useState([])
  const [files, setFiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [query, setQuery] = useState('')
  const [view, setView] = useState('list')
  const [detailFiles, setDetailFiles] = useState([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [reviewData, setReviewData] = useState(null)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const load = useCallback(async () => {
    const { data: p, error: pe } = await supabase.from('app_user_profiles').select('role,resident_id').eq('user_id', session.user.id).maybeSingle()
    if (pe) { setError(pe.message); setLoading(false); return }
    setProfile(p)
    let q = supabase.from('complaints').select('id,complaint_id,complaint_type,subject,description,status,incident_location,incident_at,created_at,updated_at,identity_restricted,scheduled_at,scheduled_instructions,resolution_details,closure_note').order('created_at', { ascending: false })
    if (p?.role === 'resident') q = q.eq('resident_id', p.resident_id)
    const { data, error: e } = await q
    if (e) setError(e.message); else setReports(data || [])
    setLoading(false)
  }, [session.user.id])
  // This effect starts the asynchronous initial data fetch; all state updates happen after its Supabase requests resolve.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load() }, [load])

  const openReport = async (report) => {
    setSelected(report); setView('detail'); setError(''); setDetailFiles([]); setDetailLoading(true)
    const [timeline, docs] = await Promise.all([
      supabase.from('complaint_activity').select('*').eq('complaint_id', report.id).order('created_at'),
      supabase.from('complaint_attachments').select('*').eq('complaint_id', report.id),
    ])
    if (timeline.error || docs.error) { setError((timeline.error || docs.error).message); setDetailLoading(false); return }
    setActivity(timeline.data || [])
    const signed = await Promise.all((docs.data || []).map(async (item) => {
      const { data } = await supabase.storage.from('complaint-evidence').createSignedUrl(item.object_path, 120)
      return { ...item, url: data?.signedUrl }
    }))
    setDetailFiles(signed)
    setDetailLoading(false)
  }
  const filtered = useMemo(() => reports.filter((r) => {
    const submitted = r.created_at?.slice(0, 10) || ''
    return (!statusFilter || r.status === statusFilter) && (!categoryFilter || r.complaint_type === categoryFilter)
      && (!fromDate || submitted >= fromDate) && (!toDate || submitted <= toDate)
      && `${r.complaint_id} ${r.complaint_type} ${r.subject}`.toLowerCase().includes(query.toLowerCase())
  }), [reports, statusFilter, categoryFilter, fromDate, toDate, query])
  const fileChange = (event) => {
    const chosen = Array.from(event.target.files || [])
    const extensions = ['jpg', 'jpeg', 'png', 'webp', 'mp4', 'mov', 'pdf', 'txt', 'doc', 'docx']
    const invalid = chosen.find((f) => (!accepted.includes(f.type) && !extensions.includes(f.name.split('.').pop()?.toLowerCase())) || f.size > maxBytes)
    if (invalid) { setError(`${invalid.name}: use a supported image, video, or document up to 50 MB.`); event.target.value = ''; return }
    setError(''); setFiles(chosen)
  }
  const submit = async (event) => {
    event.preventDefault(); setError(''); setSuccess('')
    const form = event.currentTarget
    if (!form.reportValidity()) return
    const fd = new FormData(form)
    if (fd.get('incident_at') && new Date(fd.get('incident_at')).getTime() > Date.now()) { setError('The incident date and time cannot be in the future.'); return }
    if (!reviewing) {
      setReviewData({ category: fd.get('category'), description: fd.get('description'), location: fd.get('location'), incident: fd.get('time_unknown') ? 'Exact date and time unknown' : fd.get('incident_at') ? dateText(fd.get('incident_at')) : 'Not provided', involved: fd.get('involved_persons') || 'Not provided', identity: fd.get('identity_restricted') ? 'Request identity restriction' : 'No restriction requested', attachments: files.map((f) => f.name) })
      setReviewing(true)
      return
    }
    setBusy(true)
    try {
      const incidentAt = fd.get('time_unknown') === 'on' ? null : fd.get('incident_at') || null
      const payload = { resident_id: profile.resident_id, complainant_name: session.user.user_metadata?.full_name || session.user.email, complainant_contact: null, complaint_type: fd.get('category'), subject: fd.get('category'), description: fd.get('description').trim(), incident_location: fd.get('location').trim(), incident_at: incidentAt, incident_time_unknown: fd.get('time_unknown') === 'on', involved_persons: fd.get('involved_persons') || null, identity_restricted: fd.get('identity_restricted') === 'on', status: 'Submitted', priority: 'Medium' }
      const { data: report, error: insertError } = await supabase.from('complaints').insert(payload).select('id,complaint_id,complaint_type,subject,description,status,incident_location,incident_at,created_at,updated_at,identity_restricted').single()
      if (insertError) throw insertError
      for (const file of files) {
        const path = `${session.user.id}/${report.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, '_')}`
        const { error: uploadError } = await supabase.storage.from('complaint-evidence').upload(path, file, { contentType: file.type, upsert: false })
        if (uploadError) throw new Error(`Report received as ${report.complaint_id}, but ${file.name} could not upload: ${uploadError.message}`)
        const { error: recordError } = await supabase.from('complaint_attachments').insert({ complaint_id: report.id, object_path: path, file_name: file.name, content_type: file.type, file_size: file.size })
        if (recordError) throw recordError
      }
      form.reset(); setFiles([]); setReviewing(false); setReviewData(null); setSelected(report); setSuccess(`Report ${report.complaint_id} was received and is awaiting review.`); await load(); setView('confirmation')
    } catch (e) { setError(e.message || 'Your report could not be submitted. Your entries are still on the form.') }
    finally { setBusy(false) }
  }
  const sendReply = async (event) => {
    event.preventDefault(); const body = new FormData(event.currentTarget).get('reply')?.toString().trim(); if (!body) return
    setBusy(true); setError('')
    const { error: e } = await supabase.from('complaint_activity').insert({ complaint_id: selected.id, actor_id: session.user.id, actor_label: 'Resident', activity_type: 'resident_reply', body, resident_visible: true })
    if (e) setError(e.message); else { event.currentTarget.reset(); await openReport(selected) }
    setBusy(false)
  }
  const updateStatus = async (event) => {
    event.preventDefault(); const fd = new FormData(event.currentTarget); const next = fd.get('status'); const note = String(fd.get('staff_message') || '').trim();
    if (next === 'Scheduled' && (!fd.get('scheduled_at') || !String(fd.get('schedule_note') || '').trim())) { setError('Add a meeting or action date and instructions before setting the status to Scheduled.'); return }
    if (next === 'Scheduled' && new Date(fd.get('scheduled_at')).getTime() < Date.now()) { setError('The scheduled date and time must be in the future.'); return }
    if (next === 'Resolved' && !String(fd.get('resolution') || '').trim()) { setError('Add resolution details before marking this report Resolved.'); return }
    if (next === 'Closed' && !String(fd.get('closure') || '').trim()) { setError('Add a closure note before closing this report.'); return }
    if (next !== selected.status && !window.confirm(`Confirm changing this report status to ${next}?`)) return
    setBusy(true); setError('')
    try {
      const patch = { status: next, updated_at: new Date().toISOString() }
      if (next === 'Scheduled') { patch.scheduled_at = fd.get('scheduled_at'); patch.scheduled_instructions = fd.get('schedule_note') }
      if (next === 'Resolved') patch.resolution_details = fd.get('resolution')
      if (next === 'Closed') patch.closure_note = fd.get('closure')
      const { error: ue } = await supabase.from('complaints').update(patch).eq('id', selected.id); if (ue) throw ue
      const actType = next === 'Scheduled' ? 'schedule' : next === 'Resolved' ? 'resolution' : next === 'Closed' ? 'closure' : note ? 'message' : 'status'
      const body = next === 'Scheduled' ? `${dateText(patch.scheduled_at)} · ${patch.scheduled_instructions || ''}` : next === 'Resolved' ? patch.resolution_details : next === 'Closed' ? patch.closure_note : note || meanings[next]
      const { error: ae } = await supabase.from('complaint_activity').insert({ complaint_id: selected.id, actor_id: session.user.id, actor_label: session.user.email || 'Barangay staff', activity_type: actType, body, from_status: selected.status, to_status: next, resident_visible: actType !== 'internal_note' })
      if (ae) throw ae
      const privateNote = String(fd.get('internal_note') || '').trim()
      if (privateNote) {
        const { error: noteError } = await supabase.from('complaint_activity').insert({ complaint_id: selected.id, actor_id: session.user.id, actor_label: session.user.email || 'Barangay staff', activity_type: 'internal_note', body: privateNote, resident_visible: false })
        if (noteError) throw noteError
      }
      await load(); const latest = { ...selected, ...patch }; await openReport(latest)
    } catch (e) { setError(e.message || 'The report could not be updated.') } finally { setBusy(false) }
  }

  return <div className="resident-shell reports-shell">
    {!profile || profile?.role === 'resident' ? <ResidentSidebar activePage="complaints" mobileNavOpen={mobileNavOpen} setMobileNavOpen={setMobileNavOpen} onNavigate={onNavigate} onSignOut={onSignOut} /> : <aside className="resident-sidebar"><a className="brand" href="#home"><span className="brand-mark"><span>BP</span></span><span>Barangay Portal<small>Staff tools</small></span></a><p className="nav-label">REVIEW</p><nav aria-label="Staff report navigation"><button className="resident-nav-link" onClick={() => onBack?.()}>Portal Home</button><a className="resident-nav-link active" href="#reports">Report management</a><button className="resident-nav-link" onClick={onResidentReview}>Resident profile review</button></nav><button className="resident-nav-link logout-link" onClick={onSignOut}>Sign out</button></aside>}
    <main className="resident-main"><header className="resident-topbar">{(!profile || profile?.role === 'resident') && <button className="mobile-menu-button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation">☰</button>}<span>Resident Portal <span className="crumb">/ {profile?.role === 'resident' ? 'Report an Issue' : 'Staff report management'}</span></span><span>{session.user.email}</span>{profile?.role !== 'resident' && <button className="section-link" onClick={onResidentReview}>Resident profile review</button>}</header><div className="resident-content reports-content" id="reports">
      <div className="emergency-callout" role="note"><strong>Emergencies need immediate help?</strong><span>This portal is for non-emergency reports and is not monitored for immediate response. Call <a href="tel:911">911</a> for police, fire, or medical emergencies.</span></div>
      {error && <p className="dashboard-error" role="alert">{error}</p>}{success && <p className="report-success" role="status">{success}</p>}
      {view === 'confirmation' && selected ? <section className="report-panel confirmation-panel"><span className="confirmation-icon" aria-hidden="true">-</span><p className="eyebrow">Report received</p><h1>Your report is awaiting review</h1><p>Keep this reference number to track updates from the barangay.</p><div className="reference-box"><span>Reference number</span><strong>{selected.complaint_id}</strong><Status status="Submitted" /></div><button className="report-primary" onClick={() => { void openReport(selected) }}>View report tracking</button><button className="report-link-button" onClick={() => { setReviewing(false); setReviewData(null); setView('form'); setSuccess('') }}>Submit another report</button></section> : view === 'form' ? <section className="report-panel"><button className="report-back" onClick={() => { setReviewing(false); setReviewData(null); setView('list') }}>-s</button><p className="eyebrow">Non-emergency reporting</p><h1>Report an issue</h1><p className="section-intro">Share what happened and where. Barangay staff will review your report and may contact you for more information.</p><form className="report-form" onSubmit={submit}>
        {reviewing && <div className="review-summary" role="region" aria-label="Review report details"><h2>Review your report</h2><p>Please check the details before submitting.</p><Detail label="Category" value={reviewData?.category} /><Detail label="Description" value={reviewData?.description} /><Detail label="Location" value={reviewData?.location} /><Detail label="Incident date" value={reviewData?.incident} /><Detail label="Involved persons" value={reviewData?.involved} /><Detail label="Identity preference" value={reviewData?.identity} /><Detail label="Attachments" value={reviewData?.attachments?.join(', ') || 'None'} /><button type="button" className="report-link-button" onClick={() => setReviewing(false)}>Edit report details</button></div>}
        <label>Complaint category <span className="required-mark">*</span><select name="category" required defaultValue=""><option value="" disabled>Select a category</option>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>What happened? <span className="required-mark">*</span><textarea name="description" required minLength="15" maxLength="5000" placeholder="Explain what happened and include relevant details." /></label>
        <label>Where did it happen? <span className="required-mark">*</span><input name="location" required maxLength="500" placeholder="Address, landmark, or location description" /></label>
        <label>Date and time of incident<input name="incident_at" type="datetime-local" max={localDateTimeNow()} /></label><label className="check-field"><input type="checkbox" name="time_unknown" /> I do not know the exact date or time</label>
        <label>Involved persons <span className="field-hint">Optional. Include names or descriptions only when relevant.</span><textarea name="involved_persons" maxLength="1000" /></label>
        <label>Evidence attachments <span className="field-hint">Optional - </span><input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,application/pdf,text/plain,.doc,.docx" onChange={fileChange} />{files.length > 0 && <span className="selected-files">{files.map((f) => `${f.name} (${(f.size / 1024 / 1024).toFixed(1)} MB)`).join(' - ' )}</span>}</label>
        {busy && files.length > 0 && <div className="upload-progress" role="status"><span>Uploading evidence-</span><progress aria-label="Evidence upload in progress" /></div>}
        <label className="check-field"><input type="checkbox" name="identity_restricted" /> Request that my identity be restricted from public view</label><p className="field-hint privacy-hint">This is a request subject to barangay handling rules, not a guarantee of anonymity. Authorized officials may need your information to process the report.</p>
        <label className="check-field acknowledgement"><input type="checkbox" required /> I confirm this information is accurate to the best of my knowledge and understand emergencies should be reported through 911.</label>
        <div className="report-form-actions"><button className="report-primary" disabled={busy}>{busy ? (files.length ? 'Uploading and submitting…' : 'Submitting…') : 'Review and submit report'}</button></div>
      </form></section> : view === 'detail' && selected ? <section className="report-panel"><button className="report-back" onClick={() => setView('list')}>← Back to reports</button><div className="detail-title"><div><p className="eyebrow">Report tracking</p><h1>{selected.complaint_id}</h1><p>{selected.complaint_type}</p></div><Status status={selected.status} /></div><p className="status-meaning">{meanings[selected.status] || selected.status} · Last updated {dateText(selected.updated_at)}</p><div className="detail-grid"><Detail label="Description" value={selected.description} /><Detail label="Location" value={selected.incident_location} /><Detail label="Incident date" value={selected.incident_time_unknown ? 'Approximate time unknown' : dateText(selected.incident_at)} /><Detail label="Submitted" value={dateText(selected.created_at)} /><Detail label="Identity preference" value={selected.identity_restricted ? 'Restricted from public view requested' : 'No restriction requested'} />{selected.scheduled_at && <Detail label="Scheduled action" value={`${dateText(selected.scheduled_at)}${selected.scheduled_instructions ? ` · ${selected.scheduled_instructions}` : ''}`} />}{selected.resolution_details && <Detail label="Resolution" value={selected.resolution_details} />}{selected.closure_note && <Detail label="Closure note" value={selected.closure_note} />}</div>
        {detailFiles.length > 0 && <div className="timeline"><h2>Attachments</h2>{detailFiles.map((f) => <p key={f.id}>{f.url ? <a href={f.url} target="_blank" rel="noreferrer">{f.file_name}</a> : f.file_name} · {(f.file_size / 1024 / 1024).toFixed(1)} MB</p>)}</div>}
        <div className="timeline"><h2>Activity history</h2>{detailLoading ? <p className="empty-state" role="status">Loading report history…</p> : activity.length ? activity.map((item) => <article className="timeline-item" key={item.id}><span className="timeline-dot"/><div><strong>{item.activity_type === 'internal_note' ? 'Internal staff note (staff only)' : item.to_status ? `${item.from_status || 'Report'} → ${item.to_status}` : item.activity_type === 'resident_reply' ? 'Your reply' : item.activity_type === 'schedule' ? 'Scheduled action' : 'Message from barangay staff'}</strong><time>{dateText(item.created_at)}</time>{item.body && <p>{item.body}</p>}</div></article>) : <p className="empty-state">No updates yet. Your report was received on {dateText(selected.created_at)}.</p>}</div>
        {selected.status === 'Action Required' && profile?.role === 'resident' && <form className="reply-form" onSubmit={sendReply}><h2>Provide more information</h2><label>Your response<textarea name="reply" required maxLength="3000" placeholder="Add the information requested by barangay staff." /></label><button className="report-primary" disabled={busy}>Send information</button></form>}
        {profile?.role !== 'resident' && <form className="staff-update" onSubmit={updateStatus}><h2>Staff actions</h2><label>Update status<select name="status" defaultValue={selected.status}>{statuses.map((s) => <option key={s}>{s}</option>)}</select></label><label>Resident-facing message / request<textarea name="staff_message" placeholder="Visible to the resident. Leave blank for status-only update." /></label><label>Internal staff note<textarea name="internal_note" placeholder="Staff only. (Internal note saving is separate from resident messages.)" /></label><label>Meeting or action date<input name="scheduled_at" type="datetime-local" /></label><label>Schedule instructions<textarea name="schedule_note" /></label><label>Resolution details (required to resolve)<textarea name="resolution" /></label><label>Closure note (required to close)<textarea name="closure" /></label><button className="report-primary" disabled={busy}>Save staff update</button></form>}
      </section> : <><section className="reports-hero"><div><p className="eyebrow">Barangay Client Portal</p><h1>{profile?.role === 'resident' ? 'Report an issue' : 'Community reports'}</h1><p>Reports are reviewed by barangay officials. You can follow status updates and reply if more information is requested.</p></div>{profile?.role === 'resident' && <button className="report-primary" onClick={() => { setView('form'); setSuccess(''); setError('') }}>ï¼‹ Start a report</button>}</section>
        <section className="report-panel"><div className="list-heading"><div><p className="eyebrow">Your submissions</p><h2>{profile?.role === 'resident' ? 'My reports' : 'All reports'}</h2></div></div><div className="report-filters"><label>Search reference or category<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search reports" /></label><label>Filter by status<select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="">All statuses</option>{statuses.map((s) => <option key={s}>{s}</option>)}</select></label>{profile?.role !== 'resident' && <label>Filter by category<select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}><option value="">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>}<label>Submitted from<input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></label><label>Submitted to<input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} /></label></div>
      {loading ? <p className="empty-state" role="status">Loading reports…</p> : error && !reports.length ? <p className="dashboard-error">{error}</p> : filtered.length ? <div className="report-list">{filtered.map((r) => <button className="report-row" key={r.id} onClick={() => void openReport(r)}><span className="report-row-main"><strong>{r.complaint_id}</strong><span>{r.complaint_type} · {r.incident_location || r.subject}</span><small>Submitted {dateText(r.created_at)} · Updated {dateText(r.updated_at)}</small></span><span className="report-row-end"><Status status={r.status} /><span>View details →</span></span></button>)}</div> : <p className="empty-state">{reports.length ? 'No reports match your search.' : 'You have not submitted any reports yet. Start a report when you are ready.'}</p>}</section></>}
      <footer className="resident-footer">For emergencies, call 911. The portal is not an emergency response service.</footer>
    </div></main></div>
}

function Status({ status }) { return <span className={`report-status status-${(status || 'Submitted').toLowerCase().replaceAll(' ', '-')}`}>{status}<span className="sr-only">: {meanings[status]}</span></span> }
function Detail({ label, value }) { return <div className="detail-item"><span>{label}</span><p>{value || '—'}</p></div> }
