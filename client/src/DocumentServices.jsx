import { useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase.js'
import ResidentSidebar from './ResidentSidebar.jsx'
import './DocumentServices.css'

const documents = [
  { id: 'clearance', name: 'Barangay Clearance', category: 'Personal Documents', icon: 'shield', description: 'An official document certifying that a resident has no recorded derogatory record within the barangay, subject to barangay verification.', purpose: 'Employment, general requirements, and other legal or administrative purposes.', requirements: ['Valid identification document'], fee: 'To be confirmed by the barangay', time: 'Processing estimate set by the barangay' },
  { id: 'residency', name: 'Certificate of Residency', category: 'Residency Documents', icon: 'home', description: 'Certifies that the applicant is a resident of the barangay.', purpose: 'School applications, employment, and other official requirements.', requirements: ['Valid identification document', 'Proof of residency, if requested'], fee: 'To be confirmed by the barangay', time: 'Processing estimate set by the barangay' },
  { id: 'indigency', name: 'Certificate of Indigency', category: 'Personal Documents', icon: 'heart', description: 'A certification for qualified residents requiring proof of financial circumstances for certain assistance or services.', purpose: 'Medical assistance, educational assistance, social welfare services, and other qualifying purposes.', requirements: ['Identification document', 'Supporting documents, if requested'], fee: 'To be confirmed by the barangay', time: 'Processing estimate set by the barangay' },
  { id: 'good-moral', name: 'Certificate of Good Moral Character', category: 'Personal Documents', icon: 'badge', description: 'A certification that may be issued based on available barangay records and applicable verification.', purpose: 'School applications and other requested requirements.', requirements: ['Valid identification document'], fee: 'To be confirmed by the barangay', time: 'Processing estimate set by the barangay' },
  { id: 'business', name: 'Business Clearance', category: 'Business Documents', icon: 'store', description: 'A barangay-level clearance associated with businesses operating within the barangay, where applicable.', purpose: 'Business registration or local business requirements.', requirements: ['Identification document', 'Business-related supporting documents'], fee: 'To be confirmed by the barangay', time: 'Processing estimate set by the barangay' },
  { id: 'other', name: 'Other Barangay Certifications', category: 'Other Certifications', icon: 'file', description: 'Request other certifications issued by the barangay that are not included in the standard list.', purpose: 'Tell us what certification you need and what it will be used for.', requirements: ['Requirements will be confirmed by barangay staff'], fee: 'To be confirmed by the barangay', time: 'Estimate provided after review' },
]
const categories = ['All categories', ...new Set(documents.map((item) => item.category))]
const purposes = ['Employment', 'School requirement', 'Medical assistance', 'Business requirement', 'Personal use', 'Other']
const statusClass = (value) => (value || 'Submitted').toLowerCase().replaceAll(' ', '-')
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
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All categories')
  const [flowDoc, setFlowDoc] = useState(null)
  const [step, setStep] = useState(0)
  const [form, setForm] = useState({ purpose: '', otherPurpose: '', copies: '1', release: 'Barangay office pickup', fullName: '', birthdate: '', address: '', phone: '', email: '' })
  const [files, setFiles] = useState([])
  const [requests, setRequests] = useState(() => { try { return JSON.parse(localStorage.getItem('resident-document-requests') || '[]') } catch { return [] } })
  const [selectedRequest, setSelectedRequest] = useState(null)
  const [submittedRequest, setSubmittedRequest] = useState(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [error, setError] = useState('')
  const [mobileNav, setMobileNav] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const { data: link } = await supabase.from('app_user_profiles').select('resident_id').eq('user_id', session.user.id).maybeSingle()
        if (!link?.resident_id) return
        const { data } = await supabase.from('residents').select('full_name, first_name, last_name, date_of_birth, house_street_purok, mobile_number').eq('id', link.resident_id).maybeSingle()
        if (active && data) {
          setResident(data)
          setForm((prev) => ({ ...prev, fullName: data.full_name || [data.first_name, data.last_name].filter(Boolean).join(' '), birthdate: data.date_of_birth || '', address: data.house_street_purok || '', phone: data.mobile_number || '', email: session.user.email || '' }))
        }
      } catch { /* profile details are optional in the prototype */ }
    }
    void load()
    return () => { active = false }
  }, [session.user.id, session.user.email])

  const filtered = useMemo(() => documents.filter((doc) => (category === 'All categories' || doc.category === category) && `${doc.name} ${doc.description}`.toLowerCase().includes(search.toLowerCase().trim())), [search, category])
  const initials = (resident?.full_name || session.user.email || 'R').split(/[\s@.]+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const startRequest = (doc) => { setFlowDoc(doc); setStep(0); setError(''); setFiles([]); setAcknowledged(false); setSubmittedRequest(null) }
  const closeFlow = () => { setFlowDoc(null); setSubmittedRequest(null); setStep(0); setError('') }
  const canContinue = () => {
    if (step === 0 && (!form.purpose || (form.purpose === 'Other' && !form.otherPurpose.trim()))) return 'Please provide the purpose of your request.'
    if (step === 1 && (!form.fullName.trim() || !form.address.trim() || !form.phone.trim() || !form.email.trim())) return 'Complete the required applicant information before continuing.'
    return ''
  }
  const nextStep = () => { const issue = canContinue(); if (issue) { setError(issue); return }; setError(''); setStep((current) => Math.min(3, current + 1)) }
  const addFiles = (list) => { const accepted = [...list].filter((file) => /\.(pdf|jpg|jpeg|png)$/i.test(file.name) && file.size <= 10 * 1024 * 1024); if (accepted.length !== list.length) setError('Use PDF, JPG, or PNG files up to 10 MB each.'); else setError(''); setFiles((current) => [...current, ...accepted.map((file) => ({ file, id: `${file.name}-${file.lastModified}-${Math.random()}` }))]) }
  const submit = () => {
    if (!acknowledged) { setError('Please confirm that the information provided is accurate.'); return }
    const request = { id: `BRG-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, document: flowDoc.name, docId: flowDoc.id, submittedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), status: 'Submitted', purpose: form.purpose === 'Other' ? form.otherPurpose : form.purpose, copies: form.copies, release: form.release, applicant: { fullName: form.fullName, birthdate: form.birthdate, address: form.address, phone: form.phone, email: form.email }, attachments: files.map(({ file }) => ({ name: file.name, size: file.size, type: file.type })), remarks: '', payment: 'To be confirmed', timeline: ['Application Submitted'] }
    const updated = [request, ...requests]
    setRequests(updated); localStorage.setItem('resident-document-requests', JSON.stringify(updated)); setSubmittedRequest(request); setError('')
  }

  const viewRequests = () => { closeFlow(); document.getElementById('my-requests')?.scrollIntoView({ behavior: 'smooth' }) }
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
      <header className="resident-topbar"><button className="mobile-nav-toggle" onClick={() => setMobileNav((v) => !v)} aria-label="Toggle navigation">☰</button><span>Resident Portal <span className="crumb">/ Document Services</span></span><button className="user-chip"><span className="avatar small-avatar">{initials}</span><span>{resident?.full_name || session.user.email || 'Resident'}</span></button></header>
      <div className="resident-content services-content">
        <div className="service-breadcrumb">Dashboard <span>/</span> <strong>Document Services</strong></div>
        <header className="service-page-heading"><div><p className="eyebrow">RESIDENT SERVICES</p><h1>Barangay Document Services</h1><p>Request official barangay documents online without unnecessary trips to the barangay office.</p></div><div className="verification-note"><span>i</span> Some applications may require verification or physical pickup.</div></header>
        <section className="service-banner"><div><span className="banner-kicker">A simpler way to get started</span><h2>Request your documents online</h2><p>Choose the document you need, review the requirements, and submit your application conveniently through the resident portal.</p><div className="banner-note"><span>i</span> Some documents may require in-person verification or pickup.</div></div><div className="banner-art" aria-hidden="true"><div className="art-sheet"><Icon name="file" size={36}/><i/><i/><i/></div><span className="art-seal"><Icon name="check" size={19}/></span></div></section>

        <section className="service-section" aria-labelledby="catalog-title"><div className="section-heading"><div><p className="eyebrow">DOCUMENT CATALOG</p><h2 id="catalog-title">Find a document</h2></div><span className="catalog-count">{filtered.length} {filtered.length === 1 ? 'service' : 'services'}</span></div>
          <div className="service-filters"><label className="search-box"><Icon name="search" size={18}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search documents..." aria-label="Search documents"/>{search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><Icon name="close" size={15}/></button>}</label><select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">{categories.map((item) => <option key={item}>{item}</option>)}</select>{(category !== 'All categories' || search) && <button className="clear-filters" onClick={() => { setCategory('All categories'); setSearch('') }}>Clear filters</button>}</div>
          {filtered.length ? <div className="document-grid">{filtered.map((doc) => <article className="document-card" key={doc.id}><div className="document-card-top"><span className="document-icon"><Icon name={doc.icon} size={22}/></span><span className="document-category">{doc.category}</span></div><h3>{doc.name}</h3><p className="document-description">{doc.description}</p><div className="document-meta"><span><b>Typical use</b>{doc.purpose}</span><span><b>Requirements</b>{doc.requirements.length} item{doc.requirements.length === 1 ? '' : 's'} to prepare</span><span><b>Processing &amp; fee</b><small>{doc.time} · {doc.fee}</small></span></div><button className="primary-button document-cta" onClick={() => startRequest(doc)}>Request Document <Icon name="arrow" size={16}/></button></article>)}</div> : <div className="catalog-empty"><span className="empty-icon"><Icon name="search" size={23}/></span><h3>No documents found</h3><p>Try a different search or clear your filters to browse all services.</p><button className="secondary-button" onClick={() => { setCategory('All categories'); setSearch('') }}>Clear filters</button></div>}
        </section>

        <section className="service-section requests-section" id="my-requests"><div className="section-heading"><div><p className="eyebrow">APPLICATION TRACKING</p><h2>My recent requests</h2></div><span className="catalog-count">{requests.length} {requests.length === 1 ? 'application' : 'applications'}</span></div>
          {requests.length ? <div className="request-list">{requests.map((request) => <article className="request-row" key={request.id}><span className="request-icon"><Icon name="file" size={19}/></span><div className="request-main"><strong>{request.document}</strong><span>{request.id} · Submitted {fmtDate(request.submittedAt)}</span></div><span className={`status-badge status-${statusClass(request.status)}`}>{request.status}</span><span className="request-updated">Updated {fmtDate(request.updatedAt)}</span><button className="text-action" onClick={() => setSelectedRequest(request)}>View details <Icon name="arrow" size={14}/></button></article>)}</div> : <div className="requests-empty"><span className="empty-icon"><Icon name="file" size={23}/></span><div><h3>No recent applications</h3><p>Your submitted document requests and their progress will appear here.</p></div><button className="text-action" onClick={() => document.getElementById('catalog-title')?.scrollIntoView({ behavior: 'smooth' })}>Browse documents <Icon name="arrow" size={14}/></button></div>}
        </section>
        <footer className="resident-footer">Need help with a document request? Contact your barangay office.</footer>
      </div>
    </main>

    {flowDoc && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) closeFlow() }}><section className="application-modal" role="dialog" aria-modal="true" aria-labelledby="application-title">
      {submittedRequest ? <div className="submission-success"><span className="success-icon"><Icon name="check" size={27}/></span><p className="eyebrow">APPLICATION RECEIVED</p><h2>Application submitted successfully.</h2><p>Your request is now in the barangay review queue. Keep your reference number for tracking.</p><div className="reference-card"><span>REFERENCE NUMBER</span><strong>{submittedRequest.id}</strong><span>{submittedRequest.document} · {fmtDate(submittedRequest.submittedAt)}</span><em className="status-badge status-submitted">Submitted</em></div><div className="next-steps"><strong>What happens next?</strong><p>Barangay staff will review your application and attachments. We’ll update your request here if more information, verification, or an office visit is needed.</p><p>Pickup and payment instructions will be confirmed by the barangay if applicable.</p></div><div className="modal-actions"><button className="secondary-button" onClick={closeFlow}>Back to Document Services</button><button className="primary-button" onClick={viewRequests}>View My Requests</button></div></div> : <>
        <div className="modal-header"><div><p className="eyebrow">DOCUMENT APPLICATION</p><h2 id="application-title">{flowDoc.name}</h2></div><button className="icon-button" onClick={closeFlow} aria-label="Close application"><Icon name="close"/></button></div>
        <div className="step-indicator">{['Document', 'Applicant', 'Requirements', 'Review'].map((label, index) => <div className={`step-item ${step === index ? 'current' : ''} ${step > index ? 'done' : ''}`} key={label}><span>{step > index ? <Icon name="check" size={13}/> : index + 1}</span><small>{label}</small></div>)}</div>
        <div className="modal-body">
          {step === 0 && <div className="workflow-panel"><div className="selected-document"><span className="document-icon"><Icon name={flowDoc.icon}/></span><div><strong>{flowDoc.name}</strong><p>{flowDoc.description}</p></div></div><div className="form-grid"><label className="form-field form-field-wide">Purpose of request <span className="required-mark">*</span><select value={form.purpose} onChange={(e) => update('purpose', e.target.value)} required><option value="">Select a purpose</option>{purposes.map((purpose) => <option key={purpose}>{purpose}</option>)}</select></label>{form.purpose === 'Other' && <label className="form-field form-field-wide">Please specify <span className="required-mark">*</span><input value={form.otherPurpose} onChange={(e) => update('otherPurpose', e.target.value)} placeholder="Tell us what you need the document for"/></label>}<label className="form-field">Number of copies<select value={form.copies} onChange={(e) => update('copies', e.target.value)}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'copy' : 'copies'}</option>)}</select></label><label className="form-field">Release method<select value={form.release} onChange={(e) => update('release', e.target.value)}><option>Barangay office pickup</option><option>Confirm with barangay staff</option></select></label></div><div className="config-info"><span>Processing: {flowDoc.time}</span><span>Fee: {flowDoc.fee}</span></div></div>}
          {step === 1 && <div className="workflow-panel"><div className="panel-intro"><h3>Applicant information</h3><p>Review the details for this application. Information available in your resident profile is prefilled.</p></div><div className="form-grid"><label className="form-field form-field-wide">Full name <span className="required-mark">*</span><input value={form.fullName} onChange={(e) => update('fullName', e.target.value)} placeholder="Your complete name" required/></label><label className="form-field">Birthdate <span className="muted-label">Optional</span><input type="date" value={form.birthdate} onChange={(e) => update('birthdate', e.target.value)}/></label><label className="form-field form-field-wide">Address <span className="required-mark">*</span><input value={form.address} onChange={(e) => update('address', e.target.value)} placeholder="House no., street, purok" required/></label><label className="form-field">Contact number <span className="required-mark">*</span><input value={form.phone} onChange={(e) => update('phone', e.target.value)} placeholder="09XX XXX XXXX" required/></label><label className="form-field">Email address <span className="required-mark">*</span><input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} placeholder="you@example.com" required/></label></div><p className="privacy-note">Your information will be used to process this barangay document request.</p></div>}
          {step === 2 && <div className="workflow-panel"><div className="panel-intro"><h3>Requirements and attachments</h3><p>Requirements vary by document and may be confirmed by barangay staff during review.</p></div><ul className="requirement-list">{flowDoc.requirements.map((item) => <li key={item}><span className="requirement-check"><Icon name="check" size={14}/></span><span>{item}<small>Barangay staff may request additional documents.</small></span></li>)}</ul><label className="upload-zone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files) }}><input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => { addFiles(e.target.files); e.target.value = '' }}/><span className="upload-icon"><Icon name="upload" size={21}/></span><strong>Drop files here or <u>browse files</u></strong><small>PDF, JPG, or PNG · up to 10 MB per file (sample limit)</small></label>{files.length ? <div className="uploaded-files">{files.map(({ file, id }) => <div className="uploaded-file" key={id}><Icon name="file" size={18}/><span><strong>{file.name}</strong><small>{file.type || 'File'} · {(file.size / 1024 / 1024).toFixed(2)} MB</small></span><button className="icon-button" onClick={() => setFiles((current) => current.filter((item) => item.id !== id))} aria-label={`Remove ${file.name}`}><Icon name="close" size={16}/></button></div>)}</div> : <div className="no-files"><Icon name="file" size={16}/> No files attached yet. You can continue and provide files if available.</div>}<div className="prototype-note">File selection is a frontend prototype. Attachments are not uploaded to a server.</div></div>}
          {step === 3 && <div className="workflow-panel"><div className="panel-intro"><h3>Review your application</h3><p>Please check your information before submitting.</p></div><div className="review-card"><div className="review-heading"><strong>Document information</strong><button onClick={() => setStep(0)}>Edit</button></div><dl><dt>Document</dt><dd>{flowDoc.name}</dd><dt>Purpose</dt><dd>{form.purpose === 'Other' ? form.otherPurpose : form.purpose}</dd><dt>Copies</dt><dd>{form.copies}</dd><dt>Release method</dt><dd>{form.release}</dd><dt>Processing / fee</dt><dd>{flowDoc.time}<br/>{flowDoc.fee}</dd></dl></div><div className="review-card"><div className="review-heading"><strong>Applicant information</strong><button onClick={() => setStep(1)}>Edit</button></div><dl><dt>Full name</dt><dd>{form.fullName}</dd><dt>Address</dt><dd>{form.address}</dd><dt>Contact</dt><dd>{form.phone} · {form.email}</dd></dl></div><div className="review-card"><div className="review-heading"><strong>Requirements and attachments</strong><button onClick={() => setStep(2)}>Edit</button></div><dl><dt>Requirements</dt><dd>{flowDoc.requirements.join('; ')}</dd><dt>Attached files</dt><dd>{files.length ? files.map((item) => item.file.name).join(', ') : 'No files attached'}</dd></dl></div><div className="pickup-info"><strong>Payment and pickup</strong><p>Fees and payment instructions will be confirmed by barangay staff. If approved, collect your document at the barangay office unless staff advise otherwise.</p></div><label className="terms-check"><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)}/><span>I confirm that the information provided is accurate and understand that staff may contact me for verification or additional requirements.</span></label></div>}
          {error && <p className="workflow-error" role="alert">{error}</p>}
        </div>
        {!submittedRequest && <div className="modal-footer"><button className="secondary-button" onClick={() => step ? (setStep(step - 1), setError('')) : closeFlow()}>{step ? 'Back' : 'Cancel'}</button>{step < 3 ? <button className="primary-button" onClick={nextStep}>Continue <Icon name="arrow" size={16}/></button> : <button className="primary-button" onClick={submit}>Submit Application <Icon name="arrow" size={16}/></button>}</div>}
      </>}
    </section></div>}

    {selectedRequest && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setSelectedRequest(null) }}><section className="application-modal detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title"><div className="modal-header"><div><p className="eyebrow">APPLICATION DETAILS</p><h2 id="detail-title">{selectedRequest.document}</h2></div><button className="icon-button" onClick={() => setSelectedRequest(null)} aria-label="Close details"><Icon name="close"/></button></div><div className="detail-reference"><span>{selectedRequest.id}</span><span className={`status-badge status-${statusClass(selectedRequest.status)}`}>{selectedRequest.status}</span></div><div className="timeline"><div className="timeline-item completed"><span><Icon name="check" size={14}/></span><div><strong>Application submitted</strong><small>{fmtDate(selectedRequest.submittedAt)} · Request received</small></div></div><div className="timeline-item current"><span>2</span><div><strong>Barangay review</strong><small>Staff will review your information and attachments.</small></div></div>{['Decision and document preparation', 'Ready for pickup', 'Released'].map((label, index) => <div className="timeline-item" key={label}><span>{index + 3}</span><div><strong>{label}</strong><small>Updates will appear here as your application progresses.</small></div></div>)}</div><div className="detail-grid"><div><span>Application date</span><strong>{fmtDate(selectedRequest.submittedAt)}</strong></div><div><span>Purpose</span><strong>{selectedRequest.purpose}</strong></div><div><span>Copies</span><strong>{selectedRequest.copies}</strong></div><div><span>Payment</span><strong>{selectedRequest.payment || 'To be confirmed'}</strong></div></div><div className="pickup-info"><strong>Release instructions</strong><p>{selectedRequest.release}. Payment and pickup requirements, if any, will be confirmed after review.</p></div><div className="modal-footer"><button className="secondary-button" onClick={() => setSelectedRequest(null)}>Close</button></div></section></div>}
  </div>
}

export default DocumentServices
