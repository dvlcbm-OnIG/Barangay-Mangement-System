import { supabase } from './supabase.js'

const button = document.getElementById('logout-button')

export const appointmentStaffReady = (async () => {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) { window.location.replace('/login.html'); return null }
  const { data: profile, error } = await supabase.from('app_user_profiles').select('role').eq('user_id', session.user.id).maybeSingle()
  if (error || !['admin', 'staff'].includes(profile?.role)) {
    window.location.replace('/login.html?access=denied')
    return null
  }
  if (button) button.addEventListener('click', async () => { await supabase.auth.signOut(); window.location.replace('/login.html') })
  return session.user
})()
