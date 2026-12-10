import { useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from './lib/supabase.js'
import ComplaintReports from './ComplaintReports.jsx'
import './App.css'
import DocumentServices from './DocumentServices.jsx'
import ResidentProfile from './ResidentProfile.jsx'
import ResidentReview from './ResidentReview.jsx'
import TransactionsPage from './features/transactions/pages/TransactionsPage.jsx'
import ResidentDashboard from './ResidentDashboard.jsx'
import NotificationsPage from './NotificationsPage.jsx'
import AnnouncementsPage from './AnnouncementsPage.jsx'
import OfficialsDirectory from './OfficialsDirectory.jsx'
import ProfilePhotoPicker from './ProfilePhotoPicker.jsx'

const adminAppUrl = import.meta.env.VITE_ADMIN_APP_URL
const successMessage = 'Your account has been registered successfully. Please wait for Pasonanca barangay staff to verify your account.'

function ResidentBrand() {
  return <a className="brand" href="/" aria-label="Pasonanca - Barangay Management System, Resident Portal"><span className="brand-copy"><strong>Pasonanca - Barangay Management System</strong><small>Resident Portal</small></span></a>
}

function PasswordField({ name, label, show, onToggle, autoComplete, placeholder }) {
  return (
    <label className="form-field password-field">
      <span>{label} <span className="required-mark" aria-hidden="true">*</span></span>
      <span className="password-input-wrap">
        <input
          name={name}
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          minLength="12"
          maxLength="128"
          required
        />
        <button className="show-password" type="button" onClick={onToggle} aria-label={`${show ? 'Hide' : 'Show'} ${label.toLowerCase()}`}>
          {show ? 'Hide' : 'Show'}
        </button>
      </span>
    </label>
  )
}

function App() {
  const [portalModule, setPortalModule] = useState('home')
  const [announcements, setAnnouncements] = useState([])
  const [announcementError, setAnnouncementError] = useState('')
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [residentStatus, setResidentStatus] = useState(null)
  const [residentPhotoReady, setResidentPhotoReady] = useState(false)
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('')
  const [recoveryMode, setRecoveryMode] = useState(() => {
    const type = new URLSearchParams(window.location.hash.slice(1)).get('type')
      || new URLSearchParams(window.location.search).get('type')
    return type === 'invite' || type === 'recovery'
  })
  const [authView, setAuthView] = useState('login')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [registrationComplete, setRegistrationComplete] = useState(false)
  const [photoNeedsFollowup, setPhotoNeedsFollowup] = useState(false)
  const [croppedProfilePhoto, setCroppedProfilePhoto] = useState(null)

  const setFeedback = (text, type = '') => {
    setMessage(text)
    setMessageType(type)
  }

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return undefined
    }

    let active = true
    const authType = new URLSearchParams(window.location.hash.slice(1)).get('type')
      || new URLSearchParams(window.location.search).get('type')
    const loadProfile = async (nextSession) => {
      if (!active) return
      setSession(nextSession)
      setProfile(null)
      setResidentStatus(null)
      setResidentPhotoReady(false)
      if (!nextSession) {
        setAuthLoading(false)
        return
      }

      const { data, error } = await supabase
        .from('app_user_profiles')
        .select('role, resident_id')
        .eq('user_id', nextSession.user.id)
        .maybeSingle()
      if (!active) return
      setProfile(data || null)
      if (error) {
        setFeedback(error.message, 'error')
      } else if (!data) {
        setFeedback('This email is not linked to a resident or official profile.', 'error')
      } else if (data.role === 'resident' && data.resident_id) {
        const { data: resident, error: residentError } = await supabase
          .from('residents')
          .select('account_status, profile_photo_path')
          .eq('id', data.resident_id)
          .maybeSingle()
        if (!active) return
        if (residentError) setFeedback(residentError.message, 'error')
        else { setResidentStatus(resident?.account_status || 'Pending Verification'); setResidentPhotoReady(Boolean(resident?.profile_photo_path)) }
      }
      setAuthLoading(false)
    }

    void supabase.auth.getSession().then(({ data }) => loadProfile(data.session))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY' || authType === 'invite' || authType === 'recovery') setRecoveryMode(true)
      window.setTimeout(() => void loadProfile(nextSession), 0)
    })

    const today = new Date().toISOString().slice(0, 10)
    void supabase
      .from('announcements')
      .select('id, title, content, date_published')
      .lte('date_published', today)
      .order('date_published', { ascending: false })
      .limit(20)
      .then(({ data, error }) => {
        if (!active) return
        if (error) setAnnouncementError(error.message)
        else setAnnouncements(data || [])
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const handleSignIn = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    if (!form.reportValidity()) return
    setSubmitting(true)
    setFeedback('')
    const formData = new FormData(form)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: String(formData.get('email') || '').trim(),
        password: String(formData.get('password') || ''),
      })
      if (error) throw error
      const { data: { user } } = await supabase.auth.getUser()
      const { data: linkedProfile, error: profileError } = await supabase
        .from('app_user_profiles')
        .select('role')
        .eq('user_id', user.id)
        .maybeSingle()
      if (profileError) {
        await supabase.auth.signOut()
        throw profileError
      }
      if (!['resident', 'official', 'admin', 'staff'].includes(linkedProfile?.role)) {
        await supabase.auth.signOut()
        throw new Error('This email is not linked to an active account.')
      }
      setFeedback('Signed in. Checking your account…')
    } catch (error) {
      setFeedback(error.message || 'Unable to sign in.', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSignUp = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    if (!form.reportValidity()) return
    const formData = new FormData(form)
    const value = (name) => String(formData.get(name) || '').trim()
    const email = value('email').toLowerCase()
    const username = value('username').toLowerCase()
    const password = String(formData.get('password') || '')
    const confirmPassword = String(formData.get('confirm_password') || '')
    const normalizedPhone = value('mobile_number').replace(/[\s().-]/g, '')
    const profilePhoto = croppedProfilePhoto

    if (!/^[A-Za-z0-9._-]{3,32}$/.test(username)) {
      setFeedback('Username must be 3–32 characters using letters, numbers, periods, underscores, or hyphens.', 'error')
      return
    }
    if (!/^(09\d{9}|\+639\d{9}|639\d{9})$/.test(normalizedPhone)) {
      setFeedback('Enter a valid Philippine mobile number, such as 09171234567 or +639171234567.', 'error')
      return
    }
    if (!(profilePhoto instanceof File) || !profilePhoto.size || profilePhoto.type !== 'image/png' || profilePhoto.size > 3 * 1024 * 1024) {
      setFeedback('Choose a photo, adjust the circular crop, and add it to your profile before creating your account.', 'error')
      return
    }
    try { const bitmap = await createImageBitmap(profilePhoto); bitmap.close() } catch { setFeedback('That photo could not be opened. Choose a valid JPG or PNG image.', 'error'); return }
    if (password !== confirmPassword) {
      setFeedback('Password and confirm password must match.', 'error')
      return
    }
    if (!formData.get('terms_accepted')) {
      setFeedback('Please agree to the Terms and Conditions and Privacy Policy to continue.', 'error')
      return
    }

    setSubmitting(true)
    setFeedback('')
    try {
      const { data: usernameAvailable, error: usernameError } = await supabase.rpc(
        'is_resident_username_available',
        { candidate_username: username },
      )
      if (usernameError) throw usernameError
      if (!usernameAvailable) {
        setFeedback('That username is already in use. Please choose another one.', 'error')
        return
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/`,
          data: {
            registration_source: 'public_resident_registration',
            first_name: value('first_name'),
            middle_name: value('middle_name'),
            last_name: value('last_name'),
            suffix: value('suffix'),
            date_of_birth: value('date_of_birth'),
            sex: value('sex'),
            mobile_number: normalizedPhone,
            house_street_purok: value('house_street_purok'),
            barangay: value('barangay'),
            city_municipality: value('city_municipality'),
            username,
            terms_accepted: true,
          },
        },
      })
      if (error) throw error
      if (!data.user) throw new Error('Supabase did not return a new account. Please try again.')
      if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setFeedback('That email may already have an account. Try logging in, or use “Forgot password?” if needed.', 'error')
        return
      }
      if (data.session) {
        const { data: linked, error: linkError } = await supabase.from('app_user_profiles').select('resident_id').eq('user_id', data.user.id).single()
        if (linkError) throw linkError
        const photoPath = `${linked.resident_id}/${crypto.randomUUID()}-${profilePhoto.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
        const { error: uploadError } = await supabase.storage.from('profile-photos').upload(photoPath, profilePhoto, { contentType:profilePhoto.type, upsert:false })
        if (uploadError) throw uploadError
        const { error: photoError } = await supabase.rpc('update_my_resident_profile', { p_address:value('house_street_purok'), p_contact_number:normalizedPhone, p_profile_photo_path:photoPath })
        if (photoError) throw photoError
        await supabase.auth.signOut()
      } else setPhotoNeedsFollowup(true)
      setRegistrationComplete(true)
      setAuthView('login')
      setFeedback('')
    } catch (error) {
      const errorText = String(error.message || '').toLowerCase()
      if (errorText.includes('username')) {
        setFeedback('That username is already in use. Please choose another one.', 'error')
      } else if (errorText.includes('already registered') || errorText.includes('already exists')) {
        setFeedback('That email address already has an account. Please log in instead.', 'error')
      } else {
        setFeedback(error.message || 'Unable to create your account right now.', 'error')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handlePasswordReset = async (event) => {
    event.preventDefault()
    const email = String(document.querySelector('input[name="email"]')?.value || '').trim()
    if (!email) {
      setFeedback('Enter your email first, then choose “Forgot password?”.', 'error')
      return
    }
    setSubmitting(true)
    try {
      const redirectTo = `${window.location.origin}/`
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
      if (error) throw error
      setFeedback('If an account exists for that email, a password reset link is on its way.')
    } catch (error) {
      setFeedback(error.message || 'Unable to send the reset link.', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handlePasswordUpdate = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    if (!form.reportValidity()) return
    const password = String(new FormData(form).get('password') || '')
    setSubmitting(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      setRecoveryMode(false)
      setFeedback('Password updated. You can continue with your account.')
    } catch (error) {
      setFeedback(error.message || 'Unable to update the password.', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut()
    if (error) setFeedback(error.message, 'error')
    else {
      setProfile(null)
      setResidentStatus(null)
      setFeedback('You are signed out.')
    }
  }

  const handlePendingPhoto = async (file) => {
    if (!(file instanceof File)) return
    if (!['image/jpeg','image/png'].includes(file.type) || file.size > 3 * 1024 * 1024) { setFeedback('Choose a valid JPG or PNG photo up to 3 MB.', 'error'); return }
    try { const bitmap = await createImageBitmap(file); bitmap.close() } catch { setFeedback('That photo could not be opened. Choose another JPG or PNG.', 'error'); return }
    setSubmitting(true); setFeedback('Saving your profile photo…')
    try {
      const { data: linked, error: linkError } = await supabase.from('app_user_profiles').select('resident_id').eq('user_id', session.user.id).single()
      if (linkError) throw linkError
      const path = `${linked.resident_id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const { error: uploadError } = await supabase.storage.from('profile-photos').upload(path, file, { contentType:file.type, upsert:false })
      if (uploadError) throw uploadError
      const { data: resident, error: residentError } = await supabase.from('residents').select('address,contact_number').eq('id', linked.resident_id).single()
      if (residentError) throw residentError
      const { error: saveError } = await supabase.rpc('update_my_resident_profile', { p_address:resident.address, p_contact_number:resident.contact_number, p_profile_photo_path:path })
      if (saveError) throw saveError
      setResidentPhotoReady(true); setFeedback('Profile photo saved. Your account is still waiting for admin approval.')
    } catch (error) { setFeedback(error.message || 'The profile photo could not be saved.', 'error') }
    finally { setSubmitting(false) }
  }

  const navigateResident = (route) => {
    if (route === 'home') { setPortalModule('home'); return }
    const destinations = { documents: 'documents', complaints: 'complaints', transactions: 'transactions', notifications: 'notifications', profile: 'profile', officials: 'officials' }
    setPortalModule(destinations[route] || 'complaints')
  }

  if (window.location.pathname.replace(/\/$/, '') === '/announcements') return <AnnouncementsPage publicMode onBack={() => { window.location.href = '/' }} />
  if (!isSupabaseConfigured) {
    return <main className="setup-message">
      <h1>Finish connecting Supabase</h1>
      <p>Copy <code>.env.example</code> to <code>.env.local</code>, add the project URL and publishable key, then restart the client.</p>
    </main>
  }
  if (window.location.pathname.replace(/\/$/, '') === '/officials') return <OfficialsDirectory />

  if (registrationComplete) {
    return (
      <main className="portal signup-page">
        <header className="portal-header"><ResidentBrand /></header>
        <section className="signup-success" role="status">
          <span className="success-icon" aria-hidden="true">✓</span>
          <p className="eyebrow">Registration received</p>
          <h1>Thank you for registering</h1>
          <p>{successMessage}</p>
          {photoNeedsFollowup && <p className="muted">Your email confirmation is required first. Sign in after confirming to finish setting up your profile photo.</p>}
          <button className="primary-button" type="button" onClick={() => setRegistrationComplete(false)}>Return to log in</button>
        </section>
      </main>
    )
  }

  if (authView === 'signup' && !session) {
    return (
      <main className="portal signup-page">
        <header className="portal-header">
          <ResidentBrand />
          <button className="text-button" type="button" onClick={() => { setAuthView('login'); setFeedback('') }}><span aria-hidden="true">←</span> Go back</button>
        </header>

        <section className="signup-intro">
          <p className="eyebrow">Pasonanca - Barangay Management System</p>
          <h1>Create Your Account</h1>
          <p>Register to access Pasonanca resident services online.</p>
        </section>

        <form className="signup-form-card" onSubmit={handleSignUp}>
          <section className="form-section">
            <h2>Personal Information</h2>
            <div className="form-grid">
              <label className="form-field">First Name <span className="required-mark" aria-hidden="true">*</span>
                <input name="first_name" type="text" autoComplete="given-name" placeholder="Enter your first name" maxLength="80" required />
              </label>
              <label className="form-field">Middle Name <span className="muted-label">(optional)</span>
                <input name="middle_name" type="text" autoComplete="additional-name" placeholder="Enter your middle name" maxLength="80" />
              </label>
              <label className="form-field">Last Name <span className="required-mark" aria-hidden="true">*</span>
                <input name="last_name" type="text" autoComplete="family-name" placeholder="Enter your last name" maxLength="80" required />
              </label>
              <label className="form-field">Suffix <span className="muted-label">(optional)</span>
                <input name="suffix" type="text" placeholder="e.g. Jr., III" maxLength="20" />
              </label>
              <label className="form-field">Date of Birth <span className="required-mark" aria-hidden="true">*</span>
                <input name="date_of_birth" type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} required />
              </label>
              <label className="form-field">Sex <span className="required-mark" aria-hidden="true">*</span>
                <select name="sex" required defaultValue="">
                  <option value="" disabled>Select sex</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                </select>
              </label>
              <div className="form-field"><span>Profile Photo <span className="required-mark" aria-hidden="true">*</span></span>
                <ProfilePhotoPicker onChange={setCroppedProfilePhoto} disabled={submitting} />
                <span className="field-hint">Choose a JPG or PNG up to 3 MB. Preview and adjust it in the circular frame before continuing.</span>
              </div>
            </div>
          </section>

          <section className="form-section">
            <h2>Contact Information</h2>
            <div className="form-grid">
              <label className="form-field">Email Address <span className="required-mark" aria-hidden="true">*</span>
                <input name="email" type="email" autoComplete="email" placeholder="you@example.com" maxLength="254" required />
              </label>
              <label className="form-field">Mobile Number <span className="required-mark" aria-hidden="true">*</span>
                <input name="mobile_number" type="tel" autoComplete="tel" placeholder="09XX XXX XXXX" maxLength="20" required />
              </label>
            </div>
          </section>

          <section className="form-section">
            <h2>Address Information</h2>
            <div className="form-grid">
              <label className="form-field form-field-wide">House Number / Street / Purok <span className="required-mark" aria-hidden="true">*</span>
                <input name="house_street_purok" type="text" autoComplete="street-address" placeholder="House no., street, or purok" maxLength="200" required />
              </label>
              <label className="form-field">Barangay <span className="required-mark" aria-hidden="true">*</span>
                <input name="barangay" type="text" placeholder="Enter your barangay" maxLength="120" required />
              </label>
              <label className="form-field">City / Municipality <span className="required-mark" aria-hidden="true">*</span>
                <input name="city_municipality" type="text" autoComplete="address-level2" placeholder="Enter your city or municipality" maxLength="120" required />
              </label>
            </div>
          </section>

          <section className="form-section">
            <h2>Account Information</h2>
            <div className="form-grid">
              <label className="form-field">Username <span className="required-mark" aria-hidden="true">*</span>
                <input name="username" type="text" autoComplete="username" placeholder="Choose a username" minLength="3" maxLength="32" pattern="[A-Za-z0-9._-]{3,32}" title="Use 3–32 letters, numbers, periods, underscores, or hyphens." required />
                <span className="field-hint">3–32 letters, numbers, periods, underscores, or hyphens.</span>
              </label>
              <PasswordField name="password" label="Password" show={showPassword} onToggle={() => setShowPassword((value) => !value)} autoComplete="new-password" placeholder="At least 12 characters" />
              <PasswordField name="confirm_password" label="Confirm Password" show={showConfirmPassword} onToggle={() => setShowConfirmPassword((value) => !value)} autoComplete="new-password" placeholder="Re-enter your password" />
            </div>
          </section>

          <label className="terms-check">
            <input type="checkbox" name="terms_accepted" required />
            <span>I agree to the <strong>Terms and Conditions</strong> and <strong>Privacy Policy</strong>.</span>
          </label>
          {message && <p className={`feedback form-feedback ${messageType}`} role="alert">{message}</p>}
          <button className="primary-button create-account-button" type="submit" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Create Account'}
          </button>
          <p className="form-login-prompt">Already have an account? <button type="button" onClick={() => { setAuthView('login'); setFeedback('') }}>Log in</button></p>
        </form>
        <footer className="portal-footer">Your information is submitted to Pasonanca for account verification.</footer>
      </main>
    )
  }

  const roleLabel = profile?.role === 'resident' ? 'Resident' : profile?.role === 'official' ? 'Official' : profile?.role === 'admin' ? 'Administrator' : 'Account'

  if (session && profile?.role === 'resident' && residentStatus !== 'Verified') return <main className="portal signup-page"><header className="portal-header"><ResidentBrand /><button className="text-button" type="button" onClick={handleSignOut}>Sign out</button></header><section className="signup-success account-status-card" role="status"><span className="success-icon" aria-hidden="true">…</span><p className="eyebrow">Account review</p><h1>{residentStatus === 'Rejected' ? 'Registration needs attention' : 'Please wait for admin approval'}</h1><p>{residentStatus === 'Rejected' ? 'Your registration could not be approved. Please contact the Pasonanca barangay office for assistance.' : 'Your registration has been received. Pasonanca barangay staff will review the information you submitted. Resident services will be available once your account is approved.'}</p><p className="muted small">Status: {residentStatus || 'Pending Verification'}</p>{!residentPhotoReady && <div className="auth-card"><label>Complete your profile photo</label><ProfilePhotoPicker onChange={handlePendingPhoto} disabled={submitting}/><p className="muted small">Choose a JPG or PNG up to 3 MB, adjust the circular crop, then save it for admin review.</p></div>}{message && <p className={`feedback ${messageType}`} role="status">{message}</p>}</section></main>

  if (session && profile?.role === 'resident' && portalModule === 'profile') return <ResidentProfile session={session} onBack={() => setPortalModule('home')} onNavigate={navigateResident} onSignOut={handleSignOut} />
  if (session && profile?.role === 'resident' && portalModule === 'officials') return <OfficialsDirectory inPortal session={session} onNavigate={navigateResident} onSignOut={handleSignOut} />
  if (session && ['staff','admin'].includes(profile?.role) && portalModule === 'resident-review') return <ResidentReview session={session} onBack={() => setPortalModule('complaints')} />
  if (session && profile?.role === 'resident' && portalModule === 'documents') return <DocumentServices session={session} onBack={() => setPortalModule('home')} onNotifications={() => setPortalModule('notifications')} onSignOut={handleSignOut} onNavigate={navigateResident} />
  if (session && profile?.role === 'resident' && portalModule === 'notifications') return <NotificationsPage session={session} onBack={() => setPortalModule('home')} onSignOut={handleSignOut} onNavigate={navigateResident} />
  if (session && profile?.role === 'resident' && portalModule === 'transactions') return <TransactionsPage session={session} onBack={() => setPortalModule('home')} onSignOut={handleSignOut} onNavigate={navigateResident} onServiceNavigate={(service) => setPortalModule(service === 'document_request' ? 'documents' : 'complaints')} />
  if (session && profile?.role === 'resident' && portalModule === 'home') return <ResidentDashboard session={session} onSignOut={handleSignOut} onReports={() => setPortalModule('complaints')} onDocuments={() => setPortalModule('documents')} onNotifications={() => setPortalModule('notifications')} onTransactions={() => setPortalModule('transactions')} onProfile={() => setPortalModule('profile')} />
  if (session && ['resident', 'staff', 'admin'].includes(profile?.role)) return <ComplaintReports session={session} onSignOut={handleSignOut} onBack={() => setPortalModule('home')} onDocuments={() => setPortalModule('documents')} onNotifications={() => setPortalModule('notifications')} onTransactions={() => setPortalModule('transactions')} onProfile={() => setPortalModule('profile')} onResidentReview={() => setPortalModule('resident-review')} onNavigate={navigateResident} />

  return (
    <main className="portal">
      <header className="portal-header">
        <ResidentBrand />
        <a className="text-button" href="/announcements">Announcements</a>
        <a className="text-button" href="/officials">Barangay Officials</a>
        {session && <button className="text-button" type="button" onClick={handleSignOut}>Sign out</button>}
      </header>

      <section className="welcome">
        <div>
          <p className="eyebrow">Community information and services</p>
          <h1>Welcome to Pasonanca Portal</h1>
          <p>Read the latest notices and sign in to your account with your email and password.</p>
        </div>

        {recoveryMode ? (
          <form className="auth-card" onSubmit={handlePasswordUpdate}>
            <h2>Choose a new password</h2>
            <label>New password
              <input name="password" type="password" autoComplete="new-password" minLength="12" maxLength="128" required />
            </label>
            <button type="submit" disabled={submitting}>{submitting ? 'Saving…' : 'Update password'}</button>
          </form>
        ) : profile?.role === 'admin' ? (
          <section className="auth-card">
            <h2>Administrator account</h2>
            <p>Use the Pasonanca admin portal to manage resident records.</p>
            {adminAppUrl && <a className="button-link" href={adminAppUrl}>Open admin portal</a>}
          </section>
        ) : profile?.role === 'resident' && residentStatus !== 'Verified' ? (
          <section className="auth-card account-status-card">
            <span className="status-icon" aria-hidden="true">…</span>
            <h2>{residentStatus === 'Rejected' ? 'Account needs attention' : 'Account pending verification'}</h2>
            <p>{residentStatus === 'Rejected'
              ? 'Pasonanca barangay staff could not verify this registration. Please contact the Pasonanca barangay office for help.'
              : 'Your account has been registered successfully. Please wait for Pasonanca barangay staff to verify your account.'}</p>
            <p className="muted small">Status: {residentStatus || 'Pending Verification'}</p>
          </section>
        ) : profile ? (
          <section className="auth-card">
            <h2>You’re signed in</h2>
            <p>Account type: {roleLabel}</p>
            <p className="muted">Resident services are being connected to this portal.</p>
          </section>
        ) : (
          <form className="auth-card" onSubmit={handleSignIn}>
            <h2>Sign in</h2>
            <label>Email
              <input name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
            </label>
            <label>Password
              <input name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required />
            </label>
            <button type="submit" disabled={submitting || authLoading}>{submitting ? 'Signing in…' : 'Sign in'}</button>
            <button className="text-button reset-button" type="button" disabled={submitting} onClick={handlePasswordReset}>Forgot password?</button>
            {message && <p className={`feedback login-feedback ${messageType}`} role="status">{message}</p>}
            <div className="auth-divider"><span>New to the portal?</span></div>
            <button className="secondary-button" type="button" onClick={() => { setRegistrationComplete(false); setAuthView('signup'); setFeedback('') }}>Create an account</button>
          </form>
        )}
      </section>

      {message && !profile && <p className={`feedback ${messageType}`} role="status">{message}</p>}

      <section className="announcements">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Stay informed</p>
            <h2>Latest announcements</h2>
          </div>
        </div>
        {announcementError ? <p className="feedback error">{announcementError}</p> : announcements.length ? (
          <div className="announcement-list">
            {announcements.map((announcement) => (
              <article className="announcement-card" key={announcement.id}>
                <time dateTime={announcement.date_published}>{new Date(`${announcement.date_published}T00:00:00`).toLocaleDateString()}</time>
                <h3>{announcement.title}</h3>
                <p>{announcement.content}</p>
              </article>
            ))}
          </div>
        ) : <p className="muted">No announcements are available right now.</p>}
      </section>
      <footer className="portal-footer">For account help, contact the Pasonanca barangay office. <a href="/officials">View barangay officials</a></footer>
    </main>
  )
}

export default App
