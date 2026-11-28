import { createClient } from 'npm:@supabase/supabase-js@2'

const supabaseUrl = Deno.env.get('SUPABASE_URL')!
const publishableKey = Deno.env.get('SUPABASE_ANON_KEY')!
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const clientAppUrl = Deno.env.get('CLIENT_APP_URL')
const adminAppUrl = Deno.env.get('ADMIN_APP_URL')

const allowedOrigins = new Set([
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  adminAppUrl,
].filter((value): value is string => Boolean(value)))

function corsHeaders(origin: string | null) {
  const allowedOrigin = origin && allowedOrigins.has(origin) ? origin : 'null'
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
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

Deno.serve(async (request) => {
  const origin = request.headers.get('Origin')
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(origin) })
  }
  if (request.method !== 'POST') {
    return jsonResponse({ message: 'Method not allowed.' }, 405, origin)
  }
  if (!origin || !allowedOrigins.has(origin)) {
    return jsonResponse({ message: 'This app is not allowed to create accounts.' }, 403, origin)
  }

  const authorization = request.headers.get('Authorization')
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return jsonResponse({ message: 'Sign in as an administrator first.' }, 401, origin)

  const callerClient = createClient(supabaseUrl, publishableKey, {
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
    if (adminProfile?.role !== 'admin') {
      return jsonResponse({ message: 'Administrator access is required.' }, 403, origin)
    }

    const body = await request.json().catch(() => ({}))
    const profileType = body?.profile_type
    const profileId = Number(body?.profile_id)
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!['resident', 'official'].includes(profileType)) {
      return jsonResponse({ message: 'Choose a resident or official profile.' }, 400, origin)
    }
    if (!Number.isSafeInteger(profileId) || profileId < 1) {
      return jsonResponse({ message: 'Choose a valid profile.' }, 400, origin)
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ message: 'Enter a valid email address.' }, 400, origin)
    }

    const table = profileType === 'resident' ? 'residents' : 'officials'
    const linkColumn = profileType === 'resident' ? 'resident_id' : 'official_id'
    const { data: profile, error: profileError } = await adminClient
      .from(table)
      .select('id, full_name')
      .eq('id', profileId)
      .maybeSingle()
    if (profileError) throw profileError
    if (!profile) return jsonResponse({ message: 'The selected profile was not found.' }, 404, origin)

    const { data: linkedProfile, error: linkedError } = await adminClient
      .from('app_user_profiles')
      .select('user_id')
      .eq(linkColumn, profileId)
      .maybeSingle()
    if (linkedError) throw linkedError
    if (linkedProfile) return jsonResponse({ message: 'This profile already has a sign-in account.' }, 409, origin)

    const redirectTo = clientAppUrl || 'http://localhost:5173/'
    const { data: invite, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
      redirectTo,
    })
    if (inviteError) {
      if (inviteError.message.toLowerCase().includes('already')) {
        return jsonResponse({ message: 'That email already has a Supabase account.' }, 409, origin)
      }
      throw inviteError
    }
    if (!invite.user) throw new Error('Supabase did not return the invited account.')

    const { error: insertError } = await adminClient.from('app_user_profiles').insert({
      user_id: invite.user.id,
      role: profileType,
      [linkColumn]: profileId,
    })
    if (insertError) {
      await adminClient.auth.admin.deleteUser(invite.user.id)
      if (insertError.code === '23505') {
        return jsonResponse({ message: 'This profile is already linked to another account.' }, 409, origin)
      }
      throw insertError
    }

    return jsonResponse({
      message: `An invitation was sent to ${email}.`,
      user: { id: invite.user.id, email, role: profileType, [linkColumn]: profileId },
    }, 201, origin)
  } catch (error) {
    console.error('Profile account invite failed:', error.message)
    return jsonResponse({ message: 'Unable to create the account invitation right now.' }, 500, origin)
  }
})
