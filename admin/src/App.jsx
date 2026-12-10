import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './legacy/scripts/supabase.js'
import { supabaseFetch } from './legacy/scripts/data.js'
import responsiveCss from './legacy/scripts/responsive.css?raw'
import announcementsCss from './styles/announcements.css?raw'
import complaintsCss from './styles/complaints.css?raw'
import dashboardCss from './styles/dashboard.css?raw'
import loginCss from './styles/login.css?raw'
import requestsCss from './styles/requests.css?raw'
import residentsCss from './styles/residents.css?raw'
import OfficialsManagementPage from './OfficialsManagementPage.jsx'

const cssByPage = { announcements: announcementsCss, complaints: complaintsCss, dashboard: dashboardCss, login: loginCss, requests: requestsCss, residents: residentsCss, 'resident-approvals': residentsCss }
const paths = {
  dashboard: '/', residents: '/residents.html', 'resident-approvals': '/showResidents.html', requests: '/documentRequests.html', complaints: '/complaints.html', officials: '/officials.html',
  announcements: '/announcements.html', login: '/login.html',
}
const navSets = {
  dashboard: ['dashboard','residents','resident-approvals','requests','complaints','announcements','officials'],
  residents: ['dashboard','residents','resident-approvals','requests','complaints','announcements','officials'],
  'resident-approvals': ['dashboard','residents','resident-approvals','requests','complaints','announcements','officials'],
  requests: ['dashboard','residents','resident-approvals','requests','complaints','announcements','officials'],
  complaints: ['dashboard','residents','resident-approvals','requests','complaints','announcements','officials'],
  announcements: ['dashboard','residents','resident-approvals','requests','complaints','announcements','officials'],
  officials: ['dashboard','residents','resident-approvals','requests','complaints','announcements','officials'],
}
const labels = { dashboard:'Dashboard', residents:'Residents', 'resident-approvals':'Resident Approvals', requests:'Document Requests', complaints:'Complaints', announcements:'Announcements', officials:'Barangay Officials' }
const DOCUMENT_REQUEST_TYPES = [
  'Community Tax Certificate (Cedula)',
  'Barangay Clearance',
  'Certificate of Residency',
  'Certificate of Indigency',
  'Certificate of Good Moral Character',
  'Business Clearance',
  'Other Pasonanca Certifications',
]
const systemName = 'Pasonanca - Barangay Management System'
const adminDocumentTitle = (page) => `${page} | ${systemName} | Admin Portal`
const todayInManila = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)

function useStaffAccess(allowed = ['admin'], signOutOnDenied = true) {
  const roleList = allowed.join('|')
  const [state, setState] = useState({ ready: false, role: null })
  useEffect(() => {
    const allowedRoles = roleList.split('|')
    let active = true
    ;(async () => {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !session) { window.location.replace('/login.html'); return }
      const { data: profile, error } = await supabase.from('app_user_profiles').select('role').eq('user_id', session.user.id).maybeSingle()
      if (error || !allowedRoles.includes(profile?.role)) {
        if (error || signOutOnDenied) await supabase.auth.signOut()
        window.location.replace('/login.html?access=denied')
        return
      }
      if (active) setState({ ready: true, role: profile.role })
    })()
    return () => { active = false }
  }, [roleList, signOutOnDenied])
  return state
}

function usePage(page, title) {
  const access = useStaffAccess()
  useEffect(() => {
    document.title = adminDocumentTitle(title)
    document.body.className = page === 'login' ? 'login-page' : ''
  }, [page, title])
  return access
}

function AuthNav({ page, confirmLogout = true }) {
  const [dialog, setDialog] = useState(false)
  const [busy, setBusy] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const dialogRef = useRef(null)
  useEffect(() => {
    const element = dialogRef.current
    if (dialog && !element?.open) element?.showModal()
    else if (!dialog && element?.open) element.close()
  }, [dialog])
  const logout = async () => {
    setBusy(true)
    const { error } = await supabase.auth.signOut()
    if (error) {
      setBusy(false)
      setLogoutError(error.message)
      return
    }
    window.location.replace('/login.html')
  }
  const links=(navSets[page]||navSets.dashboard).map((key)=><a key={key} href={paths[key]} aria-current={page===key?'page':undefined}>{labels[key]}</a>)
  return <>
    <nav aria-label="Admin navigation">
      <a className="admin-brand" href="/" aria-label={`${systemName}, Admin Portal`}><strong>{systemName}</strong><small>Admin Portal</small></a>
      <div className="nav-links">{links}</div>
      <button type="button" id="logout-button" onClick={() => confirmLogout ? setDialog(true) : void logout()}>Log out</button>
    </nav>
    {logoutError && <p className="error" role="alert">{logoutError}</p>}
    {confirmLogout && <dialog ref={dialogRef} aria-labelledby="logout-dialog-title" aria-describedby="logout-dialog-description" onClose={() => setDialog(false)}>
      <h2 id="logout-dialog-title">Log out?</h2><p id="logout-dialog-description">Are you sure you want to end your session?</p>
      <form method="dialog"><button className="secondary" value="cancel" autoFocus>Cancel</button><button value="confirm" onClick={(event) => { event.preventDefault(); void logout() }} disabled={busy}>Log out</button></form>
    </dialog>}
  </>
}

function Shell({ page, title, children, wide }) {
  const access = usePage(page, title)
  if (!access.ready) return null
  return <div className="container" style={wide ? { maxWidth: wide } : undefined}><AuthNav page={page} />{children}</div>
}

