import { supabaseFetch } from './data.js'
import { adminAuthReady } from './auth.js'

async function loadDashboard() {
  try {
    const response = await supabaseFetch('/dashboard')
    const data = await response.json()
    if (!response.ok) throw new Error(data.message || 'Unable to load dashboard.')

    document.getElementById('totalResidents').textContent = data.total_residents ?? 0
    document.getElementById('pendingRequests').textContent = data.pending_requests ?? 0
    document.getElementById('totalOfficials').textContent = data.total_officials ?? 0
    document.getElementById('totalAnnouncements').textContent = data.total_announcements ?? 0
  } catch (error) {
    for (const id of ['totalResidents', 'pendingRequests', 'totalOfficials', 'totalAnnouncements']) {
      document.getElementById(id).textContent = '--'
    }
    console.error(error)
  }
}

if (await adminAuthReady) void loadDashboard()
