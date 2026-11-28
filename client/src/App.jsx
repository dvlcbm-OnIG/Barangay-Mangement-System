import { useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from './lib/supabase.js'
import './App.css'

const adminAppUrl = import.meta.env.VITE_ADMIN_APP_URL

function App() {
  const [announcements, setAnnouncements] = useState([])
  const [announcementError, setAnnouncementError] = useState('')
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('')
  const [recoveryMode, setRecoveryMode] = useState(false)

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false)
      return undefined
    }

    let active = true
    const authType = new URLSearchParams(window.location.hash.slice(1)).get('type')
      || new URLSearchParams(window.location.search).get('type')
    if (authType === 'invite' || authType === 'recovery') setRecoveryMode(true)
    const loadProfile = async (nextSession) => {
      if (!active) return
      setSession(nextSession)
      setProfile(null)
      if (!nextSession) {
        setAuthLoading(false)
        return
      }

      const { data, error } = await supabase
        .from('app_user_profiles')
        .select('role')
        .eq('user_id', nextSession.user.id)
        .maybeSingle()
      if (!active) return
      setProfile(data || null)
      setAuthLoading(false)
      if (error) setMessage(error.message, 'error')
      else if (!data) setMessage('This email is not linked to a resident or official profile.', 'error')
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

  const setFeedback = (text, type = '') => {
    setMessage(text)
    setMessageType(type)
  }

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
      if (!['resident', 'official', 'admin'].includes(linkedProfile?.role)) {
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
    else setFeedback('You are signed out.')
  }

  if (!isSupabaseConfigured) {
    return <main className="setup-message">
      <h1>Finish connecting Supabase</h1>
      <p>Copy <code>.env.example</code> to <code>.env.local</code>, add the project URL and publishable key, then restart the client.</p>
    </main>
  }

  const roleLabel = profile?.role === 'resident' ? 'Resident' : profile?.role === 'official' ? 'Official' : profile?.role === 'admin' ? 'Administrator' : 'Account'

  return (
    <main className="portal">
      <header className="portal-header">
        <a className="brand" href="/">Barangay Portal</a>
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
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>Password
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <button type="submit" disabled={submitting || authLoading}>{submitting ? 'Signing in…' : 'Sign in'}</button>
            <button className="text-button reset-button" type="button" disabled={submitting} onClick={handlePasswordReset}>Forgot password?</button>
            <p className="muted small">Accounts are provided by the barangay office.</p>
          </form>
        )}
      </section>

      {message && <p className={`feedback ${messageType}`} role="status">{message}</p>}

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
