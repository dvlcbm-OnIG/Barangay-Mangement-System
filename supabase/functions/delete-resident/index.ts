import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

const supabaseUrl = Deno.env.get('SUPABASE_URL')!
const publishableKey = Deno.env.get('SUPABASE_ANON_KEY')!
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const adminAppUrl = Deno.env.get('ADMIN_APP_URL')

const allowedOrigins = new Set([
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  adminAppUrl,
].filter((value): value is string => Boolean(value)))

function corsHeaders(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin && allowedOrigins.has(origin) ? origin : 'null',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

function jsonResponse(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json' },
  })
}

async function queryRows(query: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  const { data, error } = await query
  if (error) throw error
  return data || []
}

async function listFilesRecursively(client: SupabaseClient, bucket: string, folder: string, depth = 0): Promise<string[]> {
  if (depth > 8) throw new Error('A resident upload folder is nested too deeply to remove safely.')
  const paths: string[] = []
  let offset = 0
  const limit = 100
  while (true) {
    const { data, error } = await client.storage.from(bucket).list(folder, { limit, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw error
    const entries = data || []
    for (const entry of entries) {
      const path = `${folder}/${entry.name}`
      if (entry.id) paths.push(path)
      else paths.push(...await listFilesRecursively(client, bucket, path, depth + 1))
    }
    if (entries.length < limit) break
    offset += limit
  }
  return paths
}

async function removeStorageFiles(client: SupabaseClient, bucket: string, paths: string[]) {
  const uniquePaths = [...new Set(paths.filter(Boolean))]
  for (let index = 0; index < uniquePaths.length; index += 100) {
    const { error } = await client.storage.from(bucket).remove(uniquePaths.slice(index, index + 100))
    if (error) throw error
  }
  return uniquePaths.length
}

function nonEmptyPaths(values: Array<string | null | undefined>) {
  return values.filter((value): value is string => Boolean(value))
}

Deno.serve(async (request) => {
  const origin = request.headers.get('Origin')
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(origin) })
  if (request.method !== 'POST') return jsonResponse({ message: 'Method not allowed.' }, 405, origin)
  if (!origin || !allowedOrigins.has(origin)) return jsonResponse({ message: 'This app is not allowed to remove residents.' }, 403, origin)

  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return jsonResponse({ message: 'Sign in as an administrator first.' }, 401, origin)

  const callerClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const passwordClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  try {
    const { data: { user }, error: authError } = await callerClient.auth.getUser(token)
    if (authError || !user) return jsonResponse({ message: 'Your session is invalid or expired.' }, 401, origin)

    const { data: adminProfile, error: roleError } = await adminClient
      .from('app_user_profiles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle()
    if (roleError) throw roleError
    if (adminProfile?.role !== 'admin') return jsonResponse({ message: 'Administrator access is required.' }, 403, origin)
    if (!user.email) return jsonResponse({ message: 'The administrator account has no email address for password confirmation.' }, 400, origin)

    const body = await request.json().catch(() => ({}))
    const residentId = Number(body?.resident_id)
    const adminPassword = typeof body?.admin_password === 'string' ? body.admin_password : ''
    if (!Number.isSafeInteger(residentId) || residentId < 1) return jsonResponse({ message: 'Choose a valid resident.' }, 400, origin)
    if (!adminPassword || adminPassword.length > 1024) return jsonResponse({ message: 'Enter your administrator password.' }, 400, origin)

    const { data: verified, error: passwordError } = await passwordClient.auth.signInWithPassword({
      email: user.email,
      password: adminPassword,
    })
    if (passwordError || verified.user?.id !== user.id) {
      return jsonResponse({ message: 'The administrator password is incorrect.' }, 401, origin)
    }

    const { data: resident, error: residentError } = await adminClient
      .from('residents')
      .select('id,profile_photo_path')
      .eq('id', residentId)
      .maybeSingle()
    if (residentError) throw residentError
    if (!resident) return jsonResponse({ message: 'This resident could not be found.' }, 404, origin)

    const { data: linkedProfile, error: profileError } = await adminClient
      .from('app_user_profiles')
      .select('user_id,role')
      .eq('resident_id', residentId)
      .eq('role', 'resident')
      .maybeSingle()
    if (profileError) throw profileError
    const residentUserId = linkedProfile?.user_id || null

    const [complaints, documentRequests, assistanceRequests, residencySubmissions] = await Promise.all([
      queryRows(adminClient.from('complaints').select('id').eq('resident_id', residentId)),
      queryRows(adminClient.from('document_requests').select('id').eq('resident_id', residentId)),
      queryRows(adminClient.from('assistance_requests').select('id').eq('resident_id', residentId)),
      queryRows(adminClient.from('residency_submissions').select('document_path').eq('resident_id', residentId)),
    ])
    const complaintIds = complaints.map((item) => Number((item as { id: number }).id))
    const requestIds = documentRequests.map((item) => Number((item as { id: number }).id))
    const assistanceIds = assistanceRequests.map((item) => Number((item as { id: number }).id))

    const [complaintFiles, requestFiles, assistanceFiles] = await Promise.all([
      complaintIds.length ? queryRows(adminClient.from('complaint_attachments').select('object_path').in('complaint_id', complaintIds)) : [],
      requestIds.length ? queryRows(adminClient.from('document_request_attachments').select('object_path').in('request_id', requestIds)) : [],
      assistanceIds.length ? queryRows(adminClient.from('assistance_request_attachments').select('object_path').in('request_id', assistanceIds)) : [],
    ])

    const residentFolder = String(resident.id)
    const storagePaths = new Map<string, Set<string>>([
      ['profile-photos', new Set(nonEmptyPaths([resident.profile_photo_path]))],
      ['residency-evidence', new Set(nonEmptyPaths(residencySubmissions.map((item) => (item as { document_path: string }).document_path)))],
      ['complaint-evidence', new Set(nonEmptyPaths(complaintFiles.map((item) => (item as { object_path: string }).object_path)))],
      ['document-request-evidence', new Set(nonEmptyPaths(requestFiles.map((item) => (item as { object_path: string }).object_path)))],
      ['assistance-private', new Set(nonEmptyPaths(assistanceFiles.map((item) => (item as { object_path: string }).object_path)))],
    ])

    const folderPrefixes: Array<[string, string | null]> = [
      ['profile-photos', residentFolder],
      ['residency-evidence', residentFolder],
      ['document-request-evidence', residentFolder],
      ['assistance-private', residentFolder],
      ['complaint-evidence', residentUserId],
      ['document-request-evidence', residentUserId],
    ]
    for (const [bucket, prefix] of folderPrefixes) {
      if (!prefix) continue
      const listedPaths = await listFilesRecursively(adminClient, bucket, prefix)
      for (const path of listedPaths) storagePaths.get(bucket)?.add(path)
    }

    // Remove the resident's uploaded files first. If this fails, their database
    // record remains available so the administrator can retry the operation.
    let filesRemoved = 0
    for (const [bucket, paths] of storagePaths) {
      filesRemoved += await removeStorageFiles(adminClient, bucket, [...paths])
    }

    if (residentUserId) {
      const cleanupResults = await Promise.all([
        adminClient.from('assistance_request_events').delete().eq('actor_id', residentUserId),
        adminClient.from('verification_audit').delete().eq('changed_by', residentUserId),
        adminClient.from('household_audit').delete().eq('changed_by', residentUserId),
        adminClient.from('residency_submissions').update({ reviewed_by: null }).eq('reviewed_by', residentUserId),
        adminClient.from('profile_correction_requests').update({ reviewed_by: null }).eq('reviewed_by', residentUserId),
      ])
      const cleanupError = cleanupResults.find((result) => result.error)?.error
      if (cleanupError) throw cleanupError

      const { error: accountDeleteError } = await adminClient.auth.admin.deleteUser(residentUserId)
      if (accountDeleteError) throw accountDeleteError
    }

    const { error: deletionError } = await adminClient.rpc(
      'permanently_delete_resident',
      { p_resident_id: residentId },
    )
    if (deletionError) throw deletionError

    return jsonResponse({
      resident_deleted: true,
      account_deleted: Boolean(residentUserId),
      files_removed: filesRemoved,
      message: residentUserId
        ? 'Resident records, sign-in account, and linked uploads were permanently removed.'
        : 'Resident records and linked uploads were permanently removed.',
    }, 200, origin)
  } catch (error) {
    console.error('Permanent resident removal failed:', error.message)
    return jsonResponse({ message: error.message || 'The resident could not be removed.' }, 500, origin)
  }
})
