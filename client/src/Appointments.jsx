import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase.js'

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const dateLabel = (value) => new Date(`${value}T12:00:00+08:00`).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })
const timeLabel = (value) => new Date(`2000-01-01T${value}+08:00`).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })
const errorText = (error) => error?.message || 'Something went wrong. Please try again.'

export default function Appointments({ session, onBack }) {
  const [appointments, setAppointments] = useState([])
  const [types, setTypes] = useState([])
  const [requests, setRequests] = useState([])
  const [contactInstructions, setContactInstructions] = useState('For help or changes within the online cutoff, contact the Pasonanca barangay office.')
  const [changeCutoff, setChangeCutoff] = useState(24)
  const [slots, setSlots] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [step, setStep] = useState(0)
  const [typeId, setTypeId] = useState('')
  const [date, setDate] = useState(today())
  const [slot, setSlot] = useState('')
  const [purpose, setPurpose] = useState('')
  const [requestId, setRequestId] = useState('')
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState(null)
  const [reschedule, setReschedule] = useState(null)
  const type = types.find((item) => String(item.id) === String(typeId))

  const refresh = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const { data: link, error: linkError } = await supabase.from('app_user_profiles').select('resident_id,role').eq('user_id', session.user.id).single()
      if (linkError) throw linkError
      if (link.role !== 'resident' || !link.resident_id) throw new Error('A resident profile is required to use appointments.')
      const [typeResult, bookingResult, requestResult, settingsResult] = await Promise.all([
        supabase.from('appointment_types').select('id,name,description,duration_minutes,preparation').eq('active', true).eq('online_booking', true).order('name'),
        supabase.from('appointments').select('id,reference,status,purpose,resident_instructions,reminder_enabled,created_at,appointment_types(name,duration_minutes,preparation),appointment_availability(available_date,starts_at,ends_at,location)').eq('resident_id', link.resident_id).order('created_at', { ascending: false }).limit(100),
        supabase.from('document_requests').select('id,document_type,status').eq('resident_id', link.resident_id).order('created_at', { ascending: false }).limit(30),
        supabase.from('appointment_settings').select('contact_instructions,online_change_cutoff_hours').eq('id', true).maybeSingle(),
      ])
      const failed = [typeResult, bookingResult, requestResult, settingsResult].find((result) => result.error)
      if (failed) throw failed.error
      setTypes(typeResult.data || []); setAppointments(bookingResult.data || []); setRequests(requestResult.data || [])
      if (settingsResult.data) { setContactInstructions(settingsResult.data.contact_instructions); setChangeCutoff(settingsResult.data.online_change_cutoff_hours) }
    } catch (loadError) { setError(errorText(loadError)) } finally { setLoading(false) }
  }, [session.user.id])

  // Initial loading is an asynchronous Supabase fetch; its loading state is set inside refresh.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    if (!typeId || !date) return
    let active = true
    void supabase.rpc('get_appointment_slots', { type_id: Number(typeId), from_date: date, through_date: date }).then(({ data, error: slotError }) => {
      if (!active) return
      if (slotError) setError(errorText(slotError)); else { setError(''); setSlots(data || []) }
    })
    return () => { active = false }
  }, [typeId, date])

  const upcoming = useMemo(() => appointments.filter((item) => item.appointment_availability?.available_date >= today() && item.status !== 'Cancelled').sort((a,b) => a.appointment_availability.available_date.localeCompare(b.appointment_availability.available_date)), [appointments])
  const past = appointments.filter((item) => !upcoming.includes(item))

  const openBooking = (existing = null) => {
    setSuccess(null); setNotice(''); setError(''); setReschedule(existing); setStep(1)
    setTypeId(existing ? String(existing.appointment_types.id) : '')
    setDate(today()); setSlot(''); setSlots([]); setPurpose(existing?.purpose || ''); setRequestId('')
  }

  const saveBooking = async () => {
    setBusy(true); setError(''); setNotice('')
    try {
      const result = reschedule
        ? await supabase.rpc('change_appointment_slot', { appointment_key: reschedule.id, new_slot_id: Number(slot) })
        : await supabase.rpc('book_appointment', { type_id: Number(typeId), slot_id: Number(slot), purpose_text: purpose.trim(), request_id: requestId ? Number(requestId) : null })
      if (result.error) throw result.error
      const selectedSlot = slots.find((item) => String(item.availability_id) === String(slot))
      setSuccess({ ...result.data, appointment_availability: selectedSlot }); setStep(0); setReschedule(null)
      await refresh()
    } catch (saveError) {
      setError(errorText(saveError))
      if (/no longer available|just booked/i.test(errorText(saveError))) {
        const { data } = await supabase.rpc('get_appointment_slots', { type_id: Number(typeId), from_date: date, through_date: date })
        setSlots(data || []); setSlot('')
      }
    } finally { setBusy(false) }
  }

  const cancelBooking = async (item) => {
    if (!window.confirm(`Cancel appointment ${item.reference}?`)) return
    setBusy(true); setError('')
    const { error: cancelError } = await supabase.rpc('cancel_appointment', { appointment_key: item.id })
    if (cancelError) setError(errorText(cancelError)); else { setNotice(`Appointment ${item.reference} was cancelled.`); await refresh() }
    setBusy(false)
  }

  const renderAppointment = (item) => {
    const av = item.appointment_availability
    return <article className="appointment-card" key={item.id}>
      <div className="appointment-date-block"><strong>{av?.available_date ? new Date(`${av.available_date}T12:00:00`).toLocaleDateString('en-PH',{month:'short',day:'numeric',timeZone:'Asia/Manila'}) : '—'}</strong><span>{av?.available_date ? new Date(`${av.available_date}T12:00:00`).toLocaleDateString('en-PH',{weekday:'short',timeZone:'Asia/Manila'}) : ''}</span></div>
      <div className="appointment-info"><div className="appointment-card-heading"><h3>{item.appointment_types?.name || 'Barangay appointment'}</h3><span className={`appointment-status status-${item.status.toLowerCase().replaceAll(' ','-')}`}>{item.status}</span></div>
        <p>{av && `${timeLabel(av.starts_at)} · ${item.appointment_types?.duration_minutes || 30} min`} <span>·</span> {av?.location || 'Pasonanca Barangay Hall'}</p>
        <p className="appointment-reference">Reference {item.reference}</p>
        {(item.appointment_types?.preparation || item.resident_instructions) && <p className="appointment-preparation"><strong>Before you visit:</strong> {item.resident_instructions || item.appointment_types?.preparation}</p>}
      </div>
      <div className="appointment-actions">{['Confirmed','Rescheduled'].includes(item.status) && av?.available_date >= today() && <><button className="section-link" onClick={() => openBooking(item)}>Reschedule</button><button className="section-link cancel-link" disabled={busy} onClick={() => void cancelBooking(item)}>Cancel</button></>}</div>
    </article>
  }

  return <div className="resident-content appointment-page">
    <button className="appointment-back" onClick={onBack}>← Portal home</button>
    <section className="appointment-hero"><div><p className="eyebrow">Plan your visit</p><h1>Appointments</h1><p>Choose a time for an in-person Pasonanca service. Appointments help reduce waiting, but do not guarantee that a transaction will be completed during your visit.</p></div><button className="appointment-primary" onClick={() => openBooking()}>＋ Book an Appointment</button></section>
    {error && <div className="dashboard-error" role="alert">{error}<button className="section-link" onClick={() => setError('')}>Dismiss</button></div>}
    {notice && <div className="dashboard-notice" role="status">{notice}</div>}
    {success && <section className="appointment-confirmation" role="status"><span className="confirmation-check">✓</span><div><p className="eyebrow">Booking confirmed</p><h2>Your appointment is booked</h2><p><strong>{success.reference}</strong> · {dateLabel(success.appointment_availability?.available_date || date)} at {timeLabel(success.appointment_availability?.starts_at || slots.find((s)=>String(s.availability_id)===String(slot))?.starts_at || '09:00')}</p><p>Pasonanca Barangay Hall · {type?.name}</p><button className="section-link" onClick={() => setSuccess(null)}>Done</button></div></section>}

    {step > 0 ? <section className="appointment-booking dashboard-section" aria-labelledby="booking-heading"><div className="section-heading"><div><p className="eyebrow">Step {step} of 4</p><h2 id="booking-heading">{reschedule ? 'Choose a new appointment time' : 'Book an appointment'}</h2></div><button className="section-link" onClick={() => {setStep(0);setReschedule(null);setError('')}}>Close</button></div>
      {step===1 && <div className="appointment-type-grid">{types.map((item)=><button key={item.id} className={`appointment-type-option ${String(item.id)===String(typeId)?'selected':''}`} onClick={()=>{setTypeId(String(item.id));setSlots([]);setStep(2)}}><strong>{item.name}</strong><span>{item.description}</span><small>{item.duration_minutes} minutes</small>{item.preparation&&<small>Bring: {item.preparation}</small>}</button>)}</div>}
      {step===2 && <div className="appointment-step-content"><p className="muted">{type?.description} · {type?.duration_minutes} minutes</p>{type?.preparation&&<p className="appointment-preparation"><strong>Please bring:</strong> {type.preparation}</p>}<label className="appointment-field">Choose a date<input type="date" min={today()} value={date} onChange={(event)=>{setDate(event.target.value);setSlot('');setSlots([])}} /></label>{slots.length===0?<p className="empty-state">No available times for this date. Try another date; dates without office availability cannot be booked.</p>:<fieldset className="slot-fieldset"><legend>Available times</legend><div className="slot-grid">{slots.map((item)=><button type="button" key={item.availability_id} aria-pressed={String(item.availability_id)===String(slot)} className={`slot-button ${String(item.availability_id)===String(slot)?'selected':''}`} onClick={()=>setSlot(String(item.availability_id))}>{timeLabel(item.starts_at)}<small>{item.duration_minutes} min · {item.remaining} left</small></button>)}</div></fieldset>}<button className="appointment-primary" disabled={!slot} onClick={()=>setStep(3)}>Continue</button></div>}
      {step===3 && <div className="appointment-step-content"><p>We only ask for information needed to prepare your visit.</p><label className="appointment-field">What should staff know? (optional)<textarea maxLength="500" rows="3" value={purpose} onChange={(event)=>setPurpose(event.target.value)} placeholder="Briefly describe what you need help with" /></label>{requests.length>0&&<label className="appointment-field">Link a portal request (optional)<select value={requestId} onChange={(event)=>setRequestId(event.target.value)}><option value="">No linked request</option>{requests.map((request)=><option key={request.id} value={request.id}>{request.document_type} · {request.status}</option>)}</select></label>}<button className="appointment-primary" onClick={()=>setStep(4)}>Review appointment</button></div>}
      {step===4 && <div className="appointment-step-content"><h3>Review and confirm</h3><dl className="appointment-review"><div><dt>Appointment</dt><dd>{type?.name}</dd></div><div><dt>Date and time</dt><dd>{dateLabel(date)} · {timeLabel(slots.find((s)=>String(s.availability_id)===String(slot))?.starts_at || '09:00')}</dd></div><div><dt>Duration and location</dt><dd>{type?.duration_minutes} minutes · {slots.find((s)=>String(s.availability_id)===String(slot))?.location || 'Pasonanca Barangay Hall'}</dd></div><div><dt>Preparation</dt><dd>{type?.preparation || 'Bring a valid ID and any relevant documents.'}</dd></div><div><dt>Purpose</dt><dd>{purpose || 'Not provided'}</dd></div></dl><p className="appointment-disclaimer">An appointment helps you plan your visit. It does not guarantee your transaction will be completed that day.</p><button className="appointment-primary" disabled={busy} onClick={()=>void saveBooking()}>{busy?'Saving…':reschedule?'Confirm new time':'Confirm appointment'}</button></div>}
    </section> : <>
      <section className="dashboard-section"><div className="section-heading"><div><p className="eyebrow">Your schedule</p><h2>Upcoming appointments</h2></div></div>{loading?<p className="empty-state">Loading your appointments…</p>:upcoming.length?<div className="appointment-list">{upcoming.map(renderAppointment)}</div>:<div className="empty-state appointment-empty"><strong>No upcoming appointments</strong><span>When you book a visit to the Pasonanca barangay office, its time and preparation details will appear here.</span><button className="section-link" onClick={()=>openBooking()}>Book an appointment →</button></div>}</section>
      <section className="dashboard-section"><div className="section-heading"><div><p className="eyebrow">Your records</p><h2>Past and cancelled</h2></div></div>{loading?<p className="empty-state">Loading appointment history…</p>:past.length?<div className="appointment-list">{past.map(renderAppointment)}</div>:<p className="empty-state">No past appointments yet.</p>}</section>
      <p className="appointment-contact">Visit the location listed on your appointment. Online changes close {changeCutoff} hours before your visit. {contactInstructions}</p>
    </>}
  </div>
}
