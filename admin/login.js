import { supabase } from './supabase.js'

const form = document.getElementById('login-form')
const message = document.getElementById('message')
const submitButton = form.querySelector('button[type="submit"]')
const resetButton = document.getElementById('reset-password-button')

function setMessage(text, type = 'success') {
  message.textContent = text
  message.className = type
}

const { data: { session } } = await supabase.auth.getSession()
if (session) {
  const { data: profile } = await supabase
    .from('app_user_profiles')
    .select('role')
    .eq('user_id', session.user.id)
    .maybeSingle()
  if (['admin', 'staff'].includes(profile?.role)) window.location.replace(profile.role === 'staff' ? '/assistance.html' : '/')
  else await supabase.auth.signOut()
}

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!form.reportValidity()) return
  submitButton.disabled = true
  try {
    const email = String(new FormData(form).get('email') || '').trim()
    const password = String(new FormData(form).get('password') || '')
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error

    const { data: profile, error: profileError } = await supabase
      .from('app_user_profiles')
      .select('role')
      .eq('user_id', data.user.id)
      .maybeSingle()
    if (profileError) {
      await supabase.auth.signOut()
      throw profileError
    }
    if (!['admin', 'staff'].includes(profile?.role)) {
      await supabase.auth.signOut()
      throw new Error('This account does not have staff access.')
    }

    setMessage('Signed in. Opening the staff workspace…')
    window.location.replace(profile.role === 'staff' ? '/assistance.html' : '/')
  } catch (error) {
    setMessage(error.message || 'Unable to sign in.', 'error')
  } finally {
    submitButton.disabled = false
  }
})

resetButton.addEventListener('click', async () => {
  const email = String(form.elements.email.value || '').trim()
  if (!email) {
    setMessage('Enter your email address first.', 'error')
    form.elements.email.focus()
    return
  }
  resetButton.disabled = true
  try {
    const clientUrl = import.meta.env.VITE_CLIENT_APP_URL || window.location.origin
    const redirectTo = new URL('/', clientUrl).toString()
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
    if (error) throw error
    setMessage('If an account exists for that email, a password reset link is on its way.')
  } catch (error) {
    setMessage(error.message || 'Unable to send the reset link.', 'error')
  } finally {
    resetButton.disabled = false
  }
})
