import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './legacy/scripts/supabase.js'
import { supabaseFetch } from './legacy/scripts/data.js'
import responsiveCss from './legacy/scripts/responsive.css?raw'
import accountsCss from './styles/accounts.css?raw'
import announcementsCss from './styles/announcements.css?raw'
import appointmentsCss from './styles/appointments.css?raw'
import assistanceCss from './styles/assistance.css?raw'
import complaintsCss from './styles/complaints.css?raw'
import dashboardCss from './styles/dashboard.css?raw'
import loginCss from './styles/login.css?raw'
import officialsCss from './styles/officials.css?raw'
import requestsCss from './styles/requests.css?raw'
import residentsCss from './styles/residents.css?raw'

const cssByPage = { accounts: accountsCss, announcements: announcementsCss, appointments: appointmentsCss, assistance: assistanceCss, complaints: complaintsCss, dashboard: dashboardCss, login: loginCss, officials: officialsCss, requests: requestsCss, residents: residentsCss }
const paths = {
  dashboard: '/', residents: '/showResidents.html', requests: '/documentRequests.html', complaints: '/complaints.html',
  assistance: '/assistance.html', officials: '/officials.html', announcements: '/announcements.html',
  appointments: '/appointments.html', accounts: '/accounts.html', login: '/login.html',
}
const navSets = {
  dashboard: ['dashboard','residents','requests','complaints','assistance','officials','announcements','appointments','accounts'],
  residents: ['dashboard','residents','requests','complaints','officials','announcements','accounts'],
  requests: ['dashboard','residents','requests','complaints','officials','announcements','accounts'],
  complaints: ['dashboard','residents','requests','complaints','officials','announcements','accounts'],
  officials: ['dashboard','residents','requests','complaints','officials','announcements','accounts'],
  announcements: ['dashboard','residents','requests','complaints','officials','announcements','accounts'],
  accounts: ['dashboard','residents','requests','complaints','officials','announcements','accounts'],
  appointments: ['dashboard','residents','requests','complaints','announcements','appointments'],
  assistance: ['dashboard','requests','complaints','appointments','assistance'],
}
const labels = { dashboard:'Dashboard', residents:'Resident Approvals', requests:'Document Requests', complaints:'Complaints', assistance:'Requests & Assistance', officials:'Officials', announcements:'Announcements', appointments:'Appointments', accounts:'Accounts' }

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
  const access = useStaffAccess(page === 'assistance' || page === 'appointments' ? ['admin','staff'] : ['admin'])
  useEffect(() => {
    document.title = title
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
    if (dialog && !dialogRef.current?.open) dialogRef.current?.showModal()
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
  const hasLinksWrapper=['dashboard','accounts','appointments'].includes(page)
  const logoutClass=['dashboard','accounts','appointments'].includes(page)?'auth-button':page==='assistance'?'secondary':undefined
  return <>
    <nav aria-label="Staff navigation">
      {hasLinksWrapper?<div className="nav-links">{links}</div>:links}
      <button type="button" id="logout-button" className={logoutClass} onClick={() => confirmLogout ? setDialog(true) : void logout()}>Log out</button>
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
  const [stats, setStats] = useState({ total_residents: 0, pending_requests: 0, total_officials: 0, total_announcements: 0 })
  const [pendingAccounts, setPendingAccounts] = useState(0)
  useEffect(() => { if (!access.ready) return; void supabase.rpc('get_admin_dashboard_summary').then(({ data, error }) => {
    if (error) { setStats({ total_residents:'--', pending_requests:'--', total_officials:'--', total_announcements:'--' }); console.error(error); return }
    const values = Array.isArray(data) ? data[0] || {} : data || {}
    setStats({ total_residents: values.total_residents ?? 0, pending_requests: values.pending_requests ?? 0, total_officials: values.total_officials ?? 0, total_announcements: values.total_announcements ?? 0 })
  }) }, [access.ready])
  useEffect(() => { if (!access.ready) return; void supabase.from('residents').select('id', { count:'exact', head:true }).eq('account_status','Pending Verification').then(({ count, error }) => { if (!error) setPendingAccounts(count || 0) }) }, [access.ready])
  return <Shell page="dashboard" title="Barangay Management Dashboard"><h1>Barangay Management Dashboard</h1><div className="summary-grid">
    {[['Total Residents',stats.total_residents,'Active resident records'],['Pending Requests',stats.pending_requests,'Awaiting action'],['Officials',stats.total_officials,'Barangay leadership roster'],['Announcements',stats.total_announcements,'Published notices']].map(([label,value,sub]) => <div className="card" key={label}><div className="label">{label}</div><div className="value">{value}</div><div className="subtext">{sub}</div></div>)}
  </div><section className="status-bar"><h2>Resident account approvals <span className="value">{pendingAccounts}</span></h2><p>{pendingAccounts ? 'Registration requests are waiting for review.' : 'No resident registrations are waiting for review.'}</p><a className="button-link" href="/showResidents.html">Open resident approvals</a></section><div className="status-bar"><h2>System Overview</h2><ul><li>Resident registrations submitted by clients are reviewed before portal access is enabled.</li><li>Document requests can be monitored and updated from Pending to Processing or Completed.</li><li>Barangay officials and announcements are managed centrally for quick access.</li></ul></div></Shell>
}

function Login() {
  const [message, setMessage] = useState({ text: '', type: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    document.title = 'Barangay Staff Login'
    document.body.className = 'login-page'
    void supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return
      const { data: profile } = await supabase.from('app_user_profiles').select('role').eq('user_id', session.user.id).maybeSingle()
      if (['admin','staff'].includes(profile?.role)) window.location.replace(profile.role === 'staff' ? '/assistance.html' : '/')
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
      if (!['admin','staff'].includes(profile?.role)) { await supabase.auth.signOut(); throw new Error('This account does not have staff access.') }
      setMessage({ text:'Signed in. Opening the staff workspace…', type:'success' }); window.location.replace(profile.role === 'staff' ? '/assistance.html' : '/')
    } catch (error) { setMessage({ text:error.message || 'Unable to sign in.', type:'error' }) } finally { setBusy(false) }
  }
  const reset = async (event) => {
    const form = event.currentTarget.form; const email = String(form.elements.email.value || '').trim()
    if (!email) { setMessage({ text:'Enter your email address first.', type:'error' }); form.elements.email.focus(); return }
    const button = event.currentTarget; button.disabled = true
    try { const clientUrl = import.meta.env.VITE_CLIENT_APP_URL || window.location.origin; const redirectTo = new URL('/', clientUrl).toString(); const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo }); if (error) throw error; setMessage({ text:'If an account exists for that email, a password reset link is on its way.', type:'success' }) }
    catch (error) { setMessage({ text:error.message || 'Unable to send the reset link.', type:'error' }) } finally { button.disabled = false }
  }
  return <><div className="card"><h1>Barangay Admin Login</h1><p>Access the barangay management system</p><form id="login-form" onSubmit={submit}>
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
  complaints: { endpoint:'/complaint', name:'complaints', title:'Complaint Submission', formId:'complaint-form', fields:[
    {name:'complaint_id',label:'Complaint ID',type:'text',editable:false},{name:'resident_id',label:'Resident',type:'resident'},{name:'complainant_name',label:'Complainant Name',type:'text',required:true},{name:'complainant_contact',label:'Contact Number',type:'tel'},
    {name:'complaint_type',label:'Complaint Type',type:'select',required:true,options:['Noise','Public Safety','Infrastructure','Sanitation','Other']},{name:'subject',label:'Subject',type:'text',required:true},{name:'description',label:'Description',type:'textarea',required:true},
    {name:'status',label:'Status',type:'select',required:true,options:['Submitted','Under Review','Validated','Resolved','Rejected']},{name:'priority',label:'Priority',type:'select',required:true,options:['Low','Medium','High','Urgent']},
  ] },
  officials: { endpoint:'/official', name:'officials', title:'Barangay Officials', formId:'official-form', fields:[
    {name:'official_id',label:'Official ID',type:'text',editable:false},{name:'full_name',label:'Full Name',type:'text',required:true},{name:'position',label:'Position',type:'text',required:true},{name:'term',label:'Term',type:'text'},{name:'contact_number',label:'Contact Number',type:'tel'},
  ] },
  announcements: { endpoint:'/announcement', name:'announcements', title:'Announcements', formId:'announcement-form', fields:[
    {name:'announcement_id',label:'Announcement ID',type:'text',editable:false},{name:'title',label:'Title',type:'text',required:true},{name:'content',label:'Content',type:'textarea',required:true},{name:'date_published',label:'Date Published',type:'date'},
  ] },
}

