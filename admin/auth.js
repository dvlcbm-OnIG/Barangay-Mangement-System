import { supabase } from './supabase.js'

export async function requireAdmin() {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession()
  if (sessionError || !session) {
    window.location.replace('/login.html')
    return null
  }

  const { data: profile, error } = await supabase
    .from('app_user_profiles')
    .select('role')
    .eq('user_id', session.user.id)
    .maybeSingle()

  if (error || profile?.role !== 'admin') {
    await supabase.auth.signOut()
    window.location.replace('/login.html?access=denied')
    return null
  }

  return session.user
}

const logoutButton = document.getElementById('logout-button')
export const adminAuthReady = logoutButton ? requireAdmin() : Promise.resolve(null)
if (logoutButton) {
  logoutButton.addEventListener('click', async () => {
    await adminAuthReady
    if (!(await confirmLogout())) return
    logoutButton.disabled = true
    const { error } = await supabase.auth.signOut()
    if (error) {
      logoutButton.disabled = false
      const message = document.getElementById('message')
      if (message) {
        message.textContent = error.message
        message.className = 'error'
      } else {
        window.alert(error.message)
      }
      return
    }
    window.location.replace('/login.html')
  })
}

function confirmLogout() {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog')
    const title = document.createElement('h2')
    title.id = 'logout-dialog-title'
    title.textContent = 'Log out?'
    const description = document.createElement('p')
    description.id = 'logout-dialog-description'
    description.textContent = 'Are you sure you want to end your session?'
    dialog.setAttribute('aria-labelledby', title.id)
    dialog.setAttribute('aria-describedby', description.id)

    const actions = document.createElement('form')
    actions.method = 'dialog'
    const cancel = createDialogButton('Cancel', 'cancel')
    cancel.autofocus = true
    cancel.className = 'secondary'
    const confirm = createDialogButton('Log out', 'confirm')
    actions.append(cancel, confirm)
    dialog.append(title, description, actions)
    document.body.appendChild(dialog)
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'confirm')
      dialog.remove()
    }, { once: true })
    dialog.showModal()
  })
}

function createDialogButton(label, value) {
  const button = document.createElement('button')
  button.type = 'submit'
  button.value = value
  button.textContent = label
  return button
}