function Message({ children, error = false, id = 'message' }) {
  return <div id={id} aria-live="polite" className={error ? 'error' : children ? 'success' : ''}>{children}</div>
}

function Dashboard() {
  const access = useStaffAccess()
  const [stats, setStats] = useState({ total_residents: 0, pending_requests: 0, total_announcements: 0 })
  const [pendingAccounts, setPendingAccounts] = useState(0)
  useEffect(() => { if (!access.ready) return; void supabase.rpc('get_admin_dashboard_summary').then(({ data, error }) => {
    if (error) { setStats({ total_residents:'--', pending_requests:'--', total_announcements:'--' }); console.error(error); return }
    const values = Array.isArray(data) ? data[0] || {} : data || {}
    setStats({ total_residents: values.total_residents ?? 0, pending_requests: values.pending_requests ?? 0, total_announcements: values.total_announcements ?? 0 })
  }) }, [access.ready])
  useEffect(() => { if (!access.ready) return; void supabase.from('residents').select('id', { count:'exact', head:true }).eq('account_status','Pending Verification').then(({ count, error }) => { if (!error) setPendingAccounts(count || 0) }) }, [access.ready])
  return <Shell page="dashboard" title="Dashboard"><p className="eyebrow">{systemName} · Admin Portal</p><h1>Dashboard</h1><div className="summary-grid">
    {[['Total Residents',stats.total_residents,'Active resident records'],['Pending Requests',stats.pending_requests,'Awaiting action'],['Announcements',stats.total_announcements,'Published notices']].map(([label,value,sub]) => <div className="card" key={label}><div className="label">{label}</div><div className="value">{value}</div><div className="subtext">{sub}</div></div>)}
  </div><section className="status-bar"><h2>Resident account approvals <span className="value">{pendingAccounts}</span></h2><p>{pendingAccounts ? 'Registration requests are waiting for review.' : 'No resident registrations are waiting for review.'}</p></section><div className="status-bar"><h2>System Overview</h2><ul><li>Resident registrations submitted by clients are reviewed before portal access is enabled.</li><li>Document requests can be monitored and updated from Pending to Processing or Completed.</li><li>Announcements are managed centrally for quick access.</li></ul></div></Shell>
}

function Login() {
  const [message, setMessage] = useState({ text: '', type: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    document.title = adminDocumentTitle('Sign in')
    document.body.className = 'login-page'
    void supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return
      const { data: profile } = await supabase.from('app_user_profiles').select('role').eq('user_id', session.user.id).maybeSingle()
      if (profile?.role === 'admin') window.location.replace('/')
      else await supabase.auth.signOut()
    })
  }, [])
  const submit = async (event) => {
    event.preventDefault(); const form = event.currentTarget; setBusy(true)
    try {
      const email = String(new FormData(form).get('email') || '').trim()
      const password = String(new FormData(form).get('password') || '')
      const { data, error } = await supabase.auth.signInWithPassword({ email, password }); if (error) throw error
      const { data: profile, error: profileError } = await supabase.from('app_user_profiles').select('role').eq('user_id', data.user.id).maybeSingle()
      if (profileError) { await supabase.auth.signOut(); throw profileError }
      if (profile?.role !== 'admin') { await supabase.auth.signOut(); throw new Error('This account does not have admin portal access.') }
      setMessage({ text:'Signed in. Opening the admin portal…', type:'success' }); window.location.replace('/')
    } catch (error) { setMessage({ text:error.message || 'Unable to sign in.', type:'error' }) } finally { setBusy(false) }
  }
  const reset = async (event) => {
    const form = event.currentTarget.form; const email = String(form.elements.email.value || '').trim()
    if (!email) { setMessage({ text:'Enter your email address first.', type:'error' }); form.elements.email.focus(); return }
    const button = event.currentTarget; button.disabled = true
    try { const clientUrl = import.meta.env.VITE_CLIENT_APP_URL || window.location.origin; const redirectTo = new URL('/', clientUrl).toString(); const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo }); if (error) throw error; setMessage({ text:'If an account exists for that email, a password reset link is on its way.', type:'success' }) }
    catch (error) { setMessage({ text:error.message || 'Unable to send the reset link.', type:'error' }) } finally { button.disabled = false }
  }
  return <><div className="card"><h1>{systemName}</h1><p>Admin Portal · Administrator sign-in</p><form id="login-form" onSubmit={submit}>
    <label>Email<input type="email" id="email" name="email" autoComplete="email" required /></label><label>Password<input type="password" id="password" name="password" autoComplete="current-password" required /></label>
    <button type="submit" disabled={busy}>Login</button><button type="button" className="secondary" id="reset-password-button" onClick={reset}>Forgot password?</button>
  </form><p>Staff and administrator accounts are created through a trusted setup process.</p><div id="message" aria-live="polite" className={message.type}>{message.text}</div></div></>
}

