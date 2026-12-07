import { useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase.js'
import ResidentSidebar from './ResidentSidebar.jsx'
import './DocumentServices.css'

const documents = [
  { id: 'clearance', name: 'Barangay Clearance', category: 'Personal Documents', icon: 'shield', description: 'An official document certifying that a resident has no recorded derogatory record within Pasonanca, subject to barangay verification.', purpose: 'Employment, general requirements, and other legal or administrative purposes.', requirements: ['Valid identification document'], fee: 'To be confirmed by Pasonanca', time: 'Processing estimate set by Pasonanca' },
  { id: 'residency', name: 'Certificate of Residency', category: 'Residency Documents', icon: 'home', description: 'Certifies that the applicant is a resident of Pasonanca.', purpose: 'School applications, employment, and other official requirements.', requirements: ['Valid identification document', 'Proof of residency, if requested'], fee: 'To be confirmed by Pasonanca', time: 'Processing estimate set by Pasonanca' },
  { id: 'indigency', name: 'Certificate of Indigency', category: 'Personal Documents', icon: 'heart', description: 'A certification for qualified residents requiring proof of financial circumstances for certain assistance or services.', purpose: 'Medical assistance, educational assistance, social welfare services, and other qualifying purposes.', requirements: ['Identification document', 'Supporting documents, if requested'], fee: 'To be confirmed by Pasonanca', time: 'Processing estimate set by Pasonanca' },
  { id: 'good-moral', name: 'Certificate of Good Moral Character', category: 'Personal Documents', icon: 'badge', description: 'A certification that may be issued based on available barangay records and applicable verification.', purpose: 'School applications and other requested requirements.', requirements: ['Valid identification document'], fee: 'To be confirmed by Pasonanca', time: 'Processing estimate set by Pasonanca' },
  { id: 'business', name: 'Business Clearance', category: 'Business Documents', icon: 'store', description: 'A Pasonanca barangay-level clearance associated with businesses operating within Pasonanca, where applicable.', purpose: 'Business registration or local business requirements.', requirements: ['Identification document', 'Business-related supporting documents'], fee: 'To be confirmed by Pasonanca', time: 'Processing estimate set by Pasonanca' },
  { id: 'other', name: 'Other Pasonanca Certifications', category: 'Other Certifications', icon: 'file', description: 'Request other certifications issued by Pasonanca that are not included in the standard list.', purpose: 'Tell us what certification you need and what it will be used for.', requirements: ['Requirements will be confirmed by Pasonanca barangay staff'], fee: 'To be confirmed by Pasonanca', time: 'Estimate provided after review' },
]
const categories = ['All categories', ...new Set(documents.map((item) => item.category))]
const purposes = ['Employment', 'School requirement', 'Medical assistance', 'Business requirement', 'Personal use', 'Other']
const fmtDate = (value) => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

function Icon({ name, size = 20 }) {
  const paths = {
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v12h14V9M9 21v-7h6v7"/></>,
    heart: <><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/><path d="M7 12h3l1.5-3 2 6 1.5-3H18"/></>,
    badge: <><circle cx="12" cy="8" r="6"/><path d="M8.2 13 7 22l5-3 5 3-1.2-9"/><path d="m9.5 8 1.6 1.6L14.5 6"/></>,
    store: <><path d="M3 10h18l-2-7H5l-2 7Z"/><path d="M5 10v11h14V10M9 21v-7h6v7"/></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    close: <path d="m18 6-12 12M6 6l12 12"/>,
    arrow: <path d="M5 12h14m-7-7 7 7-7 7"/>,
  }
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name] || paths.file}</svg>
}

