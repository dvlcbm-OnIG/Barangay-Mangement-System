import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase.js'
import ResidentSidebar from './ResidentSidebar.jsx'
import './ResidentProfile.css'

const statusCopy = {
  'Not Submitted': 'Submit one of the documents accepted by your barangay to begin residency review.',
  'Pending Review': 'Your information is with barangay staff. Uploading a document does not verify residency.',
  Verified: 'Barangay staff have verified your residency.',
  'Action Required': 'Please review the staff instructions and submit corrected information or a new document.',
  Rejected: 'This submission was not accepted. Review the staff remarks or contact the barangay office.',
}
const niceDate = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : 'Not provided'

export default function ResidentProfile({ session, onBack, onNavigate, onSignOut }) {
  const [resident, setResident] = useState(null)
  const [household, setHousehold] = useState(null)
  const [members, setMembers] = useState([])
  const [submissions, setSubmissions] = useState([])
  const [corrections, setCorrections] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(false)
  const [photoUrl, setPhotoUrl] = useState('')
  const [uploading, setUploading] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const { data: link, error: linkError } = await supabase.from('app_user_profiles').select('resident_id,role').eq('user_id', session.user.id).maybeSingle()
      if (linkError) throw linkError
      if (link?.role !== 'resident' || !link.resident_id) throw new Error('Resident profile access is unavailable.')
      const [r, s, c, membership] = await Promise.all([
        supabase.from('residents').select('id,full_name,first_name,middle_name,last_name,suffix,address,contact_number,email,birth_date,account_status,verification_status,verification_guidance,verification_remarks,profile_photo_path').eq('id', link.resident_id).single(),
        supabase.from('residency_submissions').select('id,document_name,document_type,submitted_at,status,resident_note,staff_remarks,document_path').eq('resident_id', link.resident_id).order('submitted_at',{ascending:false}),
        supabase.from('profile_correction_requests').select('id,category,requested_change,reason,status,staff_remarks,created_at').eq('resident_id', link.resident_id).order('created_at',{ascending:false}),
        supabase.from('household_members').select('household_id,resident_id,relationship_to_head,households(id,household_code,address,household_head_resident_id)').eq('resident_id',link.resident_id).maybeSingle(),
      ])
      for (const result of [r,s,c,membership]) if (result.error) throw result.error
      setResident(r.data); setSubmissions(s.data || []); setCorrections(c.data || [])
      const group = membership.data?.households
      setHousehold(group || null)
      if (group) {
        const { data, error: membersError } = await supabase.rpc('get_my_household_roster')
        if (membersError) throw membersError
        setMembers(data || [])
      } else setMembers([])
      if (r.data.profile_photo_path) {
        const { data } = await supabase.storage.from('profile-photos').createSignedUrl(r.data.profile_photo_path, 1800)
        setPhotoUrl(data?.signedUrl || '')
      }
    } catch (e) { setError(e.message || 'Profile information could not be loaded.') }
    finally { setLoading(false) }
  }, [session.user.id])
  // Initial loading is an asynchronous Supabase fetch; its loading state is set inside load.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load() }, [load])
  const status = resident?.verification_status || 'Not Submitted'
  const staffOnlyName = useMemo(() => [resident?.first_name,resident?.middle_name,resident?.last_name,resident?.suffix].filter(Boolean).join(' '), [resident])

  const saveProfile = async (event) => {
    event.preventDefault(); const form = event.currentTarget
    if (!form.reportValidity()) return
    const fd = new FormData(form), address = String(fd.get('address')).trim(), phone = String(fd.get('contact_number')).replace(/[\s().-]/g,'')
    if (!/^(09\d{9}|\+639\d{9}|639\d{9})$/.test(phone)) { setError('Enter a valid Philippine mobile number.'); return }
    const confirmed = window.confirm(`Save your contact details?\n\nContact number: ${phone}\n\nYour registered address stays unchanged. Request an address correction below for staff review.`)
    if (!confirmed) return
    setSaving(true); setError(''); setNotice('')
    try {
      const { error: updateError } = await supabase.rpc('update_my_resident_profile', { p_address: address, p_contact_number: phone, p_profile_photo_path: resident.profile_photo_path || null })
      if (updateError) throw updateError
      setEditing(false); setNotice('Your profile was updated. Address changes may require barangay review.'); await load()
    } catch (e) { setError(e.message || 'Your profile could not be saved.') }
    finally { setSaving(false) }
  }

  const submitEvidence = async (event) => {
    event.preventDefault(); const form = event.currentTarget, fd = new FormData(form), file = fd.get('evidence')
    if (!(file instanceof File) || !file.size) { setError('Choose a document to upload.'); return }
    if (!['application/pdf','image/jpeg','image/png'].includes(file.type)) { setError('Use a PDF, JPG, or PNG document.'); return }
    if (file.size > 10 * 1024 * 1024) { setError('The document must be 10 MB or smaller.'); return }
    const { data: link, error: linkError } = await supabase.from('app_user_profiles').select('resident_id').eq('user_id',session.user.id).single()
    if (linkError) { setError(linkError.message); return }
    setUploading(true); setError(''); setNotice('')
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-90), path = `${link.resident_id}/${crypto.randomUUID()}-${safeName}`
    try {
      const { error: uploadError } = await supabase.storage.from('residency-evidence').upload(path,file,{contentType:file.type,upsert:false})
      if (uploadError) throw uploadError
      const { error: insertError } = await supabase.from('residency_submissions').insert({ resident_id:link.resident_id,document_path:path,document_name:file.name,document_type:String(fd.get('document_type')),resident_note:String(fd.get('note') || '').trim() || null })
      if (insertError) { await supabase.storage.from('residency-evidence').remove([path]); throw insertError }
      form.reset(); setNotice('Document submitted. Your status remains Pending Review until staff review it.'); await load()
    } catch (e) { setError(e.message || 'Document upload failed. Please try again.') }
    finally { setUploading(false) }
  }

  const requestCorrection = async (event) => {
    event.preventDefault(); const form=event.currentTarget, fd=new FormData(form)
    const requested = String(fd.get('requested_change')).trim(), reason=String(fd.get('reason')).trim()
    if (!requested || !reason) return
    setSaving(true); setError('')
    try {
      const { data: link,error: linkError }=await supabase.from('app_user_profiles').select('resident_id').eq('user_id',session.user.id).single(); if(linkError) throw linkError
      const {error: insertError}=await supabase.from('profile_correction_requests').insert({resident_id:link.resident_id,category:String(fd.get('category')),requested_change:requested,reason}); if(insertError) throw insertError
      form.reset(); setNotice('Your correction request was sent to barangay staff for review.'); await load()
    } catch(e) {setError(e.message || 'Correction request could not be sent.')} finally {setSaving(false)}
  }

  const changePhoto = async (event) => {
    const file=event.target.files?.[0]; if(!file) return
    if(!['image/jpeg','image/png'].includes(file.type)||file.size>3*1024*1024){setError('Choose a JPG or PNG photo up to 3 MB.');return}
    const {data:link,error:linkError}=await supabase.from('app_user_profiles').select('resident_id').eq('user_id',session.user.id).single(); if(linkError){setError(linkError.message);return}
    setUploading(true);setError('')
    const path=`${link.resident_id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`
    const {error:uploadError}=await supabase.storage.from('profile-photos').upload(path,file,{contentType:file.type,upsert:false})
    if(uploadError){setError(uploadError.message);setUploading(false);return}
    const {error:saveError}=await supabase.rpc('update_my_resident_profile',{p_address:resident.address,p_contact_number:resident.contact_number,p_profile_photo_path:path})
    if(saveError){setError(saveError.message);setUploading(false);return}
    setNotice('Profile photo updated.'); await load();setUploading(false)
  }

  const changePassword = async (event) => {
    event.preventDefault(); const fd=new FormData(event.currentTarget), next=String(fd.get('new_password')), confirm=String(fd.get('confirm_password'))
    if(next.length<12||next.length>128){setError('Use a password between 12 and 128 characters.');return}
    if(next!==confirm){setError('The new passwords do not match.');return}
    setSaving(true);setError('')
    const {error:passwordError}=await supabase.auth.updateUser({password:next})
    if(passwordError)setError(passwordError.message);else{event.currentTarget.reset();setNotice('Your password was changed successfully.')};setSaving(false)
  }
  const changeEmail = async (event) => {
    event.preventDefault(); const form=event.currentTarget, email=String(new FormData(form).get('new_email')||'').trim().toLowerCase()
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){setError('Enter a valid email address.');return}
    setSaving(true);setError('');const {error:emailError}=await supabase.auth.updateUser({email})
    if(emailError)setError(emailError.message);else{form.reset();setNotice('Check your email to confirm this change. Your registered profile email updates after confirmation.')};setSaving(false)
  }

  if (loading) return <div className="resident-shell"><ResidentSidebar activePage="profile" mobileNavOpen={mobileNavOpen} setMobileNavOpen={setMobileNavOpen} onNavigate={onNavigate} onSignOut={onSignOut}/><main className="resident-main"><header className="resident-topbar"><button className="mobile-menu-button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation">☰</button><span>Resident Portal <span className="crumb">/ My Profile</span></span></header><div className="profile-page" role="status">Loading your private profile-</div></main></div>
  return <div className="resident-shell" id="profile-top">
    <ResidentSidebar activePage="profile" mobileNavOpen={mobileNavOpen} setMobileNavOpen={setMobileNavOpen} onNavigate={onNavigate} onSignOut={onSignOut}/>
    <main className="resident-main"><header className="resident-topbar"><button className="mobile-menu-button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation">☰</button><span>Resident Portal <span className="crumb">/ My Profile</span></span><button className="section-link" onClick={onBack}>Back to home</button></header>
      <div className="profile-page"><div className="profile-title"><div><p className="eyebrow">Resident services</p><h1>My Profile</h1><p>Manage your contact details and review your barangay records.</p></div><span className={`verification-badge badge-${status.toLowerCase().replaceAll(' ','-')}`}><i />{status}</span></div>
        {error&&<div className="profile-alert error" role="alert">{error}</div>}{notice&&<div className="profile-alert" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss">-</button></div>}
        <section className="profile-card"><div className="profile-section-heading"><div><p className="eyebrow">Account record</p><h2>Personal Information</h2></div>{!editing&&<button className="secondary-button" onClick={()=>setEditing(true)}>Edit contact details</button>}</div>
          <div className="profile-person"><div className="avatar profile-avatar">{photoUrl?<img src={photoUrl} alt="Your profile"/>:(resident?.full_name||'R').split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()}</div><div><strong>{resident?.full_name || staffOnlyName || 'Resident'}</strong><p>Registered barangay record - {resident?.resident_id || 'Resident account'}</p><label className="photo-upload">{uploading?'Uploading...':'Update profile photo'}<input type="file" accept="image/jpeg,image/png" onChange={changePhoto} disabled={uploading}/></label><span className="field-hint">JPG or PNG, up to 3 MB.</span></div></div>
          {editing?<form onSubmit={saveProfile}><div className="profile-form-grid"><label className="form-field">Full name <input value={resident?.full_name||staffOnlyName} readOnly/><span className="field-hint">Legal name is maintained by barangay staff. Submit a correction request below.</span></label><label className="form-field">Email address <input value={resident?.email||session.user.email||''} readOnly/><span className="field-hint">Change this securely in Account Security below; confirmation is required.</span></label><label className="form-field">Birthdate <input value={niceDate(resident?.birth_date)} readOnly/><span className="field-hint">Birthdate changes require staff review.</span></label><label className="form-field">Contact number <input name="contact_number" type="tel" defaultValue={resident?.contact_number||''} required pattern="(09[0-9]{9}|\\+639[0-9]{9}|639[0-9]{9})" title="Enter a valid Philippine mobile number"/></label><label className="form-field form-field-wide">Residential address <input value={resident?.address||''} readOnly/><span className="field-hint">Address changes require a staff-reviewed correction request below.</span></label></div><div className="profile-actions"><button className="secondary-button" type="button" onClick={()=>setEditing(false)}>Cancel</button><button className="primary-button" disabled={saving}>{saving?'Saving…':'Review and save'}</button></div></form>:<dl className="profile-details"><div><dt>Residential address</dt><dd>{resident?.address||'Not provided'}</dd></div><div><dt>Contact number</dt><dd>{resident?.contact_number||'Not provided'}</dd></div><div><dt>Email address</dt><dd>{resident?.email||session.user.email||'Not provided'}</dd></div><div><dt>Birthdate</dt><dd>{niceDate(resident?.birth_date)}</dd></div></dl>}
        </section>
        <section className="profile-card" id="verification"><div className="profile-section-heading"><div><p className="eyebrow">Residency review</p><h2>Residency Verification</h2></div><span className={`verification-badge badge-${status.toLowerCase().replaceAll(' ','-')}`}><i />{status}</span></div><p className="verification-help">{resident?.verification_guidance||statusCopy[status]||statusCopy['Pending Review']}</p>{resident?.verification_remarks&&<div className="staff-remark"><strong>Staff instructions</strong><p>{resident.verification_remarks}</p></div>}
          {status!=='Verified'&&<form className="evidence-form" onSubmit={submitEvidence}><h3>{submissions.length?'Submit an updated document':'Submit a residency document'}</h3><p>Barangay guidance: submit a current government ID, utility bill, or barangay certificate showing your address. PDF, JPG, or PNG; maximum 10 MB.</p><div className="profile-form-grid"><label className="form-field">Document type<select name="document_type" required><option value="">Choose document type</option><option>Government ID</option><option>Utility bill</option><option>Barangay certificate</option><option>Other supporting document</option></select></label><label className="form-field">Document file<input name="evidence" type="file" accept="application/pdf,image/jpeg,image/png" required/><span className="field-hint">PDF, JPG, PNG -s not verify residency.</span></label><label className="form-field form-field-wide">Note for staff <textarea name="note" rows="2" maxLength="500" placeholder="Optional context for the reviewer"/></label></div><button className="primary-button" disabled={uploading}>{uploading?'Uploading document…':'Submit for review'}</button></form>}
          <h3 className="history-title">Submission history</h3>{submissions.length?<div className="profile-history">{submissions.map(item=><article key={item.id}><div><strong>{item.document_type}: {item.document_name}</strong><time>{new Date(item.submitted_at).toLocaleString()}</time>{item.staff_remarks&&<p className="staff-remark-inline">Staff: {item.staff_remarks}</p>}{item.resident_note&&<p>Note: {item.resident_note}</p>}</div><span className={`verification-badge badge-${item.status.toLowerCase().replaceAll(' ','-')}`}>{item.status}</span><button className="section-link" onClick={async()=>{const {data,error:downloadError}=await supabase.storage.from('residency-evidence').createSignedUrl(item.document_path,300);if(downloadError)setError(downloadError.message);else window.open(data.signedUrl,'_blank','noopener,noreferrer')}}>View my file</button></article>)}</div>:<p className="empty-state">No documents have been submitted yet.</p>}
        </section>
        <section className="profile-card"><div className="profile-section-heading"><div><p className="eyebrow">Registered record</p><h2>Household Information</h2></div></div>{household?<><p className="verification-help">Household {household.household_code||'record'} -sk staff to update the record; requests are reviewed before changes are made.</p><dl className="profile-details"><div><dt>Household address</dt><dd>{household.address}</dd></div><div><dt>Household head</dt><dd>{members.find(m=>m.is_household_head)?.full_name||'See household roster'}</dd></div></dl><div className="profile-history">{members.map(m=><article key={m.resident_id}><div><strong>{m.full_name||'Household member'}</strong><p>{m.is_household_head?'Household head':m.relationship_to_head}</p></div></article>)}</div></>:<p className="empty-state">No household record is linked to your account. Contact barangay staff if this seems incorrect.</p>}
          <form className="correction-form" onSubmit={requestCorrection}><h3>Request a record correction</h3><div className="profile-form-grid"><label className="form-field">Record type<select name="category"><option value="profile">Personal profile</option><option value="household">Household record</option></select></label><label className="form-field">Requested correction<input name="requested_change" required maxLength="300" placeholder="What needs to be corrected?"/></label><label className="form-field form-field-wide">Reason or details<textarea name="reason" required maxLength="1000" rows="2" placeholder="Share details staff need to review your request"/></label></div><button className="secondary-button" disabled={saving}>Send for staff review</button></form>
          {corrections.length>0&&<div className="profile-history">{corrections.map(item=><article key={item.id}><div><strong>{item.category==='household'?'Household':'Profile'} correction · {item.status}</strong><time>{new Date(item.created_at).toLocaleString()}</time><p>{item.requested_change}</p>{item.staff_remarks&&<p>Staff: {item.staff_remarks}</p>}</div></article>)}</div>}
        </section>
        <section className="profile-card"><div className="profile-section-heading"><div><p className="eyebrow">Sign-in protection</p><h2>Account Security</h2></div></div><form onSubmit={changeEmail}><p className="verification-help">Change your sign-in email. The portal sends a confirmation link before updating your registered profile.</p><div className="profile-form-grid"><label className="form-field">New email address<input type="email" name="new_email" autoComplete="email" required maxLength="254"/></label></div><button className="secondary-button" disabled={saving}>Send email confirmation</button></form><form onSubmit={changePassword}><p className="verification-help">Choose a new password of at least 12 characters. Your password is sent securely to the portal authentication service and is never displayed.</p><div className="profile-form-grid"><label className="form-field">New password<input type="password" name="new_password" autoComplete="new-password" minLength="12" maxLength="128" required/></label><label className="form-field">Confirm new password<input type="password" name="confirm_password" autoComplete="new-password" minLength="12" maxLength="128" required/></label></div><button className="primary-button" disabled={saving}>Change password</button></form></section>
        <footer className="resident-footer">Your profile, household, and verification documents are visible only to you and authorized barangay personnel.</footer>
      </div>
    </main>
  </div>
}