const definitions = {
  residents: { endpoint:'/resident', name:'residents', title:'Resident Account Requests', formId:'resident-form', paginated:true, fields:[
    {name:'resident_id',label:'Resident ID',type:'text',editable:false},{name:'full_name',label:'Full Name',type:'text',required:true},{name:'birth_date',label:'Birth Date',type:'date'},
    {name:'barangay',label:'Barangay',type:'text'},{name:'contact_number',label:'Contact',type:'tel'},
    {name:'email',label:'Email',type:'email',editable:false},{name:'account_status',label:'Account Status',type:'select',required:true,options:['Pending Verification','Verified','Rejected']},
  ] },
  requests: { endpoint:'/document-request', name:'requests', title:'Document Requests', fields:[
    {name:'resident_id',label:'Resident',type:'resident',editable:false},{name:'document_type',label:'Document',type:'text',editable:false},
    {name:'purpose',label:'Purpose',type:'text',editable:false},{name:'copies',label:'Copies',type:'text',editable:false},
    {name:'release_method',label:'Release Method',type:'text',editable:false},{name:'date_requested',label:'Date Requested',type:'date',editable:false},
    {name:'status',label:'Status',type:'select',required:true,options:['Pending','Processing','Completed']},
    {name:'attachments',label:'Attachments',type:'attachments',editable:false},
  ] },
  complaints: { endpoint:'/complaint', name:'complaints', title:'Complaints', fields:[
    {name:'resident_id',label:'Resident',type:'resident',editable:false},{name:'resident_contact',label:'Contact',type:'text',editable:false},{name:'resident_email',label:'Account email',type:'email',editable:false},
    {name:'complaint_type',label:'Category',type:'text',editable:false},{name:'description',label:'What happened',type:'textarea',editable:false},{name:'incident_at',label:'Incident date',type:'date',editable:false},
    {name:'incident_location',label:'Location',type:'text',editable:false},{name:'involved_persons',label:'Involved persons',type:'textarea',editable:false},{name:'witnesses',label:'Witnesses',type:'textarea',editable:false},{name:'desired_outcome',label:'Desired outcome',type:'textarea',editable:false},
    {name:'attachments',label:'Evidence',type:'attachments',editable:false},{name:'status',label:'Status',type:'select',required:true,options:['Submitted','Under Review','Action Required','Scheduled','In Progress','Resolved','Closed']},
    {name:'priority',label:'Priority',type:'select',required:true,options:['Low','Medium','High','Urgent']},{name:'created_at',label:'Submitted',type:'date',editable:false},{name:'updated_at',label:'Last updated',type:'date',editable:false},
  ] },
  announcements: { endpoint:'/announcement', name:'announcements', title:'Announcements', formId:'announcement-form', fields:[
    {name:'announcement_id',label:'Announcement ID',type:'text',editable:false},{name:'title',label:'Title',type:'text',required:true},{name:'content',label:'Content',type:'textarea',required:true},{name:'date_published',label:'Date Published',type:'date',required:true},
  ] },
}

const parseResponse = async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.message || 'The request could not be completed.'); return result }
const dateLabel = (value) => value ? new Date(`${String(value).slice(0,10)}T00:00:00`).toLocaleDateString() : ''