function DocumentServices({ session, onSignOut, onBack, onNotifications, onNavigate }) {
  const [resident, setResident] = useState(null)
  const [residentId, setResidentId] = useState(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All categories')
  const [flowDoc, setFlowDoc] = useState(null)
  const [step, setStep] = useState(0)
  const [form, setForm] = useState({ purpose: '', otherPurpose: '', copies: '1', release: 'Pasonanca barangay office pickup' })
  const [files, setFiles] = useState([])
  const [submittedRequest, setSubmittedRequest] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [attachmentWarning, setAttachmentWarning] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [error, setError] = useState('')
  const [mobileNav, setMobileNav] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const { data: link, error: linkError } = await supabase.from('app_user_profiles').select('resident_id').eq('user_id', session.user.id).maybeSingle()
        if (linkError) throw linkError
        if (!link?.resident_id) throw new Error('This account is not linked to a resident profile.')
        const { data, error } = await supabase.from('residents').select('*').eq('id', link.resident_id).maybeSingle()
        if (error) throw error
        if (!data) throw new Error('Your resident profile could not be found.')
        if (active) { setResidentId(link.resident_id); setResident(data) }
      } catch (loadError) {
        if (active) setError(loadError.message || 'Your resident account could not be loaded.')
      }
    }
    void load()
    return () => { active = false }
  }, [session.user.id])

  const filtered = useMemo(() => documents.filter((doc) => (category === 'All categories' || doc.category === category) && `${doc.name} ${doc.description}`.toLowerCase().includes(search.toLowerCase().trim())), [search, category])
  const initials = (resident?.full_name || session.user.email || 'R').split(/[\s@.]+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const startRequest = (doc) => { setFlowDoc(doc); setStep(0); setError(''); setFiles([]); setAcknowledged(false); setSubmittedRequest(null); setAttachmentWarning('') }
  const closeFlow = () => { setFlowDoc(null); setSubmittedRequest(null); setStep(0); setError('') }
  const canContinue = () => {
    if (step === 0 && (!form.purpose || (form.purpose === 'Other' && !form.otherPurpose.trim()))) return 'Please provide the purpose of your request.'
    if (step === 1 && !residentId) return 'Your resident account could not be loaded. Refresh the page and try again.'
    return ''
  }
  const nextStep = () => { const issue = canContinue(); if (issue) { setError(issue); return }; setError(''); setStep((current) => Math.min(3, current + 1)) }
  const addFiles = (list) => { const accepted = [...list].filter((file) => /\.(pdf|jpg|jpeg|png)$/i.test(file.name) && file.size <= 10 * 1024 * 1024); if (accepted.length !== list.length) setError('Use PDF, JPG, or PNG files up to 10 MB each.'); else setError(''); setFiles((current) => [...current, ...accepted.map((file) => ({ file, id: `${file.name}-${file.lastModified}-${Math.random()}` }))]) }
  const submit = async () => {
    if (!acknowledged) { setError('Please confirm that the information provided is accurate.'); return }
    if (!residentId) { setError('Your resident account could not be loaded. Refresh the page and try again.'); return }
    setSubmitting(true)
    setError('')
    setAttachmentWarning('')
    try {
      const { data: requestRow, error: requestError } = await supabase.from('document_requests').insert({
        resident_id: residentId,
        document_type: flowDoc.name,
        date_requested: new Date().toISOString().slice(0, 10),
        status: 'Pending',
        purpose: form.purpose === 'Other' ? form.otherPurpose.trim() : form.purpose,
        copies: Number(form.copies),
        release_method: form.release,
      }).select('id, reference_number, document_type, created_at, status, purpose, copies, release_method').single()
      if (requestError) throw requestError
      let failedAttachment = false
      for (const { file } of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const objectPath = String(residentId) + '/' + String(requestRow.id) + '/' + crypto.randomUUID() + '-' + safeName
        const contentType = file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : /\.png$/i.test(file.name) ? 'image/png' : 'image/jpeg')
        const { error: uploadError } = await supabase.storage.from('document-request-evidence').upload(objectPath, file, { contentType, upsert: false })
        if (uploadError) { failedAttachment = true; break }
        const { error: metadataError } = await supabase.from('document_request_attachments').insert({
          request_id: requestRow.id, object_path: objectPath, file_name: file.name, content_type: contentType, file_size: file.size,
        })
        if (metadataError) { failedAttachment = true; break }
      }
      const request = {
        id: requestRow.reference_number || 'REQ-' + String(requestRow.id).padStart(8, '0'),
        document: requestRow.document_type,
        submittedAt: requestRow.created_at || new Date().toISOString(),
        status: requestRow.status,
        purpose: requestRow.purpose,
        copies: requestRow.copies,
        release: requestRow.release_method,
        attachments: files.map(({ file }) => ({ name: file.name, size: file.size, type: file.type })),
      }
      setSubmittedRequest(request)
      if (failedAttachment) setAttachmentWarning('Your request was received, but one or more files could not be attached. Please contact the Pasonanca barangay office to provide them.')
    } catch (submitError) {
      setError(submitError.message || 'Your document request could not be submitted.')
    } finally { setSubmitting(false) }
  }

  const viewRequests = () => { closeFlow(); onNavigate?.('transactions') }
  return <div className="resident-shell">
    <ResidentSidebar activePage="documents" mobileNavOpen={mobileNav} setMobileNavOpen={setMobileNav} onNavigate={(route) => {
      setMobileNav(false)
      if (onNavigate) onNavigate(route)
      else if (route === 'home') onBack?.()
      else if (route === 'notifications') onNotifications?.()
      else if (route === 'documents') document.getElementById('document-services')?.scrollIntoView({ behavior: 'smooth' })
      else if (route === 'transactions') document.getElementById('my-requests')?.scrollIntoView({ behavior: 'smooth' })
    }} onSignOut={onSignOut} />
    <main className="resident-main" id="document-services">
      <header className="resident-topbar"><button className="mobile-nav-toggle" onClick={() => setMobileNav((v) => !v)} aria-label="Toggle navigation">☰</button><span>Resident Portal <span className="crumb">/ Request Documents</span></span><button className="user-chip"><span className="avatar small-avatar">{initials}</span><span>{resident?.full_name || session.user.email || 'Resident'}</span></button></header>
      <div className="resident-content services-content">
        <div className="service-breadcrumb">Home <span>/</span> <strong>Request Documents</strong></div>
        <header className="service-page-heading"><div><p className="eyebrow">RESIDENT SERVICES</p><h1>Request Documents</h1><p>Choose a Pasonanca barangay document, check what you need, and submit your application online.</p></div><div className="verification-note"><span>i</span> Some applications may require verification or pickup at the Pasonanca barangay office.</div></header>
        <section className="service-section" aria-labelledby="catalog-title"><div className="section-heading"><div><p className="eyebrow">DOCUMENT CATALOG</p><h2 id="catalog-title">Find a document</h2></div><span className="catalog-count">{filtered.length} {filtered.length === 1 ? 'service' : 'services'}</span></div>
          <div className="service-filters"><label className="search-box"><Icon name="search" size={18}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search documents..." aria-label="Search documents"/>{search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><Icon name="close" size={15}/></button>}</label><select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">{categories.map((item) => <option key={item}>{item}</option>)}</select>{(category !== 'All categories' || search) && <button className="clear-filters" onClick={() => { setCategory('All categories'); setSearch('') }}>Clear filters</button>}</div>
          {filtered.length ? <div className="document-grid">{filtered.map((doc) => <article className="document-card" key={doc.id}><div className="document-card-top"><span className="document-icon"><Icon name={doc.icon} size={22}/></span><span className="document-category">{doc.category}</span></div><h3>{doc.name}</h3><p className="document-description">{doc.description}</p><div className="document-meta"><span><b>Typical use</b>{doc.purpose}</span><span><b>Requirements</b>{doc.requirements.length} item{doc.requirements.length === 1 ? '' : 's'} to prepare</span><span><b>Processing &amp; fee</b><small>{doc.time} · {doc.fee}</small></span></div><button className="primary-button document-cta" onClick={() => startRequest(doc)}>Request Document <Icon name="arrow" size={16}/></button></article>)}</div> : <div className="catalog-empty"><span className="empty-icon"><Icon name="search" size={23}/></span><h3>No documents found</h3><p>Try a different search or clear your filters to browse all services.</p><button className="secondary-button" onClick={() => { setCategory('All categories'); setSearch('') }}>Clear filters</button></div>}
        </section>

        <footer className="resident-footer">Need help with a document request? Contact the Pasonanca barangay office.</footer>
      </div>
    </main>

    {flowDoc && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) closeFlow() }}><section className="application-modal" role="dialog" aria-modal="true" aria-labelledby="application-title">
      {submittedRequest ? <div className="submission-success"><span className="success-icon"><Icon name="check" size={27}/></span><p className="eyebrow">APPLICATION RECEIVED</p><h2>Application submitted successfully.</h2><p>Your request is now in the Pasonanca review queue. Keep your reference number for tracking.</p>{attachmentWarning && <p className="workflow-error" role="alert">{attachmentWarning}</p>}<div className="reference-card"><span>REFERENCE NUMBER</span><strong>{submittedRequest.id}</strong><span>{submittedRequest.document} · {fmtDate(submittedRequest.submittedAt)}</span><em className="status-badge status-submitted">Submitted</em></div><div className="next-steps"><strong>What happens next?</strong><p>Barangay staff will review your application and attachments. We’ll update your request here if more information, verification, or an office visit is needed.</p><p>Pickup and payment instructions will be confirmed by Pasonanca if applicable.</p></div><div className="modal-actions"><button className="secondary-button" onClick={closeFlow}>Back to Document Services</button><button className="primary-button" onClick={viewRequests}>View My Requests</button></div></div> : <>
        <div className="modal-header"><div><p className="eyebrow">DOCUMENT APPLICATION</p><h2 id="application-title">{flowDoc.name}</h2></div><button className="icon-button" onClick={closeFlow} aria-label="Close application"><Icon name="close"/></button></div>
        <div className="step-indicator">{['Document', 'Account', 'Requirements', 'Review'].map((label, index) => <div className={`step-item ${step === index ? 'current' : ''} ${step > index ? 'done' : ''}`} key={label}><span>{step > index ? <Icon name="check" size={13}/> : index + 1}</span><small>{label}</small></div>)}</div>
        <div className="modal-body">
          {step === 0 && <div className="workflow-panel"><div className="selected-document"><span className="document-icon"><Icon name={flowDoc.icon}/></span><div><strong>{flowDoc.name}</strong><p>{flowDoc.description}</p></div></div><div className="form-grid"><label className="form-field form-field-wide">Purpose of request <span className="required-mark">*</span><select value={form.purpose} onChange={(e) => update('purpose', e.target.value)} required><option value="">Select a purpose</option>{purposes.map((purpose) => <option key={purpose}>{purpose}</option>)}</select></label>{form.purpose === 'Other' && <label className="form-field form-field-wide">Please specify <span className="required-mark">*</span><input value={form.otherPurpose} onChange={(e) => update('otherPurpose', e.target.value)} placeholder="Tell us what you need the document for"/></label>}<label className="form-field">Number of copies<select value={form.copies} onChange={(e) => update('copies', e.target.value)}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'copy' : 'copies'}</option>)}</select></label><label className="form-field">Release method<select value={form.release} onChange={(e) => update('release', e.target.value)}><option>Pasonanca barangay office pickup</option><option>Confirm with Pasonanca barangay staff</option></select></label></div><div className="config-info"><span>Processing: {flowDoc.time}</span><span>Fee: {flowDoc.fee}</span></div></div>}
           {step === 1 && <div className="workflow-panel"><div className="panel-intro"><h3>Resident account</h3><p>We’ll use the information already on your approved resident account. You don’t need to enter it again.</p></div>{resident ? <dl className="account-summary"><dt>Resident</dt><dd>{resident.full_name || [resident.first_name, resident.last_name].filter(Boolean).join(' ') || 'Name on account'}</dd><dt>Address</dt><dd>{resident.address || resident.house_street_purok || 'On file'}</dd><dt>Contact</dt><dd>{resident.contact_number || resident.mobile_number || 'On file'} · {session.user.email}</dd></dl> : <p>Loading your resident account…</p>}</div>}
          {step === 2 && <div className="workflow-panel"><div className="panel-intro"><h3>Requirements and attachments</h3><p>Requirements vary by document and may be confirmed by Pasonanca barangay staff during review.</p></div><ul className="requirement-list">{flowDoc.requirements.map((item) => <li key={item}><span className="requirement-check"><Icon name="check" size={14}/></span><span>{item}<small>Barangay staff may request additional documents.</small></span></li>)}</ul><label className="upload-zone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files) }}><input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => { addFiles(e.target.files); e.target.value = '' }}/><span className="upload-icon"><Icon name="upload" size={21}/></span><strong>Drop files here or <u>browse files</u></strong><small>PDF, JPG, or PNG · up to 10 MB per file (sample limit)</small></label>{files.length ? <div className="uploaded-files">{files.map(({ file, id }) => <div className="uploaded-file" key={id}><Icon name="file" size={18}/><span><strong>{file.name}</strong><small>{file.type || 'File'} · {(file.size / 1024 / 1024).toFixed(2)} MB</small></span><button className="icon-button" onClick={() => setFiles((current) => current.filter((item) => item.id !== id))} aria-label={`Remove ${file.name}`}><Icon name="close" size={16}/></button></div>)}</div> : <div className="no-files"><Icon name="file" size={16}/> No files attached yet. You can continue and provide files if available.</div>}<div className="prototype-note">Selected files are securely attached to this request and available to Pasonanca barangay staff.</div></div>}
          {step === 3 && <div className="workflow-panel"><div className="panel-intro"><h3>Review your application</h3><p>Please check your information before submitting.</p></div><div className="review-card"><div className="review-heading"><strong>Document information</strong><button onClick={() => setStep(0)}>Edit</button></div><dl><dt>Document</dt><dd>{flowDoc.name}</dd><dt>Purpose</dt><dd>{form.purpose === 'Other' ? form.otherPurpose : form.purpose}</dd><dt>Copies</dt><dd>{form.copies}</dd><dt>Release method</dt><dd>{form.release}</dd><dt>Processing / fee</dt><dd>{flowDoc.time}<br/>{flowDoc.fee}</dd></dl></div><div className="review-card"><div className="review-heading"><strong>Resident account</strong></div><dl><dt>Resident</dt><dd>{resident?.full_name || [resident?.first_name, resident?.last_name].filter(Boolean).join(' ') || 'Name on account'}</dd><dt>Contact</dt><dd>{resident?.contact_number || resident?.mobile_number || 'On file'} · {session.user.email}</dd></dl></div><div className="review-card"><div className="review-heading"><strong>Requirements and attachments</strong><button onClick={() => setStep(2)}>Edit</button></div><dl><dt>Requirements</dt><dd>{flowDoc.requirements.join('; ')}</dd><dt>Attached files</dt><dd>{files.length ? files.map((item) => item.file.name).join(', ') : 'No files attached'}</dd></dl></div><div className="pickup-info"><strong>Payment and pickup</strong><p>Fees and payment instructions will be confirmed by Pasonanca barangay staff. If approved, collect your document at the Pasonanca barangay office unless staff advise otherwise.</p></div><label className="terms-check"><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)}/><span>I confirm that the information provided is accurate and understand that staff may contact me for verification or additional requirements.</span></label></div>}
          {error && <p className="workflow-error" role="alert">{error}</p>}
        </div>
        {!submittedRequest && <div className="modal-footer"><button className="secondary-button" onClick={() => step ? (setStep(step - 1), setError('')) : closeFlow()}>{step ? 'Back' : 'Cancel'}</button>{step < 3 ? <button className="primary-button" onClick={nextStep}>Continue <Icon name="arrow" size={16}/></button> : <button className="primary-button" onClick={submit} disabled={submitting}>{submitting ? "Submitting…" : "Submit Application"} <Icon name="arrow" size={16}/></button>}</div>}
      </>}
    </section></div>}

  </div>
}

export default DocumentServices