const parseResponse = async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.message || 'The request could not be completed.'); return result }
const dateLabel = (value) => value ? new Date(`${String(value).slice(0,10)}T00:00:00`).toLocaleDateString() : ''

function Field({ field, value, onChange, residents, editing = false }) {
  const common = { name:field.name, required:field.required, value:field.type==='date'&&value?String(value).slice(0,10):value??'', onChange: (event) => onChange?.(event.target.value), 'aria-label':field.label }
  if (field.type === 'select' || field.type === 'resident') {
    const options = field.type === 'resident' ? residents.map((resident) => ({ value:resident.id, label:`${resident.full_name} (${resident.resident_id || resident.id})` })) : field.options.map((option) => ({ value:option, label:option }))
    return <select {...common}>{!field.required && <option value="">{field.type === 'resident' ? 'Not a resident' : 'Select...'}</option>}{value && !options.some((option) => String(option.value) === String(value)) && <option value={value}>{value}</option>}{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
  }
  if (field.type === 'textarea') return <textarea {...common} rows={editing ? 3 : undefined} />
  return <input {...common} type={field.type} />
}

function ConfirmDialog({ open, title, description, onCancel, onConfirm, confirmLabel = 'Delete' }) {
  const ref = useRef(null)
  useEffect(() => { if (open && !ref.current?.open) ref.current?.showModal() }, [open])
  return <dialog ref={ref} aria-labelledby="confirm-title" onClose={onCancel}><h2 id="confirm-title">{title}</h2><p>{description}</p><form method="dialog"><button className="secondary" value="cancel" onClick={onCancel}>Cancel</button><button className="danger" value="confirm" onClick={(event) => { event.preventDefault(); onConfirm() }}>{confirmLabel}</button></form></dialog>
}

function DataTablePage({ kind }) {
  const def = definitions[kind]; const access = useStaffAccess()
  const [records, setRecords] = useState([]); const [residents, setResidents] = useState([]); const [message, setMessage] = useState({ text:'', error:false })
  const [busy, setBusy] = useState(false); const [editId, setEditId] = useState(null); const [editValues, setEditValues] = useState({}); const [query, setQuery] = useState(''); const [page, setPage] = useState(1); const [lastPage, setLastPage] = useState(1); const [removeId, setRemoveId] = useState(null); const [receipt, setReceipt] = useState(null)
  const [formKey, setFormKey] = useState(0)
  const [residentFilter, setResidentFilter] = useState('Pending Verification')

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
    document.title = def.title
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
      const created = await parseResponse(await supabaseFetch(def.endpoint, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) }))
      form.reset(); setFormKey((key) => key + 1); setMessage({text: kind === 'complaints' ? 'Complaint submitted successfully.' : 'Record created successfully.',error:false})
      if (kind === 'complaints') setReceipt(created)
      await loadRecords(1,''); setPage(1)
    } catch (error) { setMessage({text:error.message,error:true}) } finally { setBusy(false) }
  }
  const saveEdit = async (record) => {
    const invalid = validate(editValues); if (invalid) { setMessage({text:invalid,error:true}); return }
    setBusy(true)
    try { const changes = Object.fromEntries(def.fields.filter((field) => field.editable !== false).map((field) => [field.name, editValues[field.name]])); await parseResponse(await supabaseFetch(`${def.endpoint}/${encodeURIComponent(record.id)}`, {method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(changes)})); setEditId(null); setMessage({text:kind === 'residents' ? 'Resident updated successfully.' : `${def.title.replace(/s$/,'')} updated successfully.`,error:false}); await loadRecords(page,query) }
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
  const viewResidentPhoto = async (record) => {
    const { data, error } = await supabase.storage.from('profile-photos').createSignedUrl(record.profile_photo_path, 300)
    if (error) setMessage({text:error.message || 'Profile photo could not be opened.',error:true})
    else window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }
  const viewDocumentAttachment = async (attachment) => {
    const viewer = window.open('about:blank', '_blank')
    if (!viewer) { setMessage({text:'Allow pop-ups to view request attachments.',error:true}); return }
    viewer.opener = null
    const { data, error } = await supabase.storage.from('document-request-evidence').createSignedUrl(attachment.object_path, 300)
    if (error) { viewer.close(); setMessage({text:error.message || 'The attachment could not be opened.',error:true}) }
    else viewer.location.href = data.signedUrl
  }
  if (!access.ready) return null
  const bodyHeaders = kind === 'residents' ? ['Resident ID','Full Name','Birth Date','Barangay','Contact','Email','Account Status','Action'] : kind === 'requests' ? ['Reference','Resident','Document','Purpose','Copies','Release Method','Date Requested','Status','Attachments','Action'] : kind === 'complaints' ? ['ID','Complainant','Type','Subject','Status','Priority','Action'] : kind === 'officials' ? ['ID','Name','Position','Term','Contact','Action'] : ['ID','Title','Content','Date','Action']
  const renderValue = (record, field) => {
    if (field.name === 'attachments') return record.attachments?.length ? <div className="attachment-actions">{record.attachments.map((attachment) => <button type="button" className="secondary" key={attachment.id} onClick={() => void viewDocumentAttachment(attachment)}>{attachment.file_name}</button>)}</div> : 'None'
    if (field.name === 'resident_id' && kind === 'requests') return <div className="request-resident-summary" style={{display:"grid",gap:3}}><strong>{record.resident_name || 'Resident account'}</strong><small>{record.resident_contact || 'Contact not on file'}</small><small>{record.resident_email || ''}</small><small>{record.resident_address || 'Address not on file'}</small></div>
    if (field.name === 'resident_id' && kind === 'complaints') return record.resident_name || record.resident_id || 'Unknown'
    if (field.type === 'date') return dateLabel(record[field.name])
    if (kind === 'complaints' && field.name === 'status') return <span className={`status-pill ${String(record.status || 'Submitted').toLowerCase().replace(/\s+/g,'-')}`}>{record.status || 'Submitted'}</span>
    return record[field.name] ?? ''
  }
  return <>
    <div className="container"><AuthNav page={kind} />
      {kind === 'residents' && <><section className="panel"><h1>Resident Account Requests</h1><p>Review registrations submitted through the client portal. Approving a request enables resident services for that account.</p><div className="search-row">{[['Pending Verification','Pending requests'],['Verified','Approved'],['Rejected','Rejected'],['All','All accounts']].map(([value,label])=><button type="button" key={value} className={residentFilter===value?'':'secondary'} onClick={()=>setResidentFilter(value)}>{label}</button>)}</div><Message error={message.error}>{message.text}</Message></section><section className="panel"><h2>{residentFilter==='Pending Verification'?'Pending review':residentFilter==='All'?'All resident accounts':residentFilter}</h2><div className="search-row"><input id="search-input" type="search" placeholder="Search name, email, username, or barangay" value={query} onChange={(event)=>setQuery(event.target.value)} /></div><Table /><div className="pagination"><button type="button" disabled={page<=1} onClick={()=>{const next=page-1;setPage(next);void loadRecords(next,query)}}>Previous</button><span>Page {page} of {lastPage}</span><button type="button" disabled={page>=lastPage} onClick={()=>{const next=page+1;setPage(next);void loadRecords(next,query)}}>Next</button></div></section></>}
      {kind === 'requests' && <><section className="panel"><h1>Document Requests</h1><p>Residents submit requests through the client portal. The resident name is linked from the account on file; review the request details and update its status below.</p><Message error={message.error}>{message.text}</Message></section><section className="panel"><h2>Request List</h2><Table /></section></>}
      {kind === 'complaints' && <><section className="panel"><h1>Complaint Submission</h1><form id="complaint-form" key={formKey} onSubmit={submit}><label>Resident (optional)<select name="resident_id" defaultValue=""><option value="">Not a resident</option>{residents.map((resident)=><option value={resident.id} key={resident.id}>{resident.full_name} ({resident.resident_id || resident.id})</option>)}</select></label><label>Complainant Name<input name="complainant_name" required /></label><label>Contact Number<input type="tel" name="complainant_contact" maxLength="20" /></label><label>Complaint Type<select name="complaint_type" required defaultValue=""><option value="">Select type</option>{['Noise','Public Safety','Infrastructure','Sanitation','Other'].map((value)=><option key={value}>{value}</option>)}</select></label><label>Priority<select name="priority" defaultValue="Medium">{['Low','Medium','High','Urgent'].map((value)=><option key={value}>{value}</option>)}</select></label><label>Subject<input name="subject" required /></label><div style={{gridColumn:'1/-1'}}><label>Details<textarea name="description" required /></label></div><div style={{display:'flex',alignItems:'end'}}><button type="submit" disabled={busy}>Submit Complaint</button></div></form><Message error={message.error}>{message.text}</Message></section><section className="panel"><h2>Complaints Queue</h2><Table /></section><section className={`receipt-box ${receipt ? 'printable' : ''}`} id="complaint-receipt" aria-live="polite"><div className="no-print" style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',marginBottom:16}}><h3>Complaint Receipt</h3><button type="button" className="secondary" id="print-receipt" onClick={()=>window.print()}>Print Receipt</button></div>{receipt && <div id="receipt-content">{[['Complaint ID',receipt.complaint_id || String(receipt.id)],['Complainant',receipt.complainant_name],['Contact',receipt.complainant_contact],['Type',receipt.complaint_type],['Subject',receipt.subject],['Status',receipt.status],['Priority',receipt.priority],['Submitted',new Date(receipt.created_at).toLocaleString()]].map(([key,value])=><p key={key}><strong>{key}: </strong>{value || 'Not provided'}</p>)}<div><strong>Details:</strong><br />{String(receipt.description || '').split('\n').map((line,index)=><span key={index}>{index > 0 && <br />}{line}</span>)}</div></div>}</section></>}
      {(kind === 'officials' || kind === 'announcements') && <><section className="panel"><h1>{kind === 'officials' ? 'Barangay Officials' : 'Announcements'}</h1><form id={def.formId} key={formKey} onSubmit={submit}>
        {kind === 'officials' ? <><label>Full Name<input name="full_name" required /></label><label>Position<input name="position" required /></label><label>Term<input name="term" placeholder="2025-2028" /></label><label>Contact Number<input type="tel" name="contact_number" maxLength="20" /></label></> : <><label>Title<input name="title" required /></label><label>Date Published<input type="date" name="date_published" /></label><div style={{gridColumn:'1/-1'}}><label>Content<textarea name="content" required /></label></div></>}
        <div style={{display:'flex',alignItems:'end'}}><button type="submit" disabled={busy}>{kind === 'officials' ? 'Add Official' : 'Publish Announcement'}</button></div></form><Message error={message.error}>{message.text}</Message></section><section className="panel"><Table /></section></>}
    </div>
    <ConfirmDialog open={removeId !== null} title="Delete this record?" description="This action cannot be undone." onCancel={()=>setRemoveId(null)} onConfirm={deleteRecord} />
  </>

  function Table() {
    return <div className="table-scroll" role="region" aria-label="Scrollable management table" tabIndex="0"><table><thead><tr>{bodyHeaders.map((heading)=><th key={heading}>{heading}</th>)}</tr></thead><tbody>{records.length ? records.map((record)=><tr key={record.id}>{(kind === 'requests' || kind === 'complaints') && <td data-label={kind === 'requests' ? 'Reference' : 'ID'}>{kind === 'requests' ? (record.reference_number || ('REQ-' + String(record.id).padStart(8, '0'))) : record.id}</td>}{def.fields.map((field)=><td key={field.name} data-label={field.label}>{editId === record.id && field.editable !== false ? <Field field={field} value={editValues[field.name]} residents={residents} onChange={(value)=>setEditValues((current)=>({...current,[field.name]:value}))} editing /> : field.name==='account_status' && kind==='residents' ? <span className={`status-pill ${String(record.account_status).toLowerCase().replace(/\s+/g,'-')}`}>{record.account_status}</span> : renderValue(record,field)}</td>)}<td data-label="Actions" data-actions="true"><div className="actions">{kind==='residents' ? <>{record.profile_photo_path && <button type="button" className="secondary" onClick={()=>void viewResidentPhoto(record)}>View photo</button>}{record.account_status==='Pending Verification' && <><button type="button" onClick={()=>void reviewAccount(record,'Verified')} disabled={busy}>Approve</button><button type="button" className="danger" onClick={()=>void reviewAccount(record,'Rejected')} disabled={busy}>Reject</button></>}{record.account_status==='Rejected' && <button type="button" onClick={()=>void reviewAccount(record,'Verified')} disabled={busy}>Approve</button>}</> : editId === record.id ? <><button type="button" onClick={()=>void saveEdit(record)} disabled={busy}>Save</button><button type="button" className="secondary" onClick={()=>{setEditId(null);setMessage({text:'Changes discarded.',error:false})}}>Cancel</button></> : <><button type="button" data-edit-id={record.id} onClick={()=>{setEditId(record.id);setEditValues(Object.fromEntries(def.fields.map((field)=>[field.name,record[field.name] ?? ''])))}}>Edit</button><button type="button" className="danger" data-delete-id={record.id} onClick={()=>setRemoveId(record.id)}>Delete</button></>}</div></td></tr>) : <EmptyRow columns={bodyHeaders.length} />}</tbody></table></div>
  }
}

function EmptyRow({ columns }) { return <tr className="empty-row"><td colSpan={columns} className="muted">No records found.</td></tr> }

function AccountsPage() {
  const access = useStaffAccess(); const [profiles, setProfiles] = useState([]); const [selected, setSelected] = useState(''); const [email, setEmail] = useState(''); const [busy, setBusy] = useState(true); const [message, setMessage] = useState({text:'',error:false})
  useEffect(() => { document.title = 'Account Invitations | Barangay Admin'; if (!access.ready) return; void (async () => {
    try {
      const fetchProfiles = async (table, label, column) => { const all=[]; let start=0; while (true) { const {data,error}=await supabase.from(table).select(`id, full_name, ${column}`).order('id',{ascending:true}).range(start,start+499); if(error) throw error; all.push(...(data||[]).map((item)=>({value:`${label}:${item.id}`,text:`${label==='resident'?'Resident':'Official'} · ${item.full_name||'Unnamed'} · ${item[column]||item.id}`}))); if(!data||data.length<500) return all; start+=500 } }
      setProfiles([...(await fetchProfiles('residents','resident','resident_id')),...(await fetchProfiles('officials','official','official_id'))])
    } catch(error) { setMessage({text:error.message||'Unable to load profiles.',error:true}) } finally { setBusy(false) }
  })() }, [access.ready])
  const submit=async(event)=>{event.preventDefault();const [profile_type,profileId]=selected.split(':');if(!profile_type||!profileId){setMessage({text:'Choose a resident or official profile.',error:true});return}setBusy(true);try{const result=await parseResponse(await supabaseFetch('/account',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile_type,profile_id:Number(profileId),email:email.trim()})}));setMessage({text:result.message||'Invitation sent.',error:false});setEmail('');setSelected('')}catch(error){setMessage({text:error.message||'Unable to send the invitation.',error:true})}finally{setBusy(false)}}
  if(!access.ready)return null
  return <div className="container"><AuthNav page="accounts"/><main className="account-panel"><h1>Invite a resident or official</h1><p>Supabase will email an invitation link. They will choose their password when they accept.</p><form id="account-form" onSubmit={submit}><label htmlFor="profile-choice">Profile</label><select id="profile-choice" required value={selected} disabled={busy} onChange={(event)=>setSelected(event.target.value)}><option value="">{busy?'Loading profiles…':'Choose a profile…'}</option>{profiles.map((profile)=><option key={profile.value} value={profile.value}>{profile.text}</option>)}</select><label htmlFor="account-email">Email address</label><input id="account-email" name="email" type="email" autoComplete="email" required value={email} onChange={(event)=>setEmail(event.target.value)} /><button type="submit" disabled={busy}>Send invitation</button></form><div id="message" aria-live="polite" className={message.error?'error':'success'}>{message.text}</div></main></div>
}