function Field({ field, value, onChange, residents, editing = false }) {
  const common = { name:field.name, required:field.required, min:field.name==='date_published'?todayInManila():undefined, value:field.type==='date'&&value?String(value).slice(0,10):value??'', onChange: (event) => onChange?.(event.target.value), 'aria-label':field.label }
  if (field.type === 'select' || field.type === 'resident') {
    const options = field.type === 'resident' ? residents.map((resident) => ({ value:resident.id, label:`${resident.full_name} (${resident.resident_id || resident.id})` })) : field.options.map((option) => ({ value:option, label:option }))
    return <select {...common}>{!field.required && <option value="">{field.type === 'resident' ? 'Not a resident' : 'Select...'}</option>}{value && !options.some((option) => String(option.value) === String(value)) && <option value={value}>{value}</option>}{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
  }
  if (field.type === 'textarea') return <textarea {...common} rows={editing ? 3 : undefined} />
  return <input {...common} type={field.type} />
}

function ConfirmDialog({ open, title, description, onCancel, onConfirm, confirmLabel = 'Delete' }) {
  const ref = useRef(null)
  useEffect(() => {
    const element = ref.current
    if (open && !element?.open) element?.showModal()
    else if (!open && element?.open) element.close()
  }, [open])
  return <dialog ref={ref} aria-labelledby="confirm-title" onClose={onCancel}><h2 id="confirm-title">{title}</h2><p>{description}</p><form method="dialog"><button className="secondary" value="cancel" onClick={onCancel}>Cancel</button><button className="danger" value="confirm" onClick={(event) => { event.preventDefault(); onConfirm() }}>{confirmLabel}</button></form></dialog>
}

function DataTablePage({ kind }) {
  const def = definitions[kind]; const access = useStaffAccess()
  const [records, setRecords] = useState([]); const [residents, setResidents] = useState([]); const [message, setMessage] = useState({ text:'', error:false })
  const [busy, setBusy] = useState(false); const [editId, setEditId] = useState(null); const [editValues, setEditValues] = useState({}); const [query, setQuery] = useState(''); const [page, setPage] = useState(1); const [lastPage, setLastPage] = useState(1); const [removeId, setRemoveId] = useState(null)
  const [formKey, setFormKey] = useState(0)
  const [residentFilter, setResidentFilter] = useState('Pending Verification')
  const [requestFilter, setRequestFilter] = useState('All')
  const [documentTypeFilter, setDocumentTypeFilter] = useState('All')
  const [residentProfile, setResidentProfile] = useState(null)
  const [residentPhoto, setResidentPhoto] = useState(null)
  const [imagePreview, setImagePreview] = useState(null)

  const loadResidents = useCallback(async () => {
    const all = []; let pageNumber = 1; let totalPages
    do { const result = await parseResponse(await supabaseFetch(`/resident?page=${pageNumber}&limit=100`)); all.push(...(result.data || [])); totalPages = result.totalPages || 1; pageNumber += 1 } while (pageNumber <= totalPages)
    setResidents(all); return all
  }, [])
  const loadRecords = useCallback(async (nextPage = 1, search = '') => {
    const url = new URL(def.endpoint, window.location.origin)
    if (def.paginated) { url.searchParams.set('page', nextPage); url.searchParams.set('limit','10'); url.searchParams.set('search',search); if(kind==='residents' && residentFilter!=='All') url.searchParams.set('account_status',residentFilter) }
    const result = await parseResponse(await supabaseFetch(url))
    setRecords(def.paginated ? result.data || [] : result)
    if (def.paginated) setLastPage(Math.max(1, result.totalPages || 1))
  }, [def.endpoint, def.paginated, kind, residentFilter])
  useEffect(() => {
    document.title = adminDocumentTitle(def.title)
    if (!access.ready) return
    void Promise.all([kind === 'complaints' ? loadResidents() : Promise.resolve(), loadRecords(1,'')]).catch((error) => setMessage({ text:error.message, error:true }))
  }, [access.ready, kind, def.title, loadResidents, loadRecords])
  useEffect(() => { if (kind !== 'residents' || !access.ready) return; const timer = setTimeout(() => { setPage(1); void loadRecords(1,query).catch((error) => setMessage({text:error.message,error:true})) }, 250); return () => clearTimeout(timer) }, [query, residentFilter, access.ready, kind, loadRecords])

  const validate = (payload) => {
    for (const field of def.fields) if (field.required && !String(payload[field.name] ?? '').trim()) return `${field.label} is required.`
    if (payload.contact_number && !/^[0-9+().\-\s]{7,20}$/.test(payload.contact_number)) return 'Contact number must contain 7 to 20 valid characters.'
    if (kind === 'residents' && payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) return 'Enter a valid email address.'
    if (kind === 'residents' && (!payload.full_name?.trim() || !payload.address?.trim() || !payload.sex)) return 'Full name, address, and sex are required.'
    return null
  }
  const submit = async (event) => {
    event.preventDefault(); const form = event.currentTarget; const payload = Object.fromEntries(new FormData(form).entries()); const invalid = validate(payload)
    if (invalid) { setMessage({text:invalid,error:true}); return }
    setBusy(true)
    try {
      await parseResponse(await supabaseFetch(def.endpoint, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) }))
      form.reset(); setFormKey((key) => key + 1); setMessage({text: kind === 'complaints' ? 'Complaint submitted successfully.' : 'Record created successfully.',error:false})
      await loadRecords(1,''); setPage(1)
    } catch (error) { setMessage({text:error.message,error:true}) } finally { setBusy(false) }
  }
  const saveEdit = async (record) => {
    const invalid = validate(editValues); if (invalid) { setMessage({text:invalid,error:true}); return }
    const changedFields = def.fields.filter((field) => {
      if (field.editable === false) return false
      const currentValue = editValues[field.name] ?? ''
      const originalValue = record[field.name] ?? ''
      return field.type === 'date'
        ? String(currentValue).slice(0, 10) !== String(originalValue).slice(0, 10)
        : String(currentValue) !== String(originalValue)
    })
    if (!changedFields.length) { setEditId(null); setMessage({text:'No changes to save.',error:false}); return }
    setBusy(true)
    try { const changes = Object.fromEntries(changedFields.map((field) => [field.name, editValues[field.name]])); await parseResponse(await supabaseFetch(`${def.endpoint}/${encodeURIComponent(record.id)}`, {method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(changes)})); setEditId(null); setMessage({text:kind === 'residents' ? 'Resident updated successfully.' : `${def.title.replace(/s$/,'')} updated successfully.`,error:false}); await loadRecords(page,query) }
    catch (error) { setMessage({text:error.message,error:true}) } finally { setBusy(false) }
  }
  const deleteRecord = async () => {
    setBusy(true)
    try { await parseResponse(await supabaseFetch(`${def.endpoint}/${encodeURIComponent(removeId)}`,{method:'DELETE'})); setRemoveId(null); setMessage({text:'Record deleted successfully.',error:false}); await loadRecords(page,query) }
    catch (error) { setMessage({text:error.message,error:true}) } finally { setBusy(false) }
  }
  const reviewAccount = async (record, account_status) => {
    setBusy(true)
    try {
      await parseResponse(await supabaseFetch(`${def.endpoint}/${encodeURIComponent(record.id)}`, { method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ account_status }) }))
      setMessage({text: account_status === 'Verified' ? `${record.full_name} approved. They can now access the resident portal.` : `${record.full_name} registration rejected.`, error:false})
      await loadRecords(page, query)
    } catch (error) { setMessage({text:error.message || 'Account status could not be updated.',error:true}) }
    finally { setBusy(false) }
  }
  const viewResidentPhoto = (record) => setResidentPhoto(record)
  const viewDocumentAttachment = async (attachment) => {
    if (attachment.content_type?.startsWith('image/')) {
      const { data, error } = await supabase.storage.from('document-request-evidence').createSignedUrl(attachment.object_path, 300)
      if (error) setMessage({text:error.message || 'The image could not be opened.',error:true})
      else setImagePreview({ url:data.signedUrl, alt:attachment.file_name || 'Document request image' })
      return
    }
    const viewer = window.open('about:blank', '_blank')
    if (!viewer) { setMessage({text:'Allow pop-ups to view request attachments.',error:true}); return }
    viewer.opener = null
    const { data, error } = await supabase.storage.from('document-request-evidence').createSignedUrl(attachment.object_path, 300)
    if (error) { viewer.close(); setMessage({text:error.message || 'The attachment could not be opened.',error:true}) }
    else viewer.location.href = data.signedUrl
  }
  const viewComplaintAttachment = async (attachment) => {
    if (attachment.content_type?.startsWith('image/')) {
      const { data, error } = await supabase.storage.from('complaint-evidence').createSignedUrl(attachment.object_path, 300)
      if (error) setMessage({text:error.message || 'The image could not be opened.',error:true})
      else setImagePreview({ url:data.signedUrl, alt:attachment.file_name || 'Complaint image' })
      return
    }
    const viewer = window.open('about:blank', '_blank')
    if (!viewer) { setMessage({text:'Allow pop-ups to view complaint evidence.',error:true}); return }
    viewer.opener = null
    const { data, error } = await supabase.storage.from('complaint-evidence').createSignedUrl(attachment.object_path, 300)
    if (error) { viewer.close(); setMessage({text:error.message || 'The complaint evidence could not be opened.',error:true}) }
    else viewer.location.href = data.signedUrl
  }
  if (!access.ready) return null
  const visibleFields = kind === 'complaints' ? def.fields.filter((field) => field.name !== 'priority') : kind === 'requests' ? def.fields.filter((field) => field.name !== 'release_method') : def.fields
  const documentTypes = kind === 'requests' ? [...new Set([...DOCUMENT_REQUEST_TYPES, ...records.map((record) => record.document_type).filter(Boolean)])] : []
  const tableRecords = kind === 'requests' ? records.filter((record) => (requestFilter === 'All' || record.status === requestFilter) && (documentTypeFilter === 'All' || record.document_type === documentTypeFilter)) : records
  const bodyHeaders = kind === 'residents' ? ['Resident ID','Full Name','Birth Date','Barangay','Contact','Email','Account Status','Action'] : kind === 'requests' ? ['Reference','Resident','Document','Purpose','Copies','Date Requested','Status','Attachments','Action'] : kind === 'complaints' ? ['Reference','Resident','Contact','Account email','Category','What happened','Incident date','Location','Involved persons','Witnesses','Desired outcome','Evidence','Status','Submitted','Last updated','Action'] : ['ID','Title','Content','Date','Action']
  const renderValue = (record, field) => {
    if (field.name === 'attachments') return record.attachments?.length ? <div className="attachment-actions">{record.attachments.map((attachment) => kind === 'complaints' ? <a className="complaint-evidence-link" href="#complaint-evidence" key={attachment.id} aria-label={`View evidence ${attachment.file_name}`} onClick={(event) => { event.preventDefault(); void viewComplaintAttachment(attachment) }}>View</a> : <button type="button" className="secondary" key={attachment.id} onClick={() => void viewDocumentAttachment(attachment)}>{attachment.file_name}</button>)}</div> : 'None'
    if (field.name === 'resident_id' && kind === 'requests') return <div className="request-resident-summary" style={{display:"grid",gap:3}}><strong>{record.resident ? <a href="#resident-profile" className="resident-profile-link" onClick={(event) => { event.preventDefault(); setResidentProfile(record.resident) }}>{record.resident_name || 'Resident account'}</a> : record.resident_name || 'Resident account'}</strong><small>{record.resident_contact || 'Contact not on file'}</small><small>{record.resident_email || ''}</small><small>{record.resident_address || 'Address not on file'}</small></div>
    if (field.name === 'resident_id' && kind === 'complaints') return <a href="#resident-profile" className="resident-profile-link" onClick={(event) => { event.preventDefault(); setResidentProfile(record.resident) }}>{record.resident_name || record.resident_id || 'Unknown'}</a>
    if (kind === 'complaints' && ['resident_contact','resident_email'].includes(field.name)) return record[field.name] || 'Not on file'
    if (kind === 'complaints' && field.name === 'incident_at') return record.incident_time_unknown ? (record.incident_at ? `Approx. ${dateLabel(record.incident_at)}` : 'Unknown') : dateLabel(record.incident_at) || 'Not provided'
    if (kind === 'complaints' && ['description','incident_location','involved_persons','witnesses','desired_outcome'].includes(field.name)) return record[field.name] || 'Not provided'
    if (field.type === 'date') return dateLabel(record[field.name])
    if (kind === 'complaints' && field.name === 'status') return <span className={`status-pill ${String(record.status || 'Submitted').toLowerCase().replace(/\s+/g,'-')}`}>{record.status || 'Submitted'}</span>
    return record[field.name] ?? ''
  }
  return <>
    <div className="container"><AuthNav page={kind === 'residents' ? 'resident-approvals' : kind} />
      {kind === 'residents' && <><section className="panel"><h1>Resident Account Requests</h1><p>Review registrations submitted through the client portal. Approving a request enables resident services for that account.</p><div className="search-row"><label className="resident-filter" htmlFor="resident-status-filter"><span>Account status</span><select id="resident-status-filter" value={residentFilter} onChange={(event) => setResidentFilter(event.target.value)}><option value="Pending Verification">Pending requests</option><option value="Verified">Approved</option><option value="Rejected">Rejected</option></select></label></div><Message error={message.error}>{message.text}</Message></section><section className="panel"><h2>{residentFilter==='Pending Verification'?'Pending review':residentFilter==='Verified'?'Approved':residentFilter}</h2><div className="search-row"><input id="search-input" type="search" placeholder="Search name, email, username, or barangay" value={query} onChange={(event)=>setQuery(event.target.value)} /></div>{Table()}<div className="pagination"><button type="button" disabled={page<=1} onClick={()=>{const next=page-1;setPage(next);void loadRecords(next,query)}}>Previous</button><span>Page {page} of {lastPage}</span><button type="button" disabled={page>=lastPage} onClick={()=>{const next=page+1;setPage(next);void loadRecords(next,query)}}>Next</button></div></section></>}
      {kind === 'requests' && <><section className="panel"><h1>Document Requests</h1><p>Residents submit requests through the client portal. Click a resident name to open their full profile; review the request details and update its status below.</p><Message error={message.error}>{message.text}</Message></section><section className="panel"><h2>Request List</h2><div className="search-row request-filters"><label className="request-status-filter" htmlFor="request-status-filter"><span>Request status</span><select id="request-status-filter" value={requestFilter} onChange={(event) => setRequestFilter(event.target.value)}><option value="All">All requests</option><option value="Pending">Pending</option><option value="Processing">Processing</option><option value="Completed">Completed</option></select></label><label className="request-status-filter" htmlFor="document-type-filter"><span>Document type</span><select id="document-type-filter" value={documentTypeFilter} onChange={(event) => setDocumentTypeFilter(event.target.value)}><option value="All">All document types</option>{documentTypes.map((type) => <option key={type} value={type}>{type}</option>)}</select></label></div>{Table()}</section></>}
      {kind === 'complaints' && <><section className="panel"><h1>Complaints</h1><Message error={message.error}>{message.text}</Message></section><section className="panel"><h2>Complaints Queue</h2>{Table()}</section></>}
      {kind === 'announcements' && <><section className="panel"><h1>Announcements</h1><form id={def.formId} key={formKey} onSubmit={submit}>
        <label>Title<input name="title" required /></label><label>Date Published<input type="date" name="date_published" min={todayInManila()} defaultValue={todayInManila()} required /></label><div style={{gridColumn:"1/-1"}}><label>Content<textarea name="content" required /></label></div>
        <div style={{display:"flex",alignItems:"end"}}><button type="submit" disabled={busy}>Publish Announcement</button></div></form><Message error={message.error}>{message.text}</Message></section><section className="panel">{Table()}</section></>}
    </div>
    <ConfirmDialog open={removeId !== null} title="Delete this record?" description="This action cannot be undone." onCancel={()=>setRemoveId(null)} onConfirm={deleteRecord} />
    {['complaints','requests'].includes(kind) && <ResidentProfileDialog resident={residentProfile} onClose={() => setResidentProfile(null)} />}
    {kind === 'residents' && <ResidentPhotoDialog resident={residentPhoto} onClose={() => setResidentPhoto(null)} />}
    <ImagePreviewDialog image={imagePreview} onClose={() => setImagePreview(null)} />
  </>

  function Table() {
    return <div className={`table-scroll ${kind === 'complaints' ? 'complaints-table-scroll' : kind === 'requests' ? 'requests-table-scroll' : ''}`} role="region" aria-label="Scrollable management table" tabIndex="0"><table><thead><tr>{bodyHeaders.map((heading)=><th key={heading}>{heading}</th>)}</tr></thead><tbody>{tableRecords.length ? tableRecords.map((record)=><tr key={record.id}>{(kind === 'requests' || kind === 'complaints') && <td data-label="Reference">{kind === 'requests' ? (record.reference_number || ('REQ-' + String(record.id).padStart(8, '0'))) : (record.complaint_id || `CMP-${String(record.id).padStart(8, '0')}`)}</td>}{visibleFields.map((field)=><td key={field.name} data-label={field.label}>{editId === record.id && field.editable !== false ? <Field field={field} value={editValues[field.name]} residents={residents} onChange={(value)=>setEditValues((current)=>({...current,[field.name]:value}))} editing /> : field.name==='account_status' && kind==='residents' ? <span className={`status-pill ${String(record.account_status).toLowerCase().replace(/\s+/g,'-')}`}>{record.account_status}</span> : renderValue(record,field)}</td>)}<td data-label="Actions" data-actions="true"><div className="actions">{kind==='residents' ? <>{record.profile_photo_path && <button type="button" className="photo-link" onClick={()=>void viewResidentPhoto(record)}>View profile photo</button>}{record.account_status==='Pending Verification' && <><button type="button" onClick={()=>void reviewAccount(record,'Verified')} disabled={busy}>Approve</button><button type="button" className="danger" onClick={()=>void reviewAccount(record,'Rejected')} disabled={busy}>Reject</button></>}{record.account_status==='Rejected' && <button type="button" onClick={()=>void reviewAccount(record,'Verified')} disabled={busy}>Approve</button>}</> : editId === record.id ? <><button type="button" onClick={()=>void saveEdit(record)} disabled={busy}>Save</button><button type="button" className="secondary request-edit-cancel" onClick={()=>{setEditId(null);setMessage({text:'Changes discarded.',error:false})}}>Cancel</button></> : <><button type="button" data-edit-id={record.id} onClick={()=>{setEditId(record.id);setEditValues(Object.fromEntries(def.fields.map((field)=>[field.name,record[field.name] ?? ''])))}}>Edit</button><button type="button" className="danger" data-delete-id={record.id} onClick={()=>setRemoveId(record.id)}>Delete</button></>}</div></td></tr>) : <EmptyRow columns={bodyHeaders.length} />}</tbody></table></div>
  }
}

