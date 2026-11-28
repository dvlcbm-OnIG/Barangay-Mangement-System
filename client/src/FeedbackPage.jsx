import { useEffect, useMemo, useState } from 'react'
import ResidentSidebar from './ResidentSidebar.jsx'
import './Feedback.css'

const serviceTransactions = [
  { title: 'Barangay Clearance', reference: 'BR-2026-00124', type: 'Document service', completed: '2026-11-20' },
  { title: 'Certificate of Residency', reference: 'BR-2026-00118', type: 'Document service', completed: '2026-11-15' },
  { title: 'Complaint Resolution', reference: 'CR-2026-00032', type: 'Complaint', completed: '2026-11-08' },
  { title: 'Assistance Request', reference: 'AR-2026-00021', type: 'Community assistance', completed: '2026-10-29' },
]
const suggestionCategories = ['Service Improvement', 'Community Programs', 'Facilities', 'Accessibility', 'Digital Services', 'Other']
const issueCategories = ['Login & Account', 'Document Requests', 'Complaints & Reports', 'Notifications', 'Navigation', 'Uploads', 'Other Technical Issues']
const maxCommentLength = 600

const iconPaths = {
  message: <><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-4-.9L3 21l1.9-5.5a8.4 8.4 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8z"/><path d="M8 12h8M8 16h5"/></>,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3z"/>,
  bulb: <><path d="M9 18h6M10 22h4M8.3 14.5A6 6 0 1 1 15.7 14.5C14.8 15.2 14 16 14 18h-4c0-2-.8-2.8-1.7-3.5z"/></>,
  bug: <><path d="M8 8 6 6M16 8l2-2M9 3h6M12 3v3M6 13H3M21 13h-3M6 18l-2 2M18 18l2 2"/><rect x="7" y="6" width="10" height="15" rx="5"/><path d="M7 12h10M7 16h10"/></>,
  check: <><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/></>,
  send: <><path d="m22 2-7 20-4-9-9-4 20-7z"/><path d="M22 2 11 13"/></>,
  clipboard: <><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 10h6M9 14h6M9 18h3"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
  close: <><path d="m18 6-12 12M6 6l12 12"/></>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></>,
  file: <><path d="M7 3h8l5 5v13H7z"/><path d="M15 3v6h5M10 14h7M10 18h5"/></>,
  pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2"/></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
}

function Icon({ name, size = 18, className = '' }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[name]}</svg>
}

function RatingStars({ value, onChange, readOnly = false, label = 'Service rating' }) {
  const [hovered, setHovered] = useState(0)
  const active = hovered || value
  return <div className={`rating-stars ${readOnly ? 'read-only' : ''}`} role={readOnly ? 'img' : 'group'} aria-label={readOnly ? `${value} out of 5 stars` : label} onMouseLeave={() => setHovered(0)}>
    {[1, 2, 3, 4, 5].map((star) => readOnly
      ? <span key={star} className={star <= value ? 'star selected' : 'star'} aria-hidden="true">★</span>
      : <button key={star} type="button" className={`star ${star <= active ? 'selected' : ''}`} aria-label={`${star} star${star === 1 ? '' : 's'}`} aria-pressed={value === star} onMouseEnter={() => setHovered(star)} onFocus={() => setHovered(star)} onBlur={() => setHovered(0)} onClick={() => onChange(star)}>★</button>)}
  </div>
}

function FeedbackEmptyState({ icon = 'clipboard', title, children, action }) {
  return <div className="feedback-empty"><span className="feedback-empty-icon"><Icon name={icon} size={22}/></span><strong>{title}</strong><p>{children}</p>{action}</div>
}

function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const onKeyDown = (event) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKeyDown)
    document.body.classList.add('feedback-modal-open')
    return () => { document.removeEventListener('keydown', onKeyDown); document.body.classList.remove('feedback-modal-open') }
  }, [onClose])
  return <div className="feedback-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className={`feedback-modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}><header className="feedback-modal-header"><div><span className="feedback-modal-kicker">RESIDENT FEEDBACK</span><h2>{title}</h2></div><button type="button" className="feedback-icon-button" onClick={onClose} aria-label="Close dialog"><Icon name="close"/></button></header>{children}</section></div>
}