const appointmentStatuses=['Requested','Confirmed','Rescheduled','Cancelled','Completed','No-show']
const localDate=(value)=>value?new Date(`${value}T12:00:00+08:00`).toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric',timeZone:'Asia/Manila'}):'—'
const localTime=(value)=>value?new Date(`2000-01-01T${value}+08:00`).toLocaleTimeString('en-PH',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Manila'}):'—'
const errorText=(error)=>error?.message||String(error)

function AppointmentsPage() {
  const access=useStaffAccess(['admin','staff'],false); const [types,setTypes]=useState([]); const [settings,setSettings]=useState(null); const [availability,setAvailability]=useState([]); const [bookings,setBookings]=useState([]); const [bookingStatusesById,setBookingStatusesById]=useState({}); const [history,setHistory]=useState(null); const [message,setMessage]=useState({text:'',error:false}); const [filterDate,setFilterDate]=useState(''); const [filterStatus,setFilterStatus]=useState(''); const [typeEdit,setTypeEdit]=useState(null)
  const say=(text,error=false)=>setMessage({text,error})
  const typeNameRef=useRef(null)
  const loadTypes=async()=>{const {data,error}=await supabase.from('appointment_types').select('*').order('name');if(error)throw error;setTypes(data||[])}
  const loadSettings=async()=>{const {data,error}=await supabase.from('appointment_settings').select('resident_daily_limit,online_change_cutoff_hours,contact_instructions').eq('id',true).single();if(error)throw error;setSettings(data)}
  const loadAvailability=async()=>{const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Manila'});const {data,error}=await supabase.from('appointment_availability').select('*').gte('available_date',today).order('available_date').order('starts_at').limit(300);if(error)throw error;setAvailability(data||[])}
  const loadBookings=useCallback(async()=>{let query=supabase.from('appointments').select('id,reference,status,purpose,resident_name,resident_contact,resident_instructions,assigned_to,appointment_types(name,duration_minutes),appointment_availability(available_date,starts_at,ends_at,location)').order('created_at',{ascending:false}).limit(200);if(filterStatus)query=query.eq('status',filterStatus);const {data,error}=await query;if(error)throw error;setBookings((data||[]).filter((item)=>!filterDate||item.appointment_availability?.available_date===filterDate))},[filterStatus,filterDate])
  useEffect(()=>{document.title='Appointments · Barangay Management';if(!access.ready)return;void Promise.resolve().then(()=>Promise.all([loadTypes(),loadSettings(),loadAvailability()])).catch((error)=>say(errorText(error),true))},[access.ready])
  useEffect(()=>{if(access.ready)void Promise.resolve().then(loadBookings).catch((error)=>say(errorText(error),true))},[access.ready,loadBookings])
  const typeSubmit=async(event)=>{event.preventDefault();const form=event.currentTarget;const values=Object.fromEntries(new FormData(form));values.duration_minutes=Number(values.duration_minutes);values.online_booking=values.online_booking==='true';values.updated_at=new Date().toISOString();const query=typeEdit?supabase.from('appointment_types').update(values).eq('id',typeEdit.id):supabase.from('appointment_types').insert(values);const {error}=await query;if(error)say(error.message,true);else{say('Appointment type saved.');setTypeEdit(null);form.reset();await loadTypes()}}
  const editType=(item)=>setTypeEdit(item)
  useEffect(()=>{if(typeEdit)typeNameRef.current?.focus()},[typeEdit])
  const settingsSubmit=async(event)=>{event.preventDefault();const form=event.currentTarget;const updated_by=(await supabase.auth.getUser()).data.user.id;const {error}=await supabase.from('appointment_settings').update({resident_daily_limit:Number(form.elements.resident_daily_limit.value),online_change_cutoff_hours:Number(form.elements.online_change_cutoff_hours.value),contact_instructions:form.elements.contact_instructions.value.trim(),updated_by,updated_at:new Date().toISOString()}).eq('id',true);if(error)say(error.message,true);else say('Appointment rules and contact instructions saved.')}
  const availabilitySubmit=async(event)=>{event.preventDefault();const form=event.currentTarget;const values=Object.fromEntries(new FormData(form));values.capacity=Number(values.capacity);values.blocked=values.blocked==='true';values.created_by=(await supabase.auth.getUser()).data.user.id;values.updated_by=values.created_by;const {error}=await supabase.from('appointment_availability').upsert(values,{onConflict:'available_date,starts_at,ends_at'});if(error)say(error.message,true);else{say('Office availability saved.');form.reset();form.elements.location.value='Barangay Hall';form.elements.capacity.value='1';await loadAvailability()}}
  const typeToggle=async(item)=>{const {error}=await supabase.from('appointment_types').update({active:!item.active,updated_at:new Date().toISOString()}).eq('id',item.id);if(error)say(error.message,true);else{say('Appointment type updated.');await loadTypes()}}
  const historyQuery=async(table,id,column)=>{const {data,error}=await supabase.from(table).select(table==='appointment_availability_history'?'action,details,created_at':'action,details,created_at,changed_by').eq(column,id).order('created_at',{ascending:false});if(error){say(error.message,true);return}setHistory(data||[])}
  const saveStatus=async(item)=>{const value=bookingStatusesById[item.id]||item.status;const {error}=await supabase.rpc('staff_update_appointment',{appointment_key:Number(item.id),next_status:value,instructions:null,assignee:null});if(error)say(error.message,true);else{setBookingStatusesById((current)=>{const next={...current};delete next[item.id];return next});say('Appointment status updated.');await loadBookings()}}
  const saveInstructions=async(item)=>{const instructions=window.prompt('Resident-visible update or preparation instruction:');if(instructions===null)return;const {error}=await supabase.rpc('staff_update_appointment',{appointment_key:Number(item.id),next_status:item.status,instructions,assignee:null});if(error)say(error.message,true);else{say('Resident instructions saved.');await loadBookings()}}
  const reschedule=async(booking)=>{const date=window.prompt('Enter the new appointment date (YYYY-MM-DD):',booking.appointment_availability?.available_date||'');if(!date)return;const {data:slots,error}=await supabase.from('appointment_availability').select('*').eq('available_date',date).eq('blocked',false).order('starts_at');if(error){say(error.message,true);return}const {data:occupied,error:occupiedError}=await supabase.from('appointments').select('id,availability_id,appointment_availability(available_date,starts_at,ends_at)').in('status',['Requested','Confirmed','Rescheduled']);if(occupiedError){say(occupiedError.message,true);return}const options=(slots||[]).filter((slot)=>{const duration=(new Date(`2000-01-01T${slot.ends_at}`)-new Date(`2000-01-01T${slot.starts_at}`))/60000;if(duration<(booking.appointment_types?.duration_minutes||30))return false;const taken=(occupied||[]).filter((row)=>row.id!==booking.id&&row.appointment_availability?.available_date===date&&row.appointment_availability.starts_at<slot.ends_at&&row.appointment_availability.ends_at>slot.starts_at).length;return taken<slot.capacity});if(!options.length){say('No available appointment times on that date.',true);return}const text=options.map((slot,index)=>`${index+1}. ${localTime(slot.starts_at)} · ${slot.capacity} capacity · ${slot.location}`).join('\n');const choice=Number(window.prompt(`Available times for ${date}:\n${text}\n\nEnter a number to choose a time:`));const selected=options[choice-1];if(!selected||!window.confirm(`Reschedule ${booking.reference} to ${date} at ${localTime(selected.starts_at)}?`))return;const {error:moveError}=await supabase.rpc('staff_reschedule_appointment',{appointment_key:booking.id,new_slot_id:selected.id});if(moveError)say(moveError.message,true);else{say('Appointment rescheduled and resident history updated.');await loadBookings()}}
  const removeSlot=async(id)=>{const {error}=await supabase.from('appointment_availability').delete().eq('id',id);if(error)say(error.message,true);else{say('Availability removed.');await loadAvailability()}}
  if(!access.ready)return null
  return <main className="container"><AuthNav page="appointments" confirmLogout={false}/><h1>Appointment scheduling</h1><p className="muted">Manage booking types, office availability, closures, and resident appointments. Times use barangay local time (Asia/Manila).</p><p id="message" aria-live="polite" className={message.text?(message.error?'message error':'message'):''}>{message.text}</p>
    <section className="panel"><h2>Appointment types</h2><div id="types" className="grid">{types.map((item)=><article className="panel" key={item.id}><strong>{item.name}</strong><p className="muted">{item.description}</p><p className="muted">{item.duration_minutes} minutes · {item.online_booking?'Online booking':'Staff booking only'} · {item.active?'Active':'Inactive'}</p><p className="muted">Preparation: {item.preparation||'None specified'}</p><button className="small-btn" onClick={()=>editType(item)}>Edit</button> <button className="small-btn" onClick={()=>void typeToggle(item)}>{item.active?'Deactivate':'Activate'}</button></article>)}{!types.length&&<p className="muted">No appointment types.</p>}</div><form id="type-form" key={typeEdit?.id||'new'} className="form-row" onSubmit={typeSubmit}><label className="field">Name<input ref={typeNameRef} name="name" required maxLength="120" defaultValue={typeEdit?.name||''} /></label><label className="field">Duration (minutes)<input name="duration_minutes" type="number" min="10" max="240" defaultValue={typeEdit?.duration_minutes||30} required /></label><label className="field">Description<input name="description" maxLength="500" defaultValue={typeEdit?.description||''} /></label><label className="field">Preparation / documents<input name="preparation" maxLength="1000" defaultValue={typeEdit?.preparation||''} /></label><label className="field">Online booking<select name="online_booking" defaultValue={String(typeEdit?.online_booking??true)}><option value="true">Available</option><option value="false">Staff only</option></select></label><button className="primary">{typeEdit?'Save changes':'Add type'}</button></form></section>
    <section className="panel"><h2>Booking rules and resident contact</h2><form id="settings-form" key={settings?'loaded':'loading'} className="form-row" onSubmit={settingsSubmit}><label className="field">Maximum appointments per resident per day<input name="resident_daily_limit" type="number" min="1" max="20" defaultValue={settings?.resident_daily_limit} required /></label><label className="field">Online change cutoff (hours before visit)<input name="online_change_cutoff_hours" type="number" min="0" max="168" defaultValue={settings?.online_change_cutoff_hours} required /></label><label className="field">Contact instructions shown to residents<input name="contact_instructions" maxLength="500" defaultValue={settings?.contact_instructions} required /></label><button className="primary">Save settings</button></form></section>
    <section className="panel"><h2>Office time slots and closures</h2><p className="muted">Add one row for each bookable time slot. Use blocked rows for holidays, office closures, or other unavailable periods.</p><form className="form-row" onSubmit={availabilitySubmit}><label className="field">Date<input name="available_date" type="date" required /></label><label className="field">Start<input name="starts_at" type="time" required /></label><label className="field">End<input name="ends_at" type="time" required /></label><label className="field">Capacity per slot<input name="capacity" type="number" min="1" max="100" defaultValue="1" required /></label><label className="field">Location<input name="location" defaultValue="Barangay Hall" required /></label><label className="field">Availability<select name="blocked" defaultValue="false"><option value="false">Open</option><option value="true">Blocked / closure</option></select></label><label className="field">Closure note (optional)<input name="closure_note" maxLength="250" /></label><button className="primary">Save availability</button></form><div className="table-wrap">{availability.length>0&&<table><thead><tr><th>Date</th><th>Hours</th><th>Capacity</th><th>Location</th><th>Availability</th><th></th></tr></thead><tbody>{availability.map((item)=><tr key={item.id}><td>{localDate(item.available_date)}</td><td>{localTime(item.starts_at)} – {localTime(item.ends_at)}</td><td>{item.capacity}</td><td>{item.location}</td><td>{item.blocked?`Blocked ${item.closure_note||''}`:'Open'}</td><td><button className="small-btn" onClick={()=>void historyQuery('appointment_availability_history',item.id,'availability_id')}>History</button> <button className="small-btn" onClick={()=>void removeSlot(item.id)}>Remove</button></td></tr>)}</tbody></table>}</div></section>
    <section className="panel"><h2>Bookings</h2><div className="form-row"><label className="field">Filter date<input id="filter-date" type="date" value={filterDate} onChange={(event)=>setFilterDate(event.target.value)} /></label><label className="field">Status<select id="filter-status" value={filterStatus} onChange={(event)=>setFilterStatus(event.target.value)}><option value="">All statuses</option>{appointmentStatuses.map((status)=><option key={status}>{status}</option>)}</select></label><button id="refresh" className="small-btn" onClick={()=>void loadBookings().catch((error)=>say(errorText(error),true))}>Refresh</button></div><div className="table-wrap">{bookings.length>0?<table><thead><tr><th>Resident</th><th>Appointment</th><th>Date and time</th><th>Status</th><th>Update</th><th>History</th></tr></thead><tbody>{bookings.map((item)=><tr key={item.id}><td>{item.resident_name||'Resident'}<br/><span className="muted">{item.resident_contact||''}</span></td><td>{item.appointment_types?.name}<br/><span className="muted">{item.reference}</span></td><td>{localDate(item.appointment_availability?.available_date)}<br/>{localTime(item.appointment_availability?.starts_at)} · {item.appointment_availability?.location}</td><td>{item.status}</td><td><select id={`status-${item.id}`} aria-label={`Status for ${item.reference}`} value={bookingStatusesById[item.id]||item.status} onChange={(event)=>setBookingStatusesById((current)=>({...current,[item.id]:event.target.value}))}>{['Confirmed','Requested','Rescheduled','Cancelled','Completed','No-show'].map((status)=><option key={status}>{status}</option>)}</select><button className="small-btn" onClick={()=>void saveStatus(item)}>Save</button><br/><button className="small-btn" onClick={()=>void saveInstructions(item)}>Resident update</button> <button className="small-btn" onClick={()=>void reschedule(item)}>Reschedule</button></td><td><button className="small-btn" onClick={()=>void historyQuery('appointment_change_history',item.id,'appointment_id')}>View</button></td></tr>)}</tbody></table>:<p className="muted">No bookings match this filter.</p>}</div></section>
    <section className="panel"><h2>Booking change history</h2><div id="history" className="table-wrap muted">{history===null?'Select a booking to view its change history.':history.length===0?'No history recorded.':<table><thead><tr><th>When</th><th>Action</th><th>Details</th></tr></thead><tbody>{history.map((entry,index)=><tr key={`${entry.created_at}-${index}`}><td>{new Date(entry.created_at).toLocaleString('en-PH',{timeZone:'Asia/Manila'})}</td><td>{entry.action}</td><td>{JSON.stringify(entry.details)}</td></tr>)}</tbody></table>}</div></section>
  </main>
}

const assistanceStatuses=['Submitted','Under Review','Action Required','Assigned','In Progress','Referred','Completed','Closed']
const assistanceCategories=['Assistance from barangay officials','Barangay visit','Community assistance','Referral to another government office','Assistance for senior citizens','Assistance for persons with disabilities','Assistance for families in need','Other general inquiry']
const dateTime=(value)=>value?new Date(value).toLocaleString():'—'

function AssistancePage() {
  const access=useStaffAccess(['admin','staff']);const [rows,setRows]=useState([]);const [current,setCurrent]=useState(null);const [detail,setDetail]=useState(null);const [events,setEvents]=useState([]);const [attachments,setAttachments]=useState([]);const [filters,setFilters]=useState({status:'',category:'',from:'',to:'',tracking:'',assignee:''});const [message,setMessage]=useState({text:'',error:false});const [busy,setBusy]=useState(false)
  const say=(text,error=false)=>setMessage({text,error})
  const loadQueue=useCallback(async()=>{const activeFilters=filters;let query=supabase.from('assistance_requests').select('id,tracking_number,category,status,assigned_to,created_at,updated_at,resident_id').order('created_at',{ascending:false}).limit(300);if(activeFilters.status)query=query.eq('status',activeFilters.status);if(activeFilters.category)query=query.eq('category',activeFilters.category);if(activeFilters.tracking.trim())query=query.ilike('tracking_number',`%${activeFilters.tracking.trim()}%`);if(activeFilters.assignee.trim())query=query.eq('assigned_to',activeFilters.assignee.trim());if(activeFilters.from)query=query.gte('created_at',`${activeFilters.from}T00:00:00`);if(activeFilters.to)query=query.lte('created_at',`${activeFilters.to}T23:59:59`);const {data,error}=await query;if(error){say(error.message,true);return}setRows(data||[])},[filters])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(()=>{document.title='Requests & Assistance | Staff';if(access.ready)void Promise.resolve().then(loadQueue)},[access.ready])
  const openRequest=async(id)=>{say('');const {data:row,error}=await supabase.from('assistance_requests').select('*').eq('id',id).single();if(error){say(error.message,true);return}setCurrent(row);setDetail(row);const [eventResult,fileResult]=await Promise.all([supabase.from('assistance_request_events').select('id,event_type,status,message,resident_visible,actor_id,created_at').eq('request_id',id).order('created_at'),supabase.from('assistance_request_attachments').select('id,file_name,object_path').eq('request_id',id).order('created_at')]);if(eventResult.error||fileResult.error){say((eventResult.error||fileResult.error).message,true);return}setEvents(eventResult.data||[]);setAttachments(fileResult.data||[])}
  const saveUpdate=async(event)=>{event.preventDefault();if(!current)return;const form=event.currentTarget;const assigned=form.elements.assigned_to.value.trim()||null;const assignedName=form.elements.assigned_personnel.value.trim()||null;const status=form.elements.status.value;const response=form.elements.response.value.trim();const internal=form.elements.internal_note.value.trim();const follow=form.elements.follow_up.value.trim();if(assigned&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assigned)){say('Enter a valid staff account UUID or leave assignment blank.',true);return}setBusy(true);say('Saving update…');try{const {error:updateError}=await supabase.from('assistance_requests').update({assigned_to:assigned,assigned_personnel:assignedName,status,updated_at:new Date().toISOString()}).eq('id',current.id);if(updateError)throw updateError;const next=[];if(assigned!==current.assigned_to)next.push({request_id:current.id,event_type:'assignment',message:assigned?`Assigned to staff account ${assigned}.`:'Assignment cleared.',resident_visible:true,status});if(status!==current.status)next.push({request_id:current.id,event_type:'status',message:`Status changed to ${status}.`,resident_visible:true,status});if(response)next.push({request_id:current.id,event_type:'response',message:response,resident_visible:true,status});if(internal)next.push({request_id:current.id,event_type:'internal_note',message:internal,resident_visible:false,status});if(follow)next.push({request_id:current.id,event_type:'follow_up',message:follow,resident_visible:true,status});if(next.length){const {error}=await supabase.from('assistance_request_events').insert(next);if(error)throw error}say('Request updated and activity recorded.');await openRequest(current.id);form.reset()}catch(error){say(error.message||'Could not save update.',true)}finally{setBusy(false)}}
  const openAttachment=async(file)=>{const {data,error}=await supabase.storage.from('assistance-private').createSignedUrl(file.object_path,60);if(error)say(error.message,true);else window.open(data.signedUrl,'_blank','noopener,noreferrer')}
  if(!access.ready)return null
  return <main className="container"><AuthNav page="assistance" confirmLogout={false}/><h1>Requests &amp; Assistance</h1><Message error={message.error}>{message.text}</Message>
    {!current?<section className="panel" id="queue-panel"><h2>Request queue</h2><div className="filters"><label>Status<select value={filters.status} onChange={(event)=>setFilters({...filters,status:event.target.value})}><option value="">All statuses</option>{assistanceStatuses.map((item)=><option key={item}>{item}</option>)}</select></label><label>Category<select value={filters.category} onChange={(event)=>setFilters({...filters,category:event.target.value})}><option value="">All categories</option>{assistanceCategories.map((item)=><option key={item}>{item}</option>)}</select></label><label>Submitted after<input type="date" value={filters.from} onChange={(event)=>setFilters({...filters,from:event.target.value})}/></label><label>Submitted before<input type="date" value={filters.to} onChange={(event)=>setFilters({...filters,to:event.target.value})}/></label><label>Tracking number<input placeholder="BAR-…" value={filters.tracking} onChange={(event)=>setFilters({...filters,tracking:event.target.value})}/></label><label>Assigned personnel UUID<input placeholder="Optional" value={filters.assignee} onChange={(event)=>setFilters({...filters,assignee:event.target.value})}/></label><button id="refresh" onClick={()=>void loadQueue()}>Apply filters</button></div><div id="queue" className="request-list" role="list" aria-live="polite">{rows.length?rows.map((row)=><button className="request-row" key={row.id} onClick={()=>void openRequest(row.id)}><span><strong>{row.tracking_number} · {row.category}</strong><small>{row.status} · Submitted {dateTime(row.created_at)} · Assigned {row.assigned_to?'Yes':'No'}</small></span><span>Open →</span></button>):<p>No requests match these filters.</p>}</div></section>:<section className="panel" id="detail-panel"><button type="button" className="secondary" id="back" onClick={()=>{setCurrent(null);setDetail(null);void loadQueue()}}>← Queue</button><h2>{detail?.tracking_number} · {detail?.category}</h2><div className="detail-grid">{[['Status',<b className="badge">{detail?.status}</b>],['Resident ID',detail?.resident_id],['Submitted',dateTime(detail?.created_at)],['Last updated',dateTime(detail?.updated_at)],['Assigned personnel',detail?.assigned_personnel||detail?.assigned_to||'Not assigned'],['Description',detail?.description],...(detail?.preferred_date?[['Visit preference',`${detail.preferred_date} ${detail.preferred_time||''} · ${detail.visit_location||'No location'}`]]:[])].map(([key,value])=><Fragment key={key}><span>{key}</span><span>{value}</span></Fragment>)}</div><h3>Attachments</h3><div id="attachments">{attachments.length?attachments.map((file)=><p key={file.id}><button className="secondary" type="button" onClick={()=>void openAttachment(file)}>Open {file.file_name}</button></p>):<p>No attachments.</p>}</div><h3>Staff activity</h3><ol id="history" className="history">{events.length?events.map((event)=><li key={event.id}><strong>{event.event_type.replaceAll('_',' ')}{event.status?` · ${event.status}`:''}</strong><small>{dateTime(event.created_at)} · {event.resident_visible?'Resident visible':'Internal'}</small><p>{event.message}</p><small>Recorded by {event.actor_id}</small></li>):<li>No staff activity recorded yet.</li>}</ol><form id="update-form" key={detail?.updated_at} className="update-form" onSubmit={saveUpdate}><h3>Assignment and follow-up</h3><label>Assigned personnel user ID<input name="assigned_to" defaultValue={detail?.assigned_to||''} placeholder="UUID of staff account" /></label><label>Assigned personnel name<input name="assigned_personnel" defaultValue={detail?.assigned_personnel||''} maxLength="160" placeholder="Name shown to the resident" /></label><label>Current status<select name="status" defaultValue={detail?.status} required>{assistanceStatuses.map((item)=><option key={item}>{item}</option>)}</select></label><label>Resident-visible response<textarea name="response" placeholder="Visible in the resident’s request tracking" /></label><label>Internal staff note<textarea name="internal_note" placeholder="Staff only; never shown to the resident" /></label><label>Follow-up action, referral, or visit arrangement<textarea name="follow_up" placeholder="Record a referral, next step, or visit arrangement" /></label><button id="save-update" disabled={busy}>Save update</button></form></section>}
  </main>
}

function App() {
  const route = window.location.pathname
  const page = route === '/login.html' ? 'login' : route === '/showResidents.html' ? 'residents' : route === '/documentRequests.html' ? 'requests' : route === '/complaints.html' ? 'complaints' : route === '/officials.html' ? 'officials' : route === '/announcements.html' ? 'announcements' : route === '/accounts.html' ? 'accounts' : route === '/appointments.html' ? 'appointments' : route === '/assistance.html' ? 'assistance' : 'dashboard'
  const styles = useMemo(() => `${cssByPage[page] || dashboardCss}\n${responsiveCss}`, [page])
  return <><style>{styles}</style>{page === 'login' ? <Login /> : page === 'dashboard' ? <Dashboard /> : definitions[page] ? <DataTablePage kind={page} /> : page === 'accounts' ? <AccountsPage /> : page === 'appointments' ? <AppointmentsPage /> : <AssistancePage />}</>
}

export default App