function EmptyRow({ columns }) { return <tr className="empty-row"><td colSpan={columns} className="muted">No records found.</td></tr> }

function ResidentPhotoDialog({ resident, onClose }) {
  const dialogRef = useRef(null)
  const [photoUrl, setPhotoUrl] = useState('')
  const [photoError, setPhotoError] = useState('')
  useEffect(() => {
    const dialog = dialogRef.current
    if (resident && dialog && !dialog.open) dialog.showModal()
    else if (!resident && dialog?.open) dialog.close()
  }, [resident])
  useEffect(() => {
    let active = true
    setPhotoUrl('')
    setPhotoError('')
    if (!resident?.profile_photo_path) return () => { active = false }
    void supabase.storage.from('profile-photos').createSignedUrl(resident.profile_photo_path, 300).then(({ data, error }) => {
      if (!active) return
      if (error) setPhotoError(error.message || 'Profile photo could not be opened.')
      else setPhotoUrl(data?.signedUrl || '')
    })
    return () => { active = false }
  }, [resident?.profile_photo_path])
  const name = resident?.full_name || [resident?.first_name, resident?.last_name].filter(Boolean).join(' ') || 'Resident'
  return <dialog ref={dialogRef} className="resident-photo-dialog" aria-label={`${name} profile photo`} onClose={onClose} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
    <button type="button" className="resident-photo-close" aria-label="Close photo" onClick={() => dialogRef.current?.close()}>×</button>
    <div className="resident-photo-circle">{photoUrl ? <img src={photoUrl} alt={`${name} profile`} /> : <span>{photoError || 'Loading photo…'}</span>}</div>
  </dialog>
}

