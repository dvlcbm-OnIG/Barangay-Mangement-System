import { adminAuthReady } from './auth.js'
import { supabase } from './supabase.js'
import { supabaseFetch } from './data.js'

const form = document.getElementById('account-form')
const profileChoice = document.getElementById('profile-choice')
const emailInput = document.getElementById('account-email')
const submitButton = form.querySelector('button[type="submit"]')
const message = document.getElementById('message')

function setMessage(text, type = 'success') {
  message.textContent = text
  message.className = type
}

async function fetchAllProfiles(table, label) {
  const profiles = []
  let start = 0
  const pageSize = 500
  const linkColumn = label === 'resident' ? 'resident_id' : 'official_id'
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(`id, full_name, ${linkColumn}`)
      .order('id', { ascending: true })
      .range(start, start + pageSize - 1)
    if (error) throw error
    profiles.push(...(data || []).map((profile) => ({
      value: `${label}:${profile.id}`,
      text: `${label === 'resident' ? 'Resident' : 'Official'} · ${profile.full_name || 'Unnamed'} · ${profile[linkColumn] || profile.id}`,
    })))
    if (!data || data.length < pageSize) return profiles
    start += pageSize
  }
}

if (await adminAuthReady) {
  try {
    const profiles = [
      ...await fetchAllProfiles('residents', 'resident'),
      ...await fetchAllProfiles('officials', 'official'),
    ]
    profileChoice.replaceChildren(new Option('Choose a profile…', ''))
    for (const profile of profiles) profileChoice.add(new Option(profile.text, profile.value))
    submitButton.disabled = false
  } catch (error) {
    profileChoice.replaceChildren(new Option('Could not load profiles', ''))
    setMessage(error.message || 'Unable to load profiles.', 'error')
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!form.reportValidity()) return
    const [profileType, profileId] = profileChoice.value.split(':')
    if (!profileType || !profileId) {
      setMessage('Choose a resident or official profile.', 'error')
      return
    }

    submitButton.disabled = true
    try {
      const response = await supabaseFetch('/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile_type: profileType,
          profile_id: Number(profileId),
          email: emailInput.value.trim(),
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Unable to send the invitation.')
      setMessage(result.message || 'Invitation sent.')
      form.reset()
      profileChoice.value = ''
    } catch (error) {
      setMessage(error.message || 'Unable to send the invitation.', 'error')
    } finally {
      submitButton.disabled = false
    }
  })
}
