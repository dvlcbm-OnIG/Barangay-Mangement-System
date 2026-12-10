import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase.js'
import ResidentSidebar from './ResidentSidebar.jsx'
import './OfficialsDirectory.css'

const imageUrl = (path) => path ? supabase.storage.from('barangay-official-photos').getPublicUrl(path).data.publicUrl : ''
const dateLabel = (date) => date ? new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : ''

function OfficialPortrait({ name, path }) {
  const [failed, setFailed] = useState(!path)
  const initials = name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase()
  const photo = imageUrl(path)
  return <div className="public-official-photo">{!failed && photo && <img src={photo} alt={`Portrait of ${name}`} loading="lazy" onError={() => setFailed(true)} />}{failed && <span aria-label={`No photo available for ${name}`}>{initials}</span>}</div>
}

export default function OfficialsDirectory({ inPortal = false, session, onNavigate, onSignOut }) {
  const [officials, setOfficials] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  useEffect(() => {
    let active = true
    void supabase.from('barangay_officials')
      .select('id,full_name,position,description,profile_image_path,term_start,term_end,contact_information,display_order')
      .eq('status', 'active')
      .order('display_order')
      .order('full_name')
      .then(({ data, error: queryError }) => {
        if (!active) return
        if (queryError) setError('Barangay officials could not be loaded. Please try again later.')
        else setOfficials(data || [])
        setLoading(false)
      })
    return () => { active = false }
  }, [])

  const directoryContent = <section className="public-officials-content" aria-labelledby="public-officials-title">
      <div className="public-officials-heading"><div><p className="public-officials-eyebrow">Pasonanca · Public directory</p><h1 id="public-officials-title">Barangay Officials</h1><p>Meet the officials serving the Pasonanca community.</p></div><span className="public-directory-badge">Public directory</span></div>
      {loading ? <p className="public-officials-state" role="status">Loading officials…</p> : error ? <p className="public-officials-state is-error" role="alert">{error}</p> : officials.length ? <div className="public-officials-grid">{officials.map((official) => {
        const term = official.term_start || official.term_end
        return <article className="public-official-card" key={official.id}>
          <OfficialPortrait key={`${official.id}:${official.profile_image_path || 'none'}`} name={official.full_name} path={official.profile_image_path} />
          <h2>{official.full_name}</h2><p className="public-official-position">{official.position}</p>
          {official.description && <p className="public-official-description">{official.description}</p>}
          {(term || official.contact_information) && <dl className="public-official-details">
            {term && <div><dt>Term</dt><dd>{dateLabel(official.term_start) || '—'} – {dateLabel(official.term_end) || '—'}</dd></div>}
            {official.contact_information && <div><dt>Public contact</dt><dd>{official.contact_information}</dd></div>}
          </dl>}
        </article>
      })}</div> : <div className="public-officials-state"><h2>No officials listed yet</h2><p>The barangay directory will be updated when official records are published.</p></div>}
    </section>

  if (inPortal) return <>
    <ResidentSidebar activePage="officials" mobileNavOpen={mobileNavOpen} setMobileNavOpen={setMobileNavOpen} onNavigate={onNavigate} onSignOut={onSignOut} />
    <main className="resident-main">
      <header className="resident-topbar"><button className="mobile-menu-button" type="button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation">☰</button><div className="topbar-heading"><span className="crumb">Resident Portal</span><span className="crumb-slash">/</span><strong>Barangay Officials</strong></div><div className="topbar-actions"><span className="officials-session-email">{session?.user?.email || 'Resident account'}</span></div></header>
      <div className="resident-officials-page">{directoryContent}</div>
    </main>
  </>

  return <main className="public-officials-page">
    <header className="public-officials-topbar"><a className="public-officials-brand" href="/">Pasonanca <span>Barangay Management System</span></a><nav aria-label="Public information"><a href="/announcements">Announcements</a><a aria-current="page" href="/officials">Barangay Officials</a><a href="/">Resident portal</a></nav></header>
    {directoryContent}
    <footer className="public-officials-footer"><span>Pasonanca - Barangay Management System</span><a href="/">Return to resident portal</a></footer>
  </main>
}