function ImagePreviewDialog({ image, onClose }) {
  const dialogRef = useRef(null)
  useEffect(() => {
    const dialog = dialogRef.current
    if (image && dialog && !dialog.open) dialog.showModal()
    else if (!image && dialog?.open) dialog.close()
  }, [image])
  return <dialog ref={dialogRef} className="resident-photo-dialog" aria-label="Image preview" onClose={onClose} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
    <button type="button" className="resident-photo-close" aria-label="Close image" onClick={() => dialogRef.current?.close()}>×</button>
    {image && <div className="resident-photo-circle"><img src={image.url} alt={image.alt} /></div>}
  </dialog>
}

function ResidentProfileDialog({ resident, onClose }) {
  const dialogRef = useRef(null)
  const [photoUrl, setPhotoUrl] = useState('')
  const [photoError, setPhotoError] = useState('')
  useEffect(() => {
    const dialog = dialogRef.current
    if (resident && dialog && !dialog.open) dialog.showModal()
    else if (!resident && dialog?.open) dialog.close()
  }, [resident])
  useEffect(() => {
    let active = true
    setPhotoUrl('')
    setPhotoError('')
    if (!resident?.profile_photo_path) return () => { active = false }
    void supabase.storage.from('profile-photos').createSignedUrl(resident.profile_photo_path, 300).then(({ data, error }) => {
      if (!active) return
      if (error) setPhotoError(error.message || 'Profile photo unavailable.')
      else setPhotoUrl(data?.signedUrl || '')
    })
    return () => { active = false }
  }, [resident?.profile_photo_path])
  const name = resident?.full_name || [resident?.first_name,resident?.middle_name,resident?.last_name,resident?.suffix].filter(Boolean).join(' ') || 'Resident'
  return <dialog ref={dialogRef} className="resident-profile-dialog" aria-labelledby="resident-profile-title" onClose={onClose} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
    {resident && <><header className="resident-profile-heading"><div className="resident-profile-photo">{photoUrl ? <img src={photoUrl} alt="Resident profile" /> : <span>{name.split(/\s+/).slice(0,2).map((part)=>part[0]).join('').toUpperCase()}</span>}</div><div><p className="eyebrow">Resident profile</p><h2 id="resident-profile-title">{name}</h2><p>{resident.resident_id || 'Resident ID unavailable'} · {resident.account_status || 'Account status unavailable'}</p>{photoError && <small role="status">{photoError}</small>}</div><button type="button" className="resident-profile-close" aria-label="Close resident profile" onClick={() => dialogRef.current?.close()}>×</button></header><dl className="resident-profile-details"><div><dt>Username</dt><dd>{resident.username || 'Not provided'}</dd></div><div><dt>Residential address</dt><dd>{resident.address || 'Not provided'}</dd></div><div><dt>Contact number</dt><dd>{resident.contact_number || 'Not provided'}</dd></div><div><dt>Email address</dt><dd>{resident.email || 'Not provided'}</dd></div><div><dt>Birthdate</dt><dd>{dateLabel(resident.birth_date) || 'Not provided'}</dd></div><div><dt>Barangay</dt><dd>{resident.barangay || 'Not provided'}</dd></div><div><dt>City / municipality</dt><dd>{resident.city_municipality || 'Not provided'}</dd></div><div><dt>Sex</dt><dd>{resident.sex || 'Not provided'}</dd></div></dl></>}
  </dialog>
}

