import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import { register } from './handler.js'

// Registration precedes login. Check the project's publishable key in the handler.
const publicKeys = [
  ...Object.values(JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}')),
  Deno.env.get('SUPABASE_ANON_KEY'),
].filter(Boolean)
const secret =
  JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default ||
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const client = createClient(Deno.env.get('SUPABASE_URL')!, secret, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})
Deno.serve((req) => register(req, { publicKeys, client }))
