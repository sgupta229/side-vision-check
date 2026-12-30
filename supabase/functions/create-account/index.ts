// Creates the site's one login. This works only while there is none. After that it refuses, so nobody else can add one.
// The login is confirmed straight away, so no email is sent and nobody needs the Supabase dashboard.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default'], { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin;
const headers = {
  'Access-Control-Allow-Origin': 'https://sgupta229.github.io',
  'Access-Control-Allow-Headers': 'apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

// a login that was never confirmed can't sign in, so it doesn't count
async function taken() {
  const { data, error } = await admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw error;
  return data.users.some((u) => u.email_confirmed_at);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  try {
    if (req.method === 'GET') return reply(200, { open: !(await taken()) });
    if (req.method !== 'POST') return reply(405, { error: 'method' });
    const { email, password } = await req.json().catch(() => ({}));
    if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim()) || typeof password !== 'string') return reply(400, { error: 'missing' });
    if (password.length < 8) return reply(400, { error: 'short' });
    if (await taken()) return reply(409, { error: 'taken' });
    const { error } = await admin.createUser({ email: email.trim(), password, email_confirm: true });
    return error ? reply(400, { error: error.code ?? 'failed', message: error.message }) : reply(201, { ok: true });
  } catch (e) {
    console.error(e);
    return reply(500, { error: 'failed' });
  }
});
