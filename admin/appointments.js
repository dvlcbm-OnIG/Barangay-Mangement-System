import { supabase } from './supabase.js'
import { appointmentStaffReady } from './appointmentAuth.js'

const $ = (id) => document.getElementById(id)
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[character])
const localDate = (value) => value ? new Date(`${value}T12:00:00+08:00`).toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric',timeZone:'Asia/Manila'}) : '—'
const localTime = (value) => value ? new Date(`2000-01-01T${value}+08:00`).toLocaleTimeString('en-PH',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Manila'}) : '—'
const showMessage = (message, error = false) => { $('message').className = error ? 'message error' : 'message'; $('message').textContent = message }

async function loadTypes() {
  const { data, error } = await supabase.from('appointment_types').select('*').order('name')
  if (error) throw error
  $('types').innerHTML = (data || []).map((item) => `<article class="panel"><strong>${esc(item.name)}</strong><p class="muted">${esc(item.description)}</p><p class="muted">${item.duration_minutes} minutes · ${item.online_booking ? 'Online booking' : 'Staff booking only'} · ${item.active ? 'Active' : 'Inactive'}</p><p class="muted">Preparation: ${esc(item.preparation || 'None specified')}</p><button class="small-btn" data-edit-type="${item.id}">Edit</button> <button class="small-btn" data-toggle-type="${item.id}" data-active="${item.active}">${item.active ? 'Deactivate' : 'Activate'}</button></article>`).join('') || '<p class="muted">No appointment types.</p>'
  $('types').querySelectorAll('[data-toggle-type]').forEach((button) => button.addEventListener('click', async () => {
    const { error: updateError } = await supabase.from('appointment_types').update({ active: button.dataset.active !== 'true', updated_at: new Date().toISOString() }).eq('id', button.dataset.toggleType)
    if (updateError) showMessage(updateError.message, true); else { showMessage('Appointment type updated.'); await loadTypes() }
  }))
  $('types').querySelectorAll('[data-edit-type]').forEach((button) => button.addEventListener('click', () => {
    const item = data.find((entry) => String(entry.id) === button.dataset.editType)
    const form = $('type-form')
    for (const key of ['name','description','preparation','duration_minutes']) form.elements[key].value = item[key] ?? ''
    form.elements.online_booking.value = String(item.online_booking)
    form.dataset.editId = item.id
    form.querySelector('button').textContent = 'Save changes'
    form.elements.name.focus()
  }))
}

async function loadSettings() {
  const { data, error } = await supabase.from('appointment_settings').select('resident_daily_limit,online_change_cutoff_hours,contact_instructions').eq('id', true).single()
  if (error) throw error
  $('settings-form').elements.resident_daily_limit.value = data.resident_daily_limit
  $('settings-form').elements.online_change_cutoff_hours.value = data.online_change_cutoff_hours
  $('settings-form').elements.contact_instructions.value = data.contact_instructions
}

async function loadAvailability() {
  const { data, error } = await supabase.from('appointment_availability').select('*').gte('available_date', new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Manila'})).order('available_date').order('starts_at').limit(300)
  if (error) throw error
  $('availability').innerHTML = `<table><thead><tr><th>Date</th><th>Hours</th><th>Capacity</th><th>Location</th><th>Availability</th><th></th></tr></thead><tbody>${(data||[]).map((item)=>`<tr><td>${localDate(item.available_date)}</td><td>${localTime(item.starts_at)} – ${localTime(item.ends_at)}</td><td>${item.capacity}</td><td>${esc(item.location)}</td><td>${item.blocked ? `Blocked ${esc(item.closure_note)}` : 'Open'}</td><td><button class="small-btn" data-availability-history="${item.id}">History</button> <button class="small-btn" data-delete-slot="${item.id}">Remove</button></td></tr>`).join('')}</tbody></table>`
  $('availability').querySelectorAll('[data-availability-history]').forEach((button)=>button.addEventListener('click',async()=>{
    const {data:history,error:historyError}=await supabase.from('appointment_availability_history').select('action,details,created_at').eq('availability_id',button.dataset.availabilityHistory).order('created_at',{ascending:false})
    if(historyError){showMessage(historyError.message,true);return}
    $('history').innerHTML=`<table><thead><tr><th>When</th><th>Change</th><th>Details</th></tr></thead><tbody>${(history||[]).map((entry)=>`<tr><td>${new Date(entry.created_at).toLocaleString('en-PH',{timeZone:'Asia/Manila'})}</td><td>${esc(entry.action)}</td><td>${esc(JSON.stringify(entry.details))}</td></tr>`).join('')}</tbody></table>`
  }))
  $('availability').querySelectorAll('[data-delete-slot]').forEach((button)=>button.addEventListener('click',async()=>{
    const { error: deleteError } = await supabase.from('appointment_availability').delete().eq('id',button.dataset.deleteSlot)
    if(deleteError) showMessage(deleteError.message,true); else {showMessage('Availability removed.');await loadAvailability()}
  }))
}

async function loadBookings() {
  let query = supabase.from('appointments').select('id,reference,status,purpose,resident_name,resident_contact,resident_instructions,assigned_to,appointment_types(name,duration_minutes),appointment_availability(available_date,starts_at,ends_at,location)').order('created_at',{ascending:false}).limit(200)
  const filterDate = $('filter-date').value
  const filterStatus = $('filter-status').value
  if(filterStatus) query=query.eq('status',filterStatus)
  const {data,error}=await query
  if(error) throw error
  const bookings=(data||[]).filter((item)=>!filterDate||item.appointment_availability?.available_date===filterDate)
  $('bookings').innerHTML=bookings.length ? `<table><thead><tr><th>Resident</th><th>Appointment</th><th>Date and time</th><th>Status</th><th>Update</th><th>History</th></tr></thead><tbody>${bookings.map((item)=>`<tr><td>${esc(item.resident_name||'Resident')}<br><span class="muted">${esc(item.resident_contact||'')}</span></td><td>${esc(item.appointment_types?.name)}<br><span class="muted">${esc(item.reference)}</span></td><td>${localDate(item.appointment_availability?.available_date)}<br>${localTime(item.appointment_availability?.starts_at)} · ${esc(item.appointment_availability?.location)}</td><td>${esc(item.status)}</td><td><select id="status-${item.id}" data-status="${item.id}" aria-label="Status for ${esc(item.reference)}"><option ${item.status==='Confirmed'?'selected':''}>Confirmed</option><option ${item.status==='Requested'?'selected':''}>Requested</option><option ${item.status==='Rescheduled'?'selected':''}>Rescheduled</option><option ${item.status==='Cancelled'?'selected':''}>Cancelled</option><option ${item.status==='Completed'?'selected':''}>Completed</option><option ${item.status==='No-show'?'selected':''}>No-show</option></select><button class="small-btn" data-save-status="${item.id}">Save</button><br><button class="small-btn" data-instruction="${item.id}">Resident update</button> <button class="small-btn" data-staff-reschedule="${item.id}">Reschedule</button></td><td><button class="small-btn" data-history="${item.id}">View</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">No bookings match this filter.</p>'
  $('bookings').querySelectorAll('[data-save-status]').forEach((button)=>button.addEventListener('click',async()=>{
    const status=$(`status-${button.dataset.saveStatus}`)?.value || $('bookings').querySelector(`[data-status="${button.dataset.saveStatus}"]`).value
    const {error:updateError}=await supabase.rpc('staff_update_appointment',{appointment_key:Number(button.dataset.saveStatus),next_status:status,instructions:null,assignee:null})
    if(updateError)showMessage(updateError.message,true);else{showMessage('Appointment status updated.');await loadBookings()}
  }))
  $('bookings').querySelectorAll('[data-instruction]').forEach((button)=>button.addEventListener('click',async()=>{
    const instructions=window.prompt('Resident-visible update or preparation instruction:')
    if(instructions===null)return
    const current=bookings.find((item)=>String(item.id)===button.dataset.instruction)
    const status=current.status
    const {error:updateError}=await supabase.rpc('staff_update_appointment',{appointment_key:Number(button.dataset.instruction),next_status:status,instructions,assignee:null})
    if(updateError)showMessage(updateError.message,true);else{showMessage('Resident instructions saved.');await loadBookings()}
  }))
  $('bookings').querySelectorAll('[data-staff-reschedule]').forEach((button)=>button.addEventListener('click',async()=>{
    const booking=bookings.find((item)=>String(item.id)===button.dataset.staffReschedule)
    const date=window.prompt('Enter the new appointment date (YYYY-MM-DD):',booking?.appointment_availability?.available_date||'')
    if(!date)return
    const {data:availability,error:availabilityError}=await supabase.from('appointment_availability').select('*').eq('available_date',date).eq('blocked',false).order('starts_at')
    if(availabilityError){showMessage(availabilityError.message,true);return}
    const {data:occupied,error:occupiedError}=await supabase.from('appointments').select('id,availability_id,appointment_availability(available_date,starts_at,ends_at)').in('status',['Requested','Confirmed','Rescheduled'])
    if(occupiedError){showMessage(occupiedError.message,true);return}
    const options=(availability||[]).filter((slot)=>{
      const length=(new Date(`2000-01-01T${slot.ends_at}`)-new Date(`2000-01-01T${slot.starts_at}`))/60000
      if(length<(booking?.appointment_types?.duration_minutes||30))return false
      const taken=(occupied||[]).filter((item)=>item.id!==booking.id&&item.appointment_availability?.available_date===date&&item.appointment_availability.starts_at<slot.ends_at&&item.appointment_availability.ends_at>slot.starts_at).length
      return taken<slot.capacity
    })
    if(!options.length){showMessage('No available appointment times on that date.',true);return}
    const choices=options.map((slot,index)=>`${index+1}. ${localTime(slot.starts_at)} · ${slot.capacity} capacity · ${slot.location}`).join('\n')
    const choice=Number(window.prompt(`Available times for ${date}:\n${choices}\n\nEnter a number to choose a time:`))
    const selected=options[choice-1]
    if(!selected||!window.confirm(`Reschedule ${booking.reference} to ${date} at ${localTime(selected.starts_at)}?`))return
    const {error:moveError}=await supabase.rpc('staff_reschedule_appointment',{appointment_key:booking.id,new_slot_id:selected.id})
    if(moveError)showMessage(moveError.message,true);else{showMessage('Appointment rescheduled and resident history updated.');await loadBookings()}
  }))
  $('bookings').querySelectorAll('[data-history]').forEach((button)=>button.addEventListener('click',async()=>{
    const {data:history,error:historyError}=await supabase.from('appointment_change_history').select('action,details,created_at,changed_by').eq('appointment_id',button.dataset.history).order('created_at',{ascending:false})
    if(historyError) {showMessage(historyError.message,true);return}
    $('history').innerHTML=`<table><thead><tr><th>When</th><th>Action</th><th>Details</th></tr></thead><tbody>${(history||[]).map((entry)=>`<tr><td>${new Date(entry.created_at).toLocaleString('en-PH',{timeZone:'Asia/Manila'})}</td><td>${esc(entry.action)}</td><td>${esc(JSON.stringify(entry.details))}</td></tr>`).join('')}</tbody></table>`
  }))
}

$('type-form').addEventListener('submit',async(event)=>{
  event.preventDefault();const form=event.currentTarget;const values=Object.fromEntries(new FormData(form));values.duration_minutes=Number(values.duration_minutes);values.online_booking=values.online_booking==='true';values.updated_at=new Date().toISOString()
  const query=form.dataset.editId?supabase.from('appointment_types').update(values).eq('id',form.dataset.editId):supabase.from('appointment_types').insert(values)
  const {error}=await query
  if(error)showMessage(error.message,true);else{showMessage('Appointment type saved.');form.reset();delete form.dataset.editId;form.querySelector('button').textContent='Add type';await loadTypes()}
})
$('settings-form').addEventListener('submit',async(event)=>{
  event.preventDefault()
  const resident_daily_limit=Number(event.currentTarget.elements.resident_daily_limit.value)
  const online_change_cutoff_hours=Number(event.currentTarget.elements.online_change_cutoff_hours.value)
  const contact_instructions=event.currentTarget.elements.contact_instructions.value.trim()
  const updated_by=(await supabase.auth.getUser()).data.user.id
  const {error}=await supabase.from('appointment_settings').update({resident_daily_limit,online_change_cutoff_hours,contact_instructions,updated_by,updated_at:new Date().toISOString()}).eq('id',true)
  if(error)showMessage(error.message,true);else showMessage('Appointment rules and contact instructions saved.')
})
$('availability-form').addEventListener('submit',async(event)=>{
  event.preventDefault();const form=event.currentTarget;const values=Object.fromEntries(new FormData(form));values.capacity=Number(values.capacity);values.blocked=values.blocked==='true';values.created_by=(await supabase.auth.getUser()).data.user.id;values.updated_by=values.created_by
  const {error}=await supabase.from('appointment_availability').upsert(values,{onConflict:'available_date,starts_at,ends_at'})
  if(error)showMessage(error.message,true);else{showMessage('Office availability saved.');form.reset();form.elements.location.value='Barangay Hall';form.elements.capacity.value='1';await loadAvailability()}
})
$('refresh').addEventListener('click',()=>void loadBookings().catch((error)=>showMessage(error.message,true)))
$('filter-date').addEventListener('change',()=>void loadBookings().catch((error)=>showMessage(error.message,true)))
$('filter-status').addEventListener('change',()=>void loadBookings().catch((error)=>showMessage(error.message,true)))

if(await appointmentStaffReady){try{await Promise.all([loadTypes(),loadSettings(),loadAvailability(),loadBookings()])}catch(error){showMessage(error.message||'Scheduling data could not be loaded.',true)}}