function ResidentsDirectoryPage() {
  const access = useStaffAccess()
  const [residents, setResidents] = useState([])
  const [resident, setResident] = useState(null)
  const [residentToRemove, setResidentToRemove] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    document.title = adminDocumentTitle('Residents')
    if (!access.ready) return
    let active = true
    void supabase.from('residents').select('id,resident_id,full_name,first_name,middle_name,last_name,suffix,address,contact_number,email,birth_date,sex,username,barangay,city_municipality,account_status,profile_photo_path').order('full_name').then(({ data, error }) => {
      if (!active) return
      if (error) setError(error.message)
      else setResidents(data || [])
      setLoading(false)
    })
    return () => { active = false }
  }, [access.ready])
  if (!access.ready) return null
  const removeResident = async (removedResident, result) => {
    setResidents((current) => current.filter((item) => item.id !== removedResident.id))
    setNotice(result?.message || (result?.account_deleted === false
      ? 'Resident records were permanently removed.'
      : 'Resident records and sign-in account were permanently removed.'))
  }
  return <><div className="container"><AuthNav page="residents" /><section className="panel"><h1>Residents</h1><p>Browse resident names and addresses. Select a resident’s name to view their profile.</p>{error && <Message error>{error}</Message>}{notice && <Message>{notice}</Message>}<div className="table-scroll" role="region" aria-label="Resident directory"><table className="resident-directory-table"><thead><tr><th>Name</th><th>Address</th></tr></thead><tbody>{loading ? <tr><td colSpan="2">Loading residents…</td></tr> : residents.length ? residents.map((item) => <tr key={item.id}><td data-label="Name"><a href="#resident-profile" className="resident-profile-link" onClick={(event) => { event.preventDefault(); setResident(item) }}>{item.full_name || [item.first_name,item.middle_name,item.last_name,item.suffix].filter(Boolean).join(' ') || item.resident_id || 'Resident'}</a></td><td data-label="Address"><div className="resident-address-content"><span>{item.address || 'Not provided'}</span><button type="button" className="danger resident-remove-button" onClick={() => { setNotice(''); setResidentToRemove(item) }}>Remove</button></div></td></tr>) : <tr><td colSpan="2">No residents found.</td></tr>}</tbody></table></div></section></div><ResidentProfileDialog resident={resident} onClose={() => setResident(null)} /><ResidentRemovalDialog resident={residentToRemove} onClose={() => setResidentToRemove(null)} onDeleted={removeResident} /></>
}

