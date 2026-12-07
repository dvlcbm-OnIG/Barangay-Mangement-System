import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase.js'
import ResidentSidebar from './ResidentSidebar.jsx'
import './ResidentProfile.css'

const niceDate = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : 'Not provided'

export default function ResidentProfile({ session, onBack, onNavigate, onSignOut }) {
  const [resident, setResident] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(false)
  const [photoUrl, setPhotoUrl] = useState('')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const { data: link, error: linkError } = await supabase.from('app_user_profiles').select('resident_id,role').eq('user_id', session.user.id).maybeSingle()
      if (linkError) throw linkError
      if (link?.role !== 'resident' || !link.resident_id) throw new Error('Resident profile access is unavailable.')
      const { data: resident, error: residentError } = await supabase.from('residents').select('id,full_name,first_name,middle_name,last_name,suffix,address,contact_number,email,birth_date,profile_photo_path').eq('id', link.resident_id).single()
      if (residentError) throw residentError
      setResident(resident)
      if (resident.profile_photo_path) {
        const { data } = await supabase.storage.from('profile-photos').createSignedUrl(resident.profile_photo_path, 1800)
        setPhotoUrl(data?.signedUrl || '')
      }
    } catch (e) { setError(e.message || 'Profile information could not be loaded.') }
    finally { setLoading(false) }
  }, [session.user.id])
  // Initial loading is an asynchronous Supabase fetch; its loading state is set inside load.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load() }, [load])
  const staffOnlyName = useMemo(() => [resident?.first_name,resident?.middle_name,resident?.last_name,resident?.suffix].filter(Boolean).join(' '), [resident])

  const saveProfile = async (event) => {
    event.preventDefault(); const form = event.currentTarget
    if (!form.reportValidity()) return
    const fd = new FormData(form), address = String(fd.get('address')).trim(), phone = String(fd.get('contact_number')).replace(/[\s().-]/g,'')
    if (!/^(09\d{9}|\+639\d{9}|639\d{9})$/.test(phone)) { setError('Enter a valid Philippine mobile number.'); return }
    const confirmed = window.confirm(`Save your contact details?\n\nContact number: ${phone}\n\nYour registered address stays unchanged.`)
    if (!confirmed) return
    setSaving(true); setError(''); setNotice('')
    try {
      const { error: updateError } = await supabase.rpc('update_my_resident_profile', { p_address: address, p_contact_number: phone, p_profile_photo_path: resident.profile_photo_path || null })
      if (updateError) throw updateError
      setEditing(false); setNotice('Your profile was updated. Address changes may require barangay review.'); await load()
    } catch (e) { setError(e.message || 'Your profile could not be saved.') }
    finally { setSaving(false) }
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
      <div className="profile-page"><div className="profile-title"><div><p className="eyebrow">Resident services</p><h1>My Profile</h1><p>Manage your contact details and account security.</p></div></div>
        {error&&<div className="profile-alert error" role="alert">{error}</div>}{notice&&<div className="profile-alert" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss">-</button></div>}
        <section className="profile-card"><div className="profile-section-heading"><div><p className="eyebrow">Account record</p><h2>Personal Information</h2></div>{!editing&&<button className="secondary-button" onClick={()=>setEditing(true)}>Edit contact details</button>}</div>
          <div className="profile-person"><div className="avatar profile-avatar">{photoUrl?<img src={photoUrl} alt="Your profile"/>:(resident?.full_name||'R').split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()}</div><div><strong>{resident?.full_name || staffOnlyName || 'Resident'}</strong><p>Registered resident account · {resident?.resident_id || 'Resident'}</p></div></div>
          {editing?<form onSubmit={saveProfile}><div className="profile-form-grid"><label className="form-field">Full name <input value={resident?.full_name||staffOnlyName} readOnly/><span className="field-hint">Legal name is maintained by Pasonanca barangay staff. Contact Pasonanca barangay staff if this information needs correction.</span></label><label className="form-field">Email address <input value={resident?.email||session.user.email||''} readOnly/><span className="field-hint">Change this securely in Account Security below; confirmation is required.</span></label><label className="form-field">Birthdate <input value={niceDate(resident?.birth_date)} readOnly/><span className="field-hint">Birthdate changes require staff review.</span></label><label className="form-field">Contact number <input name="contact_number" type="tel" defaultValue={resident?.contact_number||''} required pattern="(09[0-9]{9}|\\+639[0-9]{9}|639[0-9]{9})" title="Enter a valid Philippine mobile number"/></label><label className="form-field form-field-wide">Residential address <input value={resident?.address||''} readOnly/><span className="field-hint">Address changes require a staff-reviewed correction request below.</span></label></div><div className="profile-actions"><button className="secondary-button" type="button" onClick={()=>setEditing(false)}>Cancel</button><button className="primary-button" disabled={saving}>{saving?'Saving…':'Review and save'}</button></div></form>:<dl className="profile-details"><div><dt>Residential address</dt><dd>{resident?.address||'Not provided'}</dd></div><div><dt>Contact number</dt><dd>{resident?.contact_number||'Not provided'}</dd></div><div><dt>Email address</dt><dd>{resident?.email||session.user.email||'Not provided'}</dd></div><div><dt>Birthdate</dt><dd>{niceDate(resident?.birth_date)}</dd></div></dl>}
        </section>
        <section className="profile-card"><div className="profile-section-heading"><div><p className="eyebrow">Sign-in protection</p><h2>Account Security</h2></div></div><form onSubmit={changeEmail}><p className="verification-help">Change your sign-in email. The portal sends a confirmation link before updating your registered profile.</p><div className="profile-form-grid"><label className="form-field">New email address<input type="email" name="new_email" autoComplete="email" required maxLength="254"/></label></div><button className="secondary-button" disabled={saving}>Send email confirmation</button></form><form onSubmit={changePassword}><p className="verification-help">Choose a new password of at least 12 characters. Your password is sent securely to the portal authentication service and is never displayed.</p><div className="profile-form-grid"><label className="form-field">New password<input type="password" name="new_password" autoComplete="new-password" minLength="12" maxLength="128" required/></label><label className="form-field">Confirm new password<input type="password" name="confirm_password" autoComplete="new-password" minLength="12" maxLength="128" required/></label></div><button className="primary-button" disabled={saving}>Change password</button></form></section>
        <footer className="resident-footer">Your profile details are visible only to you and authorized Pasonanca staff.</footer>
      </div>
    </main>
  </div>
}
