import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization) return jsonResponse({ error: 'admin_required' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error('Team invitation function is missing Supabase environment configuration.')
    return jsonResponse({ error: 'invitation_service_unavailable' }, 500)
  }

  let body: { email?: unknown; clubId?: unknown }
  try {
    body = await request.json()
  } catch {
    return jsonResponse({ error: 'invalid_request' }, 400)
  }

  if (typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
    return jsonResponse({ error: 'invalid_email' }, 400)
  }
  if (
    typeof body.clubId !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.clubId)
  ) {
    return jsonResponse({ error: 'invalid_club' }, 400)
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: { user }, error: authError } = await userClient.auth.getUser()
  if (authError || user?.app_metadata?.role !== 'admin') {
    return jsonResponse({ error: 'admin_required' }, 403)
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: club, error: clubError } = await adminClient
    .from('clubs')
    .select('id')
    .eq('id', body.clubId)
    .maybeSingle()
  if (clubError) {
    console.error('Could not validate the club for a team invitation.', clubError.message)
    return jsonResponse({ error: 'invitation_service_unavailable' }, 500)
  }
  if (!club) return jsonResponse({ error: 'invalid_club' }, 400)

  const { data: invitation, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(body.email)
  if (inviteError || !invitation.user) {
    return jsonResponse({ error: inviteError?.message ?? 'invitation_failed' }, 400)
  }

  const { error: membershipError } = await adminClient
    .from('club_members')
    .insert({ club_id: body.clubId, member_id: invitation.user.id })
  if (membershipError) {
    console.error('Invitation was sent, but club membership could not be created.', membershipError.message)
    return jsonResponse({ error: 'membership_creation_failed' }, 500)
  }

  return jsonResponse({ invited: true })
})