function ResidentRemovalDialog({ resident, onClose, onDeleted }) {
  const dialogRef = useRef(null)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const dialog = dialogRef.current
    if (resident && dialog && !dialog.open) dialog.showModal()
    else if (!resident && dialog?.open) dialog.close()
    setPassword('')
    setError('')
  }, [resident])
  const remove = async (event) => {
    event.preventDefault()
    if (!resident || !password) return
    setBusy(true)
    setError('')
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('delete-resident', {
        body: { resident_id: resident.id, admin_password: password },
      })
      if (invokeError) {
        let message = invokeError.message || 'The resident could not be removed.'
        try {
          const response = invokeError.context
          if (response?.clone) message = (await response.clone().json())?.message || message
        } catch { /* Keep the function error message. */ }
        throw new Error(message)
      }
      onDeleted(resident, data)
      dialogRef.current?.close()
    } catch (removeError) {
      setError(removeError.message || 'The resident could not be removed.')
    } finally {
      setPassword('')
      setBusy(false)
    }
  }
  return <dialog ref={dialogRef} className="resident-delete-dialog" aria-labelledby="resident-delete-title" onClose={onClose} onCancel={(event) => { if (busy) event.preventDefault() }} onClick={(event) => { if (event.target === event.currentTarget && !busy) event.currentTarget.close() }}>
    {resident && <form className="resident-delete-form" onSubmit={remove}>
      <p className="resident-delete-eyebrow">Permanent deletion</p>
      <h2 id="resident-delete-title">Remove {resident.full_name || 'this resident'}?</h2>
      <p className="resident-delete-warning">This permanently deletes the resident from the database, including their sign-in account, complaints, document requests, assistance requests, verification records, household links, and uploaded files. This is not a status change or void action, and it cannot be undone.</p>
      {error && <p className="resident-delete-error" role="alert">{error}</p>}
      <label>Admin password
        <input type="password" name="admin_password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required disabled={busy} />
      </label>
      <p className="resident-delete-hint">Enter your administrator password to confirm this permanent deletion.</p>
      <div className="resident-delete-actions"><button type="button" className="secondary" onClick={() => dialogRef.current?.close()} disabled={busy}>Cancel</button><button type="submit" className="danger" disabled={busy || !password}>{busy ? 'Removing…' : 'Delete permanently'}</button></div>
    </form>}
  </dialog>
}


function App() {
  const route = window.location.pathname
  const page = route === '/login.html' ? 'login' : route === '/residents.html' ? 'residents' : route === '/showResidents.html' ? 'resident-approvals' : route === '/documentRequests.html' ? 'requests' : route === '/complaints.html' ? 'complaints' : route === '/announcements.html' ? 'announcements' : route === '/officials.html' ? 'officials' : 'dashboard'
  const styles = useMemo(() => `${cssByPage[page] || dashboardCss}\n${responsiveCss}`, [page])
  return <><style>{styles}</style>{page === 'login' ? <Login /> : page === 'dashboard' ? <Dashboard /> : page === 'residents' ? <ResidentsDirectoryPage /> : page === 'resident-approvals' ? <DataTablePage kind="residents" /> : page === 'officials' ? <OfficialsManagementPage Navigation={() => <AuthNav page="officials" />} /> : definitions[page] ? <DataTablePage kind={page} /> : <Dashboard />}</>
}

export default App
