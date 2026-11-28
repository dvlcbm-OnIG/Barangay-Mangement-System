import { useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from './lib/supabase.js'
import ComplaintReports from './ComplaintReports.jsx'
import Appointments from './Appointments.jsx'
import AssistancePage from './features/assistance/AssistancePage.jsx'
import './App.css'
import DocumentServices from './DocumentServices.jsx'
import ResidentProfile from './ResidentProfile.jsx'
import ResidentReview from './ResidentReview.jsx'
import TransactionsPage from './features/transactions/pages/TransactionsPage.jsx'
import ResidentDashboard from './ResidentDashboard.jsx'
import NotificationsPage from './NotificationsPage.jsx'
import FeedbackPage from './FeedbackPage.jsx'
import AnnouncementsPage from './AnnouncementsPage.jsx'
import ResidentPageLayout from './ResidentPageLayout.jsx'

const adminAppUrl = import.meta.env.VITE_ADMIN_APP_URL
const successMessage = 'Your account has been registered successfully. Please wait for barangay staff to verify your account.'

function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><span>BP</span></span>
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
          .select('account_status')
          .eq('id', data.resident_id)
          .maybeSingle()
        if (!active) return
        if (residentError) setFeedback(residentError.message, 'error')
        else setResidentStatus(resident?.account_status || 'Pending Verification')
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

    if (!/^[A-Za-z0-9._-]{3,32}$/.test(username)) {
      setFeedback('Username must be 3–32 characters using letters, numbers, periods, underscores, or hyphens.', 'error')
      return
    }
    if (!/^(09\d{9}|\+639\d{9}|639\d{9})$/.test(normalizedPhone)) {
      setFeedback('Enter a valid Philippine mobile number, such as 09171234567 or +639171234567.', 'error')
      return
    }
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
            first_name: value('first_name'),
            middle_name: value('middle_name'),
            last_name: value('last_name'),
            suffix: value('suffix'),
            date_of_birth: value('date_of_birth'),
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
      if (data.session) await supabase.auth.signOut()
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

  const navigateResident = (route) => {
    if (route === 'home') { setPortalModule('home'); return }
    if (route === 'announcements' || route === 'events') {
      setPortalModule('home')
      window.setTimeout(() => document.getElementById(route)?.scrollIntoView({ behavior: 'smooth' }), 100)
      return
    }
    const destinations = { documents: 'documents', complaints: 'complaints', transactions: 'transactions', assistance: 'assistance', appointments: 'appointments', notifications: 'notifications', profile: 'profile', feedback: 'feedback', support: 'assistance' }
    setPortalModule(destinations[route] || 'complaints')
  }

  if (window.location.pathname.replace(/\/$/, '') === '/announcements') return <AnnouncementsPage publicMode onBack={() => { window.location.href = '/' }} />
  if (!isSupabaseConfigured) {
    return <main className="setup-message">
      <h1>Finish connecting Supabase</h1>
      <p>Copy <code>.env.example</code> to <code>.env.local</code>, add the project URL and publishable key, then restart the client.</p>
    </main>
  }

  if (registrationComplete) {
    return (
      <main className="portal signup-page">
        <header className="portal-header"><a className="brand" href="/"><BrandMark /> Barangay Portal</a></header>
        <section className="signup-success" role="status">
          <span className="success-icon" aria-hidden="true">✓</span>
          <p className="eyebrow">Registration received</p>
          <h1>Thank you for registering</h1>
          <p>{successMessage}</p>
          <button className="primary-button" type="button" onClick={() => setRegistrationComplete(false)}>Return to log in</button>
        </section>
      </main>
    )
  }

  if (authView === 'signup' && !session) {
    return (
      <main className="portal signup-page">
        <header className="portal-header">
          <a className="brand" href="/"><BrandMark /> Barangay Portal</a>
          <button className="text-button" type="button" onClick={() => { setAuthView('login'); setFeedback('') }}>Log in</button>
        </header>

        <section className="signup-intro">
          <BrandMark />
          <p className="eyebrow">Barangay Management System</p>
          <h1>Create Your Account</h1>
          <p>Register to access your barangay services online.</p>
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
        <footer className="portal-footer">Your information is submitted to the barangay for account verification.</footer>
      </main>
    )
  }

  const roleLabel = profile?.role === 'resident' ? 'Resident' : profile?.role === 'official' ? 'Official' : profile?.role === 'admin' ? 'Administrator' : 'Account'

  if (session && profile?.role === 'resident' && portalModule === 'profile') return <ResidentProfile session={session} onBack={() => setPortalModule('home')} onNavigate={navigateResident} onSignOut={handleSignOut} />
  if (session && profile?.role === 'resident' && portalModule === 'announcements') return <ResidentPageLayout session={session} title="Announcements" activePage="announcements" onNavigate={navigateResident} onSignOut={handleSignOut}><AnnouncementsPage onBack={() => setPortalModule('home')} /></ResidentPageLayout>
  if (session && profile?.role === 'resident' && portalModule === 'feedback') return <FeedbackPage session={session} onSignOut={handleSignOut} onNavigate={navigateResident} />
  if (session && ['staff','admin'].includes(profile?.role) && portalModule === 'resident-review') return <ResidentReview session={session} onBack={() => setPortalModule('complaints')} />
  if (session && profile?.role === 'resident' && portalModule === 'documents') return <DocumentServices session={session} onBack={() => setPortalModule('home')} onNotifications={() => setPortalModule('notifications')} onSignOut={handleSignOut} onNavigate={navigateResident} />
  if (session && profile?.role === 'resident' && portalModule === 'notifications') return <NotificationsPage session={session} onBack={() => setPortalModule('home')} onSignOut={handleSignOut} onNavigate={navigateResident} />
  if (session && profile?.role === 'resident' && portalModule === 'appointments') return <ResidentPageLayout session={session} title="Appointments" activePage="appointments" onNavigate={navigateResident} onSignOut={handleSignOut}><Appointments session={session} onBack={() => setPortalModule('home')} /></ResidentPageLayout>
  if (session && profile?.role === 'resident' && portalModule === 'assistance') return <ResidentPageLayout session={session} title="My Requests" activePage="transactions" onNavigate={navigateResident} onSignOut={handleSignOut}><AssistancePage session={session} onBack={() => setPortalModule('complaints')} /></ResidentPageLayout>
  if (session && profile?.role === 'resident' && portalModule === 'transactions') return <TransactionsPage session={session} onBack={() => setPortalModule('home')} onSignOut={handleSignOut} onNavigate={navigateResident} onServiceNavigate={(service) => setPortalModule(service === 'document_request' ? 'documents' : service === 'appointment' ? 'appointments' : service === 'assistance' ? 'assistance' : 'complaints')} />
  if (session && profile?.role === 'resident' && portalModule === 'home') return <ResidentDashboard session={session} onSignOut={handleSignOut} onReports={() => setPortalModule('complaints')} onDocuments={() => setPortalModule('documents')} onNotifications={() => setPortalModule('notifications')} onTransactions={() => setPortalModule('transactions')} onAssistance={() => setPortalModule('assistance')} onAppointments={() => setPortalModule('appointments')} onProfile={() => setPortalModule('profile')} onFeedback={() => setPortalModule('feedback')} onAnnouncements={() => setPortalModule('announcements')} />
  if (session && ['resident', 'staff', 'admin'].includes(profile?.role)) return <ComplaintReports session={session} onSignOut={handleSignOut} onBack={() => setPortalModule('home')} onDocuments={() => setPortalModule('documents')} onNotifications={() => setPortalModule('notifications')} onAssistance={() => setPortalModule('assistance')} onTransactions={() => setPortalModule('transactions')} onAppointments={() => setPortalModule('appointments')} onProfile={() => setPortalModule('profile')} onResidentReview={() => setPortalModule('resident-review')} onNavigate={navigateResident} />

  return (
    <main className="portal">
      <header className="portal-header">
        <a className="brand" href="/"><BrandMark /> Barangay Portal</a>
        <a className="text-button" href="/announcements">Barangay announcements</a>
        {session && <button className="text-button" type="button" onClick={handleSignOut}>Sign out</button>}
      </header>

      <section className="welcome">
        <div>
          <p className="eyebrow">Community information and services</p>
          <h1>Welcome to your barangay</h1>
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
            <p>Use the admin portal to manage barangay records.</p>
            {adminAppUrl && <a className="button-link" href={adminAppUrl}>Open admin portal</a>}
          </section>
        ) : profile?.role === 'resident' && residentStatus !== 'Verified' ? (
          <section className="auth-card account-status-card">
            <span className="status-icon" aria-hidden="true">…</span>
            <h2>{residentStatus === 'Rejected' ? 'Account needs attention' : 'Account pending verification'}</h2>
            <p>{residentStatus === 'Rejected'
              ? 'Barangay staff could not verify this registration. Please contact your barangay office for help.'
              : 'Your account has been registered successfully. Please wait for barangay staff to verify your account.'}</p>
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
      <footer className="portal-footer">For account help, contact your barangay office.</footer>
    </main>
  )
}

export default App