function TransactionCard({ transaction, rated, onRate, onView }) {
  return <article className="feedback-transaction-card"><div className="transaction-card-top"><span className="transaction-card-icon"><Icon name="file" size={19}/></span><span className="completed-pill"><Icon name="check" size={13}/>Completed</span></div><h3>{transaction.title}</h3><span className="transaction-type">{transaction.type}</span><div className="transaction-reference">{transaction.reference}</div><div className="transaction-date"><Icon name="clock" size={14}/>Completed {formatDate(transaction.completed)}</div><div className="transaction-card-bottom"><span className={`feedback-status ${rated ? 'rated' : ''}`}><i/>{rated ? 'Feedback submitted' : 'Not yet rated'}</span><button className={rated ? 'text-action' : 'button-secondary'} onClick={rated ? onView : onRate}>{rated ? 'View feedback' : 'Rate service'}{!rated && <Icon name="arrow" size={14}/>}</button></div></article>
}

function formatDate(value) {
  return value ? new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'
}

function categoryLabel(entry) {
  return entry.kind === 'service' ? 'Service rating' : entry.kind === 'suggestion' ? 'Suggestion' : 'Portal problem'
}

export default function FeedbackPage({ onSignOut, onNavigate, session }) {
  const storageKey = `barangay-resident-feedback-v1:${session?.user?.id || 'demo'}`
  const [entries, setEntries] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageKey) || '[]') } catch { return [] }
  })
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [modal, setModal] = useState(null)
  const [detail, setDetail] = useState(null)
  const [confirmation, setConfirmation] = useState(null)
  const [query, setQuery] = useState('')
  const [historyFilter, setHistoryFilter] = useState('All')
  const [serviceRating, setServiceRating] = useState(0)
  const [serviceStep, setServiceStep] = useState(1)
  const [serviceForm, setServiceForm] = useState({ answers: {}, comments: '', suggestions: '' })
  const [suggestionForm, setSuggestionForm] = useState({ category: '', title: '', description: '', fileName: '' })
  const [problemForm, setProblemForm] = useState({ category: '', title: '', description: '', page: '', device: '', fileName: '' })
  const [formError, setFormError] = useState('')

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(entries)) } catch { /* Keep the form usable if local storage is unavailable. */ }
  }, [entries, storageKey])

  const ratedRefs = useMemo(() => new Set(entries.filter((item) => item.kind === 'service').map((item) => item.transactionRef)), [entries])
  const filteredEntries = useMemo(() => entries.filter((item) => {
    const matchesType = historyFilter === 'All' || categoryLabel(item) === historyFilter
    const term = query.trim().toLowerCase()
    const matchesSearch = !term || `${item.title} ${item.transactionRef || ''} ${item.category || ''} ${item.description || item.comments || ''}`.toLowerCase().includes(term)
    return matchesType && matchesSearch
  }).sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt)), [entries, historyFilter, query])

  const openServiceForm = (transaction) => {
    setServiceRating(0); setServiceStep(1); setServiceForm({ answers: {}, comments: '', suggestions: '' }); setFormError(''); setModal({ type: 'service', transaction })
  }
  const closeModal = () => { setModal(null); setFormError('') }
  const updateServiceForm = (key, value) => setServiceForm((current) => ({ ...current, [key]: value }))
  const updateAnswer = (question, value) => setServiceForm((current) => ({ ...current, answers: { ...current.answers, [question]: value } }))

  const saveEntry = (entry) => {
    const complete = { id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, submittedAt: new Date().toISOString(), status: 'Submitted', ...entry }
    setEntries((current) => [complete, ...current])
    setModal(null)
    setConfirmation(complete)
    setFormError('')
  }

  const submitService = () => {
    if (!serviceRating) { setFormError('Choose a star rating to continue.'); setServiceStep(1); return }
    const transaction = modal.transaction
    saveEntry({ kind: 'service', title: transaction.title, transactionRef: transaction.reference, transactionType: transaction.type, completedAt: transaction.completed, rating: serviceRating, answers: serviceForm.answers, comments: serviceForm.comments.trim(), suggestions: serviceForm.suggestions.trim() })
  }

  const submitSuggestion = (event) => {
    event.preventDefault()
    if (!suggestionForm.category || !suggestionForm.title.trim() || !suggestionForm.description.trim()) { setFormError('Add a category, subject, and description to continue.'); return }
    saveEntry({ kind: 'suggestion', title: suggestionForm.title.trim(), category: suggestionForm.category, description: suggestionForm.description.trim(), attachmentName: suggestionForm.fileName, status: 'Under Review' })
    setSuggestionForm({ category: '', title: '', description: '', fileName: '' })
  }

  const submitProblem = (event) => {
    event.preventDefault()
    if (!problemForm.category || !problemForm.title.trim() || !problemForm.description.trim()) { setFormError('Add a category, title, and description to continue.'); return }
    saveEntry({ kind: 'problem', title: problemForm.title.trim(), category: problemForm.category, description: problemForm.description.trim(), page: problemForm.page.trim(), device: problemForm.device.trim(), attachmentName: problemForm.fileName, status: 'Submitted' })
    setProblemForm({ category: '', title: '', description: '', page: '', device: '', fileName: '' })
  }

  const navigate = (route) => {
    if (route === 'feedback') return
    onNavigate?.(route)
  }
  const inputFile = (event, setter, state) => setter({ ...state, fileName: event.target.files?.[0]?.name || '' })

  return <div className="resident-shell feedback-shell">
    <ResidentSidebar activePage="feedback" mobileNavOpen={mobileNavOpen} setMobileNavOpen={setMobileNavOpen} onNavigate={navigate} onSignOut={onSignOut}/>
    <main className="resident-main feedback-main">
      <header className="resident-topbar feedback-topbar"><button className="mobile-menu-button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Icon name="menu"/></button><div className="topbar-heading"><a href="#dashboard" onClick={(event) => { event.preventDefault(); onNavigate?.('home') }}>Dashboard</a><span className="crumb-slash">/</span><strong>Feedback</strong></div><div className="feedback-topbar-right"><span className="topbar-resident-label">Resident Portal</span><span className="small-avatar feedback-avatar">R</span></div></header>
      <div className="resident-content feedback-content">
        <div className="feedback-page-heading"><div><p className="feedback-breadcrumb">DASHBOARD <span>/</span> FEEDBACK</p><h1>Feedback &amp; Satisfaction</h1><p>Help us improve barangay services by sharing your experience, suggestions, or concerns.</p></div></div>
        <section className="feedback-welcome"><div className="feedback-welcome-icon"><Icon name="message" size={22}/><span><Icon name="star" size={12}/></span></div><div className="feedback-welcome-copy"><p className="feedback-eyebrow">BETTER SERVICES START WITH YOU</p><h2>Your feedback matters.</h2><p>Your experience helps us improve the quality, accessibility, and efficiency of barangay services.</p></div><a className="feedback-welcome-cta" href="#service-feedback">Share your feedback <Icon name="arrow" size={15}/></a><div className="feedback-welcome-decoration" aria-hidden="true"><span/><span/><span/></div></section>

        <section className="feedback-section" id="service-feedback"><div className="feedback-section-heading"><div><span className="feedback-section-kicker">SERVICE EXPERIENCE</span><h2>Rate Your Recent Service</h2><p>Share a quick rating for a completed transaction. It only takes a minute.</p></div><span className="section-count">{serviceTransactions.filter((item) => !ratedRefs.has(item.reference)).length} to rate</span></div>
          {serviceTransactions.length ? <div className="feedback-transaction-grid">{serviceTransactions.map((transaction) => { const saved = entries.find((entry) => entry.kind === 'service' && entry.transactionRef === transaction.reference); return <TransactionCard key={transaction.reference} transaction={transaction} rated={Boolean(saved)} onRate={() => openServiceForm(transaction)} onView={() => setDetail(saved)}/> })}</div> : <FeedbackEmptyState icon="check" title="No services ready for feedback">Completed transactions will appear here when they’re ready to rate.</FeedbackEmptyState>}
        </section>

        <section className="feedback-action-grid"><article className="feedback-action-card suggestion-card"><span className="feedback-action-icon"><Icon name="bulb" size={21}/></span><span className="feedback-section-kicker">IDEAS FOR OUR COMMUNITY</span><h2>Suggestions for the Barangay</h2><p>Have an idea for improving services, programs, or facilities? We’d love to hear it.</p><div className="action-card-foot"><span>{entries.filter((item) => item.kind === 'suggestion').length} suggestions submitted</span><button className="button-secondary" onClick={() => { setFormError(''); setModal({ type: 'suggestion' }) }}>Submit a suggestion <Icon name="arrow" size={14}/></button></div></article>
          <article className="feedback-action-card problem-card"><span className="feedback-action-icon"><Icon name="bug" size={21}/></span><span className="feedback-section-kicker">HELP US FIX IT</span><h2>Report a Portal Problem</h2><p>Something isn’t working as expected? Tell us about a technical or usability issue.</p><div className="action-card-foot"><span>For portal issues only</span><button className="button-secondary" onClick={() => { setFormError(''); setModal({ type: 'problem' }) }}>Report a problem <Icon name="arrow" size={14}/></button></div></article></section>

        <section className="feedback-section history-section" id="my-feedback"><div className="feedback-section-heading history-heading"><div><span className="feedback-section-kicker">YOUR SUBMISSIONS</span><h2>My Feedback</h2><p>Keep track of your service ratings, ideas, and portal reports.</p></div><span className="history-total"><Icon name="clipboard" size={15}/>{entries.length} total</span></div>
          <div className="feedback-history-tools"><div className="feedback-filter-tabs" role="tablist" aria-label="Filter feedback history">{['All', 'Service rating', 'Suggestion', 'Portal problem'].map((filter) => <button key={filter} role="tab" aria-selected={historyFilter === filter} className={historyFilter === filter ? 'selected' : ''} onClick={() => setHistoryFilter(filter)}>{filter}</button>)}</div><label className="feedback-search"><span className="sr-only">Search feedback</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search feedback"/><span>⌕</span></label></div>
          {filteredEntries.length ? <div className="feedback-history-list">{filteredEntries.map((item) => <button key={item.id} className="feedback-history-row" onClick={() => setDetail(item)}><span className={`history-kind-icon kind-${item.kind}`}><Icon name={item.kind === 'service' ? 'star' : item.kind === 'suggestion' ? 'bulb' : 'bug'} size={17}/></span><span className="history-entry-main"><strong>{item.title}</strong><small>{categoryLabel(item)}{item.transactionRef ? ` · ${item.transactionRef}` : item.category ? ` · ${item.category}` : ''}</small></span>{item.rating && <span className="history-rating"><RatingStars value={item.rating} readOnly/></span>}<span className="history-date">{formatDate(item.submittedAt.slice(0, 10))}</span><span className={`history-status status-${item.status.toLowerCase().replaceAll(' ', '-')}`}>{item.status}</span><Icon name="arrow" size={15} className="history-arrow"/></button>)}</div> : entries.length ? <FeedbackEmptyState icon="message" title="No matching feedback">Try a different search or choose another category filter.</FeedbackEmptyState> : <FeedbackEmptyState icon="clipboard" title="No feedback submitted yet">Your service ratings, suggestions, and portal reports will appear here.</FeedbackEmptyState>}
        </section>
        <footer className="resident-footer">Your feedback is handled with care by your barangay team.</footer>
      </div>
    </main>

    {modal?.type === 'service' && <Modal title="Rate Your Service" onClose={closeModal} wide><div className="feedback-stepper"><span className={serviceStep >= 1 ? 'current' : ''}>1 <small>Rating</small></span><i/><span className={serviceStep >= 2 ? 'current' : ''}>2 <small>Your experience</small></span><i/><span className={serviceStep >= 3 ? 'current' : ''}>3 <small>Review</small></span></div>
      <div className="selected-transaction"><span className="transaction-card-icon"><Icon name="file"/></span><span><strong>{modal.transaction.title}</strong><small>{modal.transaction.reference} · Completed {formatDate(modal.transaction.completed)}</small></span><span className="completed-pill"><Icon name="check" size={13}/>Completed</span></div>
      {serviceStep === 1 && <div className="service-form-step"><p className="form-question">How would you rate your experience with this service?</p><RatingStars value={serviceRating} onChange={setServiceRating}/><span className={`rating-word rating-word-${serviceRating}`}>{['', 'Very dissatisfied', 'Dissatisfied', 'Neutral', 'Satisfied', 'Very satisfied'][serviceRating] || 'Select a rating'}</span></div>}
      {serviceStep === 2 && <div className="service-form-step"><p className="form-question">A few quick questions <span>(optional)</span></p><div className="experience-questions">{['Was the process easy to understand?', 'Were barangay staff helpful?', 'Was your request processed within the expected time?', 'Were the instructions clear?'].map((question) => <fieldset key={question}><legend>{question}</legend><div className="choice-pills">{['Yes', 'Partially', 'No'].map((answer) => <label key={answer} className={serviceForm.answers[question] === answer ? 'chosen' : ''}><input type="radio" name={question} checked={serviceForm.answers[question] === answer} onChange={() => updateAnswer(question, answer)}/>{answer}</label>)}</div></fieldset>)}</div><label className="feedback-field"><span>Tell us more about your experience <em>Optional</em></span><textarea maxLength={maxCommentLength} rows={4} value={serviceForm.comments} onChange={(event) => updateServiceForm('comments', event.target.value)} placeholder="Share what went well or what we could improve..."/><small className="character-count">{serviceForm.comments.length}/{maxCommentLength}</small></label><label className="feedback-field"><span>Do you have any suggestions? <em>Optional</em></span><textarea maxLength={400} rows={3} value={serviceForm.suggestions} onChange={(event) => updateServiceForm('suggestions', event.target.value)} placeholder="Share any ideas that could help us improve our services..."/><small className="character-count">{serviceForm.suggestions.length}/400</small></label></div>}
      {serviceStep === 3 && <div className="service-form-step review-step"><h3>Review your feedback</h3><div className="review-box"><span className="review-label">Your rating</span><RatingStars value={serviceRating} readOnly/><span>{['', 'Very dissatisfied', 'Dissatisfied', 'Neutral', 'Satisfied', 'Very satisfied'][serviceRating]}</span></div><ReviewLine label="Process easy to understand" value={serviceForm.answers['Was the process easy to understand?']}/><ReviewLine label="Staff helpful" value={serviceForm.answers['Were barangay staff helpful?']}/><ReviewLine label="Processed on time" value={serviceForm.answers['Was your request processed within the expected time?']}/><ReviewLine label="Instructions clear" value={serviceForm.answers['Were the instructions clear?']}/><ReviewLine label="Your comments" value={serviceForm.comments}/><ReviewLine label="Your suggestions" value={serviceForm.suggestions}/></div>}
      {formError && <p className="feedback-form-error" role="alert">{formError}</p>}<div className="feedback-modal-actions">{serviceStep === 1 ? <button className="button-quiet" onClick={closeModal}>Cancel</button> : <button className="button-quiet" onClick={() => { setServiceStep(serviceStep - 1); setFormError('') }}>Back</button>}{serviceStep < 3 ? <button className="button-primary" onClick={() => { if (serviceStep === 1 && !serviceRating) setFormError('Choose a star rating to continue.'); else { setFormError(''); setServiceStep(serviceStep + 1) } }}>Continue <Icon name="arrow" size={15}/></button> : <button className="button-primary" onClick={submitService}><Icon name="send" size={15}/> Submit Feedback</button>}</div>
    </Modal>}

    {modal?.type === 'suggestion' && <Modal title="Submit a Suggestion" onClose={closeModal}><form className="feedback-form" onSubmit={submitSuggestion}><p className="modal-intro">Share an idea that could make our barangay services or community better.</p><label className="feedback-field"><span>Category</span><select required value={suggestionForm.category} onChange={(event) => setSuggestionForm({ ...suggestionForm, category: event.target.value })}><option value="">Choose a category</option>{suggestionCategories.map((item) => <option key={item}>{item}</option>)}</select></label><label className="feedback-field"><span>Subject</span><input required maxLength={100} value={suggestionForm.title} onChange={(event) => setSuggestionForm({ ...suggestionForm, title: event.target.value })} placeholder="What is your suggestion about?"/></label><label className="feedback-field"><span>Description</span><textarea required maxLength={maxCommentLength} rows={5} value={suggestionForm.description} onChange={(event) => setSuggestionForm({ ...suggestionForm, description: event.target.value })} placeholder="Tell us a little more about your idea..."/><small className="character-count">{suggestionForm.description.length}/{maxCommentLength}</small></label><label className="attachment-field"><Icon name="upload" size={17}/><span><strong>{suggestionForm.fileName || 'Attach a file (optional)'}</strong><small>Image or document, up to 10 MB</small></span><input type="file" accept="image/*,.pdf,.doc,.docx" onChange={(event) => inputFile(event, setSuggestionForm, suggestionForm)}/></label>{formError && <p className="feedback-form-error" role="alert">{formError}</p>}<div className="feedback-modal-actions"><button type="button" className="button-quiet" onClick={closeModal}>Cancel</button><button className="button-primary" type="submit"><Icon name="send" size={15}/> Submit suggestion</button></div></form></Modal>}

    {modal?.type === 'problem' && <Modal title="Report a Portal Problem" onClose={closeModal}><form className="feedback-form" onSubmit={submitProblem}><div className="technical-note"><Icon name="bug" size={17}/><p>This form is for technical portal issues. For emergencies or barangay concerns, use <strong>Complaints &amp; Reports</strong>.</p></div><label className="feedback-field"><span>Problem category</span><select required value={problemForm.category} onChange={(event) => setProblemForm({ ...problemForm, category: event.target.value })}><option value="">Choose a category</option>{issueCategories.map((item) => <option key={item}>{item}</option>)}</select></label><label className="feedback-field"><span>Problem title</span><input required maxLength={100} value={problemForm.title} onChange={(event) => setProblemForm({ ...problemForm, title: event.target.value })} placeholder="Briefly describe the issue"/></label><label className="feedback-field"><span>Description</span><textarea required maxLength={maxCommentLength} rows={4} value={problemForm.description} onChange={(event) => setProblemForm({ ...problemForm, description: event.target.value })} placeholder="What happened? What did you expect to happen?"/><small className="character-count">{problemForm.description.length}/{maxCommentLength}</small></label><label className="feedback-field"><span>Page or feature <em>Optional</em></span><input value={problemForm.page} onChange={(event) => setProblemForm({ ...problemForm, page: event.target.value })} placeholder="For example, Document Requests"/></label><label className="feedback-field"><span>Browser or device <em>Optional</em></span><input value={problemForm.device} onChange={(event) => setProblemForm({ ...problemForm, device: event.target.value })} placeholder="For example, Chrome on Android"/></label><label className="attachment-field"><Icon name="upload" size={17}/><span><strong>{problemForm.fileName || 'Attach a screenshot (optional)'}</strong><small>Image or document, up to 10 MB</small></span><input type="file" accept="image/*,.pdf" onChange={(event) => inputFile(event, setProblemForm, problemForm)}/></label>{formError && <p className="feedback-form-error" role="alert">{formError}</p>}<div className="feedback-modal-actions"><button type="button" className="button-quiet" onClick={closeModal}>Cancel</button><button className="button-primary" type="submit"><Icon name="send" size={15}/> Submit report</button></div></form></Modal>}

    {confirmation && <Modal title="Feedback submitted" onClose={() => setConfirmation(null)}><div className="feedback-confirmation"><span className="confirmation-icon"><Icon name="check" size={27}/></span><h3>Thank you for your feedback!</h3><p>Your experience helps us improve barangay services for everyone. We appreciate you taking the time to share it.</p><div className="confirmation-summary"><span>{confirmation.title}</span>{confirmation.transactionRef && <small>{confirmation.transactionRef}</small>}{confirmation.rating && <RatingStars value={confirmation.rating} readOnly/>}<small>Submitted {formatDate(confirmation.submittedAt.slice(0, 10))}</small></div><button className="button-primary full-button" onClick={() => setConfirmation(null)}>Back to Feedback</button><button className="button-quiet full-button" onClick={() => { setConfirmation(null); onNavigate?.('transactions') }}>View My Transactions</button></div></Modal>}

    {detail && <Modal title="Feedback details" onClose={() => setDetail(null)}><div className="feedback-detail"><div className="detail-chip"><Icon name={detail.kind === 'service' ? 'star' : detail.kind === 'suggestion' ? 'bulb' : 'bug'} size={15}/>{categoryLabel(detail)}</div><h3>{detail.title}</h3>{detail.transactionRef && <p className="detail-reference">{detail.transactionRef} · {detail.transactionType} · Completed {formatDate(detail.completedAt)}</p>}{detail.rating && <div className="detail-rating"><RatingStars value={detail.rating} readOnly/><strong>{['', 'Very dissatisfied', 'Dissatisfied', 'Neutral', 'Satisfied', 'Very satisfied'][detail.rating]}</strong></div>}{detail.answers && Object.entries(detail.answers).map(([question, answer]) => <ReviewLine key={question} label={question} value={answer}/ >)}{detail.comments && <ReviewLine label="Experience" value={detail.comments}/ >}{detail.suggestions && <ReviewLine label="Suggestion" value={detail.suggestions}/ >}{detail.description && <ReviewLine label="Description" value={detail.description}/ >}{detail.page && <ReviewLine label="Page or feature" value={detail.page}/ >}{detail.device && <ReviewLine label="Device" value={detail.device}/ >}{detail.attachmentName && <ReviewLine label="Attachment" value={detail.attachmentName}/ >}<ReviewLine label="Submitted" value={new Date(detail.submittedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}/><ReviewLine label="Status" value={detail.status}/>{detail.response && <div className="barangay-response"><strong>Response from the barangay</strong><p>{detail.response}</p></div>}<div className="feedback-modal-actions"><button className="button-primary" onClick={() => setDetail(null)}>Done</button></div></div></Modal>}
  </div>
}

function ReviewLine({ label, value }) {
  return <div className="review-line"><span>{label}</span><p>{value || 'Not provided'}</p></div>
}
