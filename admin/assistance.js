import { supabase } from './supabase.js'

const statuses = ['Submitted','Under Review','Action Required','Assigned','In Progress','Referred','Completed','Closed']
const categories = ['Assistance from barangay officials','Barangay visit','Community assistance','Referral to another government office','Assistance for senior citizens','Assistance for persons with disabilities','Assistance for families in need','Other general inquiry']
const byId = (id) => document.getElementById(id)
const escapeHtml = (value='') => String(value).replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const dateTime = (value) => value ? new Date(value).toLocaleString() : '—'
let current = null

const message = (text, isError=false) => { byId('message').textContent = text; byId('message').className = isError ? 'error' : '' }
const fillOptions = (select, options) => options.forEach((value) => { const option=document.createElement('option'); option.value=value; option.textContent=value; select.append(option) })
fillOptions(byId('filter-status'), statuses); fillOptions(byId('filter-category'), categories); fillOptions(document.querySelector('[name="status"]'), statuses)

async function loadQueue() {
  byId('queue').textContent = 'Loading requests…'; message('')
  let query = supabase.from('assistance_requests').select('id,tracking_number,category,status,assigned_to,created_at,updated_at,resident_id').order('created_at',{ascending:false}).limit(300)
  const status=byId('filter-status').value, category=byId('filter-category').value, tracking=byId('filter-tracking').value.trim(), assignee=byId('filter-assignee').value.trim(), from=byId('filter-from').value, to=byId('filter-to').value
  if (status) query=query.eq('status',status); if(category) query=query.eq('category',category); if(tracking) query=query.ilike('tracking_number',`%${tracking}%`); if(assignee) query=query.eq('assigned_to',assignee); if(from) query=query.gte('created_at',`${from}T00:00:00`); if(to) query=query.lte('created_at',`${to}T23:59:59`)
  const {data,error}=await query
  if(error){message(error.message,true);byId('queue').textContent='Requests could not be loaded.';return}
  byId('queue').innerHTML=data?.length ? data.map((row)=>`<button class="request-row" data-id="${row.id}"><span><strong>${escapeHtml(row.tracking_number)} · ${escapeHtml(row.category)}</strong><small>${escapeHtml(row.status)} · Submitted ${escapeHtml(dateTime(row.created_at))} · Assigned ${row.assigned_to?'Yes':'No'}</small></span><span>Open →</span></button>`).join('') : '<p>No requests match these filters.</p>'
  byId('queue').querySelectorAll('[data-id]').forEach((button)=>button.addEventListener('click',()=>void openRequest(button.dataset.id)))
}

