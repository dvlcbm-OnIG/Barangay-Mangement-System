import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase.js'
import './assistance.css'

const categories = ['Assistance from barangay officials', 'Barangay visit', 'Community assistance', 'Referral to another government office', 'Assistance for senior citizens', 'Assistance for persons with disabilities', 'Assistance for families in need', 'Other general inquiry']
const statuses = ['Submitted', 'Under Review', 'Action Required', 'Assigned', 'In Progress', 'Referred', 'Completed', 'Closed']
const maxFileSize = 10 * 1024 * 1024
const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
const prettyDate = (date) => date ? new Date(date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—'

export default function AssistancePage({ session, onBack }) {
  const [residentId, setResidentId] = useState(null)
  const [rows, setRows] = useState([])
  const [selected, setSelected] = useState(null)
  const [events, setEvents] = useState([])
  const [attachments, setAttachments] = useState([])
  const [files, setFiles] = useState([])
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [location, setLocation] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [busy, setBusy] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [step, setStep] = useState('list')
  const [receipt, setReceipt] = useState(null)

  const load = async (id) => {
    const { data, error: loadError } = await supabase.from('assistance_requests').select('id,tracking_number,category,description,status,assigned_to,assigned_personnel,preferred_date,preferred_time,visit_location,created_at,updated_at').eq('resident_id', id).order('created_at', { ascending: false })
    if (loadError) throw loadError
    setRows(data || [])
  }
  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const { data: profile, error: profileError } = await supabase.from('app_user_profiles').select('resident_id,role').eq('user_id', session.user.id).maybeSingle()
        if (profileError) throw profileError
        if (profile?.role !== 'resident' || !profile.resident_id) throw new Error('Your account is not linked to a resident profile.')
        if (active) { setResidentId(profile.resident_id); await load(profile.resident_id) }
      } catch (e) { if (active) setError(e.message || 'Requests could not be loaded.') }
      finally { if (active) setBusy(false) }
    })()
    return () => { active = false }
  }, [session.user.id])

  const filtered = useMemo(() => rows.filter((row) => (!statusFilter || row.status === statusFilter) && (!categoryFilter || row.category === categoryFilter)), [rows, statusFilter, categoryFilter])
  const openDetail = async (row) => {
    setSelected(row); setStep('detail'); setError('')
    try {
      const [eventResult, fileResult] = await Promise.all([
        supabase.from('assistance_request_events').select('id,event_type,status,message,created_at,actor_id').eq('request_id', row.id).eq('resident_visible', true).order('created_at'),
        supabase.from('assistance_request_attachments').select('id,file_name,object_path,content_type').eq('request_id', row.id).order('created_at'),
      ])
      if (eventResult.error) throw eventResult.error
      if (fileResult.error) throw fileResult.error
      setEvents(eventResult.data || []); setAttachments(fileResult.data || [])
    } catch (e) { setError(e.message || 'Request details could not be loaded.') }
  }
  const validateFiles = (nextFiles) => {
    const issue = nextFiles.find((file) => !allowedTypes.includes(file.type) || file.size > maxFileSize)
    if (issue) { setError(`${issue.name}: choose a JPG, PNG, WebP, or PDF file no larger than 10 MB.`); return false }
    if (nextFiles.length > 5) { setError('You can attach up to 5 files.'); return false }
    setError(''); setFiles(nextFiles); return true
  }
  const submit = async () => {
    setError('')
    if (!category || description.trim().length < 10) { setError('Choose a category and enter at least 10 characters in the description.'); setStep('form'); return }
    setUploading(true)
    let uploaded = []
    let createdRequest = null
    try {
      const { data: request, error: insertError } = await supabase.from('assistance_requests').insert({ resident_id: residentId, category, description: description.trim(), preferred_date: category === 'Barangay visit' ? date || null : null, preferred_time: category === 'Barangay visit' ? time || null : null, visit_location: category === 'Barangay visit' ? location.trim() || null : null }).select('id,tracking_number,category,description,status,created_at,updated_at').single()
      if (insertError) throw insertError
      createdRequest = request
      for (const [index, file] of files.entries()) {
        const path = `${residentId}/${request.id}/${crypto.randomUUID()}-${index}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
        const { error: uploadError } = await supabase.storage.from('assistance-private').upload(path, file, { contentType: file.type, upsert: false })
        if (uploadError) throw uploadError
        uploaded.push(path)
        const { error: metaError } = await supabase.from('assistance_request_attachments').insert({ request_id: request.id, object_path: path, file_name: file.name, content_type: file.type, size_bytes: file.size })
        if (metaError) throw metaError
      }
      setReceipt(request); await load(residentId); setSelected(request); setEvents([{ event_type: 'submitted', status: 'Submitted', message: 'Request received and awaiting review.', created_at: request.created_at }]); setAttachments([]); setFiles([]); setStep('success')
      setCategory(''); setDescription(''); setDate(''); setTime(''); setLocation('')
    } catch (e) {
      await Promise.all(uploaded.map((path) => supabase.storage.from('assistance-private').remove([path])))
      if (createdRequest) {
        setReceipt(createdRequest); await load(residentId); setSelected(createdRequest); setEvents([{ event_type: 'submitted', status: 'Submitted', message: 'Request received and awaiting review.', created_at: createdRequest.created_at }]); setStep('success')
        setError(`Your request was received as ${createdRequest.tracking_number}, but an attachment could not be uploaded. Open the request to continue tracking, then contact the barangay about the missing file.`)
      } else setError(e.message || 'Your request could not be submitted. Please try again.')
    } finally { setUploading(false) }
  }
  const download = async (file) => {
    const { data, error: downloadError } = await supabase.storage.from('assistance-private').createSignedUrl(file.object_path, 60)
    if (downloadError) { setError(downloadError.message); return }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  return <div className="resident-content assistance-page">
    <div className="assistance-toolbar"><button className="secondary-button" onClick={onBack}>← Portal home</button><span>Resident Portal <span className="crumb">/ Requests & Assistance</span></span></div>
    <header className="assistance-hero"><div><p className="eyebrow">Community support</p><h1>Requests & Assistance</h1><p>Ask the barangay for general help, a visit, community assistance, a referral, or information. Staff will review your request and share updates here.</p></div>{step === 'list' && <button className="primary-button" onClick={() => { setError(''); setStep('form') }}>＋ Submit a Request</button>}</header>
    <aside className="emergency-notice" role="note"><strong>Need urgent help?</strong> This portal is not monitored for immediate response. For emergencies, call your local emergency hotline or 911.</aside>
    {error && <p className="assistance-error" role="alert">{error}</p>}
    {busy ? <div className="assistance-panel" role="status">Loading your requests…</div> : null}
    {!busy && step === 'list' && <section className="assistance-panel"><div className="assistance-section-heading"><div><p className="eyebrow">Your history</p><h2>My requests</h2></div><div className="assistance-filters"><label>Status<select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="">All statuses</option>{statuses.map((item) => <option key={item}>{item}</option>)}</select></label><label>Category<select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label></div></div>
      {filtered.length === 0 ? <div className="assistance-empty"><span>✳</span><h3>{rows.length ? 'No requests match these filters' : 'No requests yet'}</h3><p>{rows.length ? 'Change a filter to see your requests.' : 'When you need help from the barangay, submit a request and track updates here.'}</p></div> : <div className="request-list">{filtered.map((row) => <button className="request-row" key={row.id} onClick={() => openDetail(row)}><span className="request-row-main"><strong>{row.category}</strong><span>{row.tracking_number} · Submitted {prettyDate(row.created_at)}</span><span>Assigned personnel: {row.assigned_personnel || (row.assigned_to ? 'Assigned' : 'Not yet assigned')} · Updated {prettyDate(row.updated_at)}</span></span><span className={`request-status status-${row.status.toLowerCase().replaceAll(' ', '-')}`}>{row.status}</span><span aria-hidden="true">›</span></button>)}</div>}</section>}
    {!busy && step === 'form' && <section className="assistance-panel"><div className="assistance-section-heading"><div><p className="eyebrow">New request</p><h2>Tell us how we can help</h2></div><button className="section-link" onClick={() => setStep('list')}>Cancel</button></div><div className="assistance-form">
      <label className="assistance-field">Request category <span className="required-mark">*</span><select required value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Choose a category</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="assistance-field">Description <span className="required-mark">*</span><textarea required minLength={10} maxLength={5000} rows={6} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Explain what help you need, relevant circumstances, and how the barangay can contact you through this portal account."/><small>{description.length}/5000 characters</small></label>
      {category === 'Barangay visit' && <fieldset className="visit-fields"><legend>Visit preferences <small>Subject to staff availability</small></legend><label className="assistance-field">Preferred date<input type="date" min={new Date().toISOString().slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)}/></label><label className="assistance-field">Preferred time<input type="time" value={time} onChange={(e) => setTime(e.target.value)}/></label><label className="assistance-field full-field">Visit location<input maxLength={300} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Address or landmark"/></label></fieldset>}
      <label className="assistance-field">Supporting attachments <span className="muted-label">(optional)</span><input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => validateFiles([...files, ...Array.from(e.target.files || [])])}/><small>JPG, PNG, WebP, or PDF · up to 10 MB each · 5 files maximum</small></label>
      {files.length > 0 && <ul className="selected-files">{files.map((file, i) => <li key={`${file.name}-${i}`}>{file.name} <span>{(file.size / 1024 / 1024).toFixed(1)} MB</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, ix) => ix !== i))}>Remove</button></li>)}</ul>}
      <p className="privacy-reminder"><strong>Privacy reminder</strong> Authorized barangay personnel will review this request. Include sensitive details only when they are needed to respond. Assistance, referrals, and visits depend on eligibility, procedures, and availability.</p>
      <button className="primary-button" disabled={description.trim().length < 10 || !category} onClick={() => { setError(''); setStep('review') }}>Review request</button>
    </div></section>}
    {!busy && step === 'review' && <section className="assistance-panel"><p className="eyebrow">Review before sending</p><h2>Check your request</h2><dl className="review-details"><dt>Category</dt><dd>{category}</dd><dt>Description</dt><dd>{description}</dd>{category === 'Barangay visit' && <><dt>Visit preference</dt><dd>{date || 'No date'} {time || ''}<br/>{location || 'No location provided'}</dd></>}<dt>Attachments</dt><dd>{files.length ? files.map((f) => f.name).join(', ') : 'None'}</dd></dl><div className="review-actions"><button className="secondary-button" onClick={() => setStep('form')}>Edit request</button><button className="primary-button" disabled={uploading} onClick={submit}>{uploading ? 'Uploading and submitting…' : 'Submit request'}</button></div></section>}
    {!busy && step === 'success' && <section className="assistance-panel assistance-success" role="status"><span className="success-icon">✓</span><p className="eyebrow">Request received</p><h2>Your request is awaiting review</h2><p>Keep this tracking number to follow updates. The barangay has not set a response time in this portal.</p><strong className="tracking-number">{receipt?.tracking_number}</strong><div><button className="primary-button" onClick={() => openDetail(receipt)}>View request and tracking</button><button className="secondary-button" onClick={() => setStep('list')}>Back to my requests</button></div></section>}
    {!busy && step === 'detail' && selected && <section className="assistance-panel"><button className="section-link" onClick={() => setStep('list')}>← My requests</button><div className="detail-heading"><div><p className="eyebrow">Request tracking</p><h2>{selected.category}</h2><strong className="tracking-number">{selected.tracking_number}</strong></div><span className="request-status">{selected.status}</span></div><dl className="review-details"><dt>Submitted</dt><dd>{prettyDate(selected.created_at)}</dd><dt>Assigned personnel</dt><dd>{selected.assigned_to ? 'Assigned by barangay staff' : 'Not yet assigned'}</dd><dt>Description</dt><dd>{selected.description}</dd>{selected.preferred_date && <><dt>Visit preference</dt><dd>{selected.preferred_date} {selected.preferred_time || ''}<br/>{selected.visit_location}</dd></>}</dl><h3>Attachments</h3>{attachments.length ? <ul className="selected-files">{attachments.map((file) => <li key={file.id}><span>{file.file_name}</span><button onClick={() => download(file)}>Open securely</button></li>)}</ul> : <p>No attachments submitted.</p>}<h3>Updates and responses</h3>{events.length ? <ol className="request-timeline">{events.map((event) => <li key={event.id || event.created_at}><time>{prettyDate(event.created_at)}</time><strong>{event.status || (event.event_type === 'response' ? 'Staff response' : 'Update')}</strong><p>{event.message}</p></li>)}</ol> : <p>There are no resident-visible updates yet.</p>}</section>}
  </div>
}
