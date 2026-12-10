import { supabase } from './supabase.js'

const resources = {
  resident: 'residents',
  'document-request': 'document_requests',
  complaint: 'complaints',
  announcement: 'announcements',
}

const todayInManila = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)

export async function supabaseFetch(input, init = {}) {
  const url = new URL(input instanceof Request ? input.url : input, window.location.origin)
  const method = (init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()
  const route = url.pathname.match(/^\/(resident|document-request|complaint|announcement)(?:\/(\d+))?$/)

  try {
    if (url.pathname === '/dashboard' && method === 'GET') {
      const { data, error } = await supabase.rpc('get_admin_dashboard_summary')
      if (error) throw error
      return jsonResponse(Array.isArray(data) ? data[0] || {} : data || {})
    }
    if (!route) return jsonResponse({ message: 'Unknown admin data operation.' }, 404)

    const [, resource, id] = route
    const table = resources[resource]
    if (method === 'GET' && !id) return jsonResponse(await listRecords(resource, table, url))
    if (method === 'POST' && !id) {
      if (resource === 'resident') return jsonResponse({ message: 'Resident accounts must be registered through the client portal.' }, 405)
      const payload = await readPayload(init)
      return jsonResponse(await createRecord(resource, table, payload), 201)
    }
    if (method === 'PATCH' && id) {
      const payload = await readPayload(init)
      return jsonResponse(await updateRecord(resource, table, id, payload))
    }
    if (method === 'DELETE' && id) {
      const { data, error } = await supabase.from(table).delete().eq('id', id).select('id').maybeSingle()
      if (error) throw error
      if (!data) return jsonResponse({ message: 'Record not found.' }, 404)
      return jsonResponse({ message: 'Record deleted successfully.' })
    }
    return jsonResponse({ message: 'Unsupported admin data operation.' }, 405)
  } catch (error) {
    return jsonResponse({ message: error.message || 'The request could not be completed.' }, 400)
  }
}

async function listRecords(resource, table, url) {
  const joined = resource === 'document-request' || resource === 'complaint'
  const projection = resource === 'document-request'
    ? '*, residents(id,resident_id,full_name,first_name,middle_name,last_name,suffix,address,contact_number,email,birth_date,sex,username,barangay,city_municipality,account_status,profile_photo_path), document_request_attachments(id,file_name,object_path,content_type,file_size)'
    : resource === 'complaint'
      ? '*, residents(id,resident_id,full_name,first_name,middle_name,last_name,suffix,address,contact_number,email,birth_date,sex,username,barangay,city_municipality,account_status,profile_photo_path), complaint_attachments(id,file_name,object_path,content_type,file_size)'
      : joined ? '*, residents(full_name)' : '*'
  let query = supabase.from(table).select(projection, resource === 'resident' ? { count: 'exact' } : undefined)

  if (resource === 'resident') {
    query = query.order('id', { ascending: true })
    const search = url.searchParams.get('search')?.trim()
    if (search) {
      const fields = ['resident_id', 'full_name', 'address', 'contact_number', 'email', 'username', 'account_status', 'barangay', 'city_municipality', 'sex', 'birth_date']
      const clauses = search.split(/\s+/).filter(Boolean).flatMap((term) => {
        const escaped = term.replace(/[\\,"()]/g, '\\$&')
        return fields.map((field) => `${field}.ilike.%${escaped}%`)
      })
      query = query.or(clauses.join(','))
    }
    const accountStatus = url.searchParams.get('account_status')
    if (accountStatus && ['Pending Verification', 'Verified', 'Rejected'].includes(accountStatus)) query = query.eq('account_status', accountStatus)
    const page = Math.max(1, Number(url.searchParams.get('page') || 1))
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 10)))
    query = query.range((page - 1) * limit, page * limit - 1)
    const { data, error, count } = await query
    if (error) throw error
    return {
      data: data || [],
      total: count || 0,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil((count || 0) / limit)),
    }
  }

  if (resource === 'complaint') query = query.order('id', { ascending: false })
  else if (resource === 'announcement') query = query.order('date_published', { ascending: false }).order('id', { ascending: false })
  else query = query.order('id', { ascending: true })

  const { data, error } = await query
  if (error) throw error
  if (!joined) return data || []
  return (data || []).map((record) => ({
    ...record,
    resident_name: record.residents?.full_name || null,
    ...(resource === 'document-request' ? {
      resident: record.residents || null,
      resident_address: record.residents?.address || null,
      resident_contact: record.residents?.contact_number || null,
      resident_email: record.residents?.email || null,
      attachments: record.document_request_attachments || [],
    } : resource === 'complaint' ? {
      resident: record.residents || null,
      resident_name: record.residents?.full_name || null,
      resident_contact: record.residents?.contact_number || null,
      resident_email: record.residents?.email || null,
      attachments: record.complaint_attachments || [],
    } : {}),
  }))
}

async function createRecord(resource, table, payload) {
  const record = { ...payload }
  if ('resident_id' in record) record.resident_id = record.resident_id ? Number(record.resident_id) : null
  if (resource === 'resident') record.resident_id = `RES-${Date.now()}`
  if (resource === 'complaint') {
    record.complaint_id = `CMP-${Date.now()}`
    record.status ||= 'Submitted'
    record.priority ||= 'Medium'
    record.updated_at = new Date().toISOString()
  }
  if (resource === 'announcement') {
    record.announcement_id ||= `ANN-${Date.now()}`
    record.date_published ||= todayInManila()
    if (record.date_published < todayInManila()) throw new Error('Announcement date must be today or a future date.')
  }
  if (resource === 'document-request') {
    record.date_requested ||= new Date().toISOString().slice(0, 10)
    record.status ||= 'Pending'
  }
  for (const key of Object.keys(record)) if (record[key] === '') record[key] = null

  const { data, error } = await supabase.from(table).insert(record).select().single()
  if (error) throw error
  return data
}

async function updateRecord(resource, table, id, payload) {
  const record = { ...payload }
  if ('resident_id' in record) record.resident_id = record.resident_id ? Number(record.resident_id) : null
  if (resource === 'announcement' && 'date_published' in record) {
    if (!record.date_published || record.date_published < todayInManila()) throw new Error('Announcement date must be today or a future date.')
  }
  for (const key of Object.keys(record)) if (record[key] === '') record[key] = null
  if (resource === 'complaint') record.updated_at = new Date().toISOString()

  const { data, error } = await supabase.from(table).update(record).eq('id', id).select().maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Record not found.')
  return data
}

async function readPayload(init) {
  if (init.body && typeof init.body === 'object') return init.body
  if (typeof init.body === 'string') return JSON.parse(init.body)
  if (init.body instanceof FormData) return Object.fromEntries(init.body.entries())
  return {}
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}