async function openRequest(id) {
  message(''); const {data:row,error}=await supabase.from('assistance_requests').select('*').eq('id',id).single()
  if(error){message(error.message,true);return} current=row
  byId('queue-panel').classList.add('hidden'); byId('detail-panel').classList.remove('hidden'); byId('request-title').textContent=`${row.tracking_number} · ${row.category}`
  byId('request-detail').innerHTML=`<span>Status</span><span><b class="badge">${escapeHtml(row.status)}</b></span><span>Resident ID</span><span>${row.resident_id}</span><span>Submitted</span><span>${escapeHtml(dateTime(row.created_at))}</span><span>Last updated</span><span>${escapeHtml(dateTime(row.updated_at))}</span><span>Assigned personnel</span><span>${escapeHtml(row.assigned_personnel||row.assigned_to||'Not assigned')}</span><span>Description</span><span>${escapeHtml(row.description)}</span>${row.preferred_date?`<span>Visit preference</span><span>${escapeHtml(row.preferred_date)} ${escapeHtml(row.preferred_time||'')} · ${escapeHtml(row.visit_location||'No location')}</span>`:''}`
  const [eventResult,fileResult]=await Promise.all([supabase.from('assistance_request_events').select('id,event_type,status,message,resident_visible,actor_id,created_at').eq('request_id',id).order('created_at'),supabase.from('assistance_request_attachments').select('id,file_name,object_path').eq('request_id',id).order('created_at')])
  if(eventResult.error||fileResult.error){message((eventResult.error||fileResult.error).message,true);return}
  byId('history').innerHTML=eventResult.data?.length?eventResult.data.map((event)=>`<li><strong>${escapeHtml(event.event_type.replaceAll('_',' '))}${event.status?` · ${escapeHtml(event.status)}`:''}</strong><small>${escapeHtml(dateTime(event.created_at))} · ${event.resident_visible?'Resident visible':'Internal'}</small><p>${escapeHtml(event.message)}</p><small>Recorded by ${escapeHtml(event.actor_id)}</small></li>`).join(''):'<li>No staff activity recorded yet.</li>'
  byId('attachments').innerHTML=fileResult.data?.length?fileResult.data.map((file)=>`<p><button type="button" class="secondary" data-file="${escapeHtml(file.object_path)}">Open ${escapeHtml(file.file_name)}</button></p>`).join(''):'<p>No attachments.</p>'
  byId('attachments').querySelectorAll('[data-file]').forEach((button)=>button.addEventListener('click',async()=>{const {data,error:downloadError}=await supabase.storage.from('assistance-private').createSignedUrl(button.dataset.file,60);if(downloadError)message(downloadError.message,true);else window.open(data.signedUrl,'_blank','noopener,noreferrer')}))
  const form=byId('update-form');form.elements.assigned_to.value=row.assigned_to||'';form.elements.assigned_personnel.value=row.assigned_personnel||'';form.elements.status.value=row.status;form.elements.response.value='';form.elements.internal_note.value='';form.elements.follow_up.value=''
}

byId('update-form').addEventListener('submit',async(event)=>{
  event.preventDefault();if(!current)return
  const form=event.currentTarget,assigned=form.elements.assigned_to.value.trim()||null,assignedName=form.elements.assigned_personnel.value.trim()||null,status=form.elements.status.value,response=form.elements.response.value.trim(),internal=form.elements.internal_note.value.trim(),follow=form.elements.follow_up.value.trim()
  if(assigned&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assigned)){message('Enter a valid staff account UUID or leave assignment blank.',true);return}
  byId('save-update').disabled=true;message('Saving update…')
  try{
    const {error:updateError}=await supabase.from('assistance_requests').update({assigned_to:assigned,assigned_personnel:assignedName,status,updated_at:new Date().toISOString()}).eq('id',current.id);if(updateError)throw updateError
    const events=[]
    if(assigned!==current.assigned_to)events.push({request_id:current.id,event_type:'assignment',message:assigned?`Assigned to staff account ${assigned}.`:'Assignment cleared.',resident_visible:true,status})
    if(status!==current.status)events.push({request_id:current.id,event_type:'status',message:`Status changed to ${status}.`,resident_visible:true,status})
    if(response)events.push({request_id:current.id,event_type:'response',message:response,resident_visible:true,status})
    if(internal)events.push({request_id:current.id,event_type:'internal_note',message:internal,resident_visible:false,status})
    if(follow)events.push({request_id:current.id,event_type:'follow_up',message:follow,resident_visible:true,status})
    if(events.length){const {error:eventError}=await supabase.from('assistance_request_events').insert(events);if(eventError)throw eventError}
    message('Request updated and activity recorded.');await openRequest(current.id)
  }catch(error){message(error.message||'Could not save update.',true)}finally{byId('save-update').disabled=false}
})
byId('refresh').addEventListener('click',()=>void loadQueue())
byId('back').addEventListener('click',()=>{current=null;byId('detail-panel').classList.add('hidden');byId('queue-panel').classList.remove('hidden');void loadQueue()})
byId('logout-button').addEventListener('click',async()=>{await supabase.auth.signOut();window.location.replace('/login.html')})
void supabase.auth.getSession().then(async({data:{session}})=>{if(!session){window.location.replace('/login.html');return}const {data:profile,error}=await supabase.from('app_user_profiles').select('role').eq('user_id',session.user.id).single();if(error||!['admin','staff'].includes(profile?.role)){await supabase.auth.signOut();window.location.replace('/login.html?access=denied');return}void loadQueue()})
