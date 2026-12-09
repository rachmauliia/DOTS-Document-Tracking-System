/**
 * Provision / re-sync Supabase Auth phone identities for all DOTS users (service role, run locally).
 * The login route already does this lazily on first login; this script is for bulk checks.
 *   npm run auth:sync            # dry run: report only
 *   npm run auth:sync -- --apply # create/update auth users and store users.auth_user_id
 */
import 'dotenv/config';
import { Pool } from 'pg';
import { createClient } from '@supabase/supabase-js';
import { pgConfig } from '../src/server/pgConfig';
import { usablePhone } from '../src/lib/phone';

const apply = process.argv.includes('--apply');
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib di .env'); process.exit(1); }

(async () => {
  const pool = new Pool(pgConfig(process.env.DATABASE_URL, 1));
  const admin = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin;
  const users = (await pool.query('SELECT id, username, role, hp, auth_user_id FROM users ORDER BY username')).rows;
  for (const u of users) {
    const phone = usablePhone(u.hp);
    if (!phone) { console.log(`- ${u.username}: SKIP (nomor HP belum lengkap; npm run user:phone)`); continue; }
    const meta = { dots_uid: u.id, dots_role: u.role };
    if (u.auth_user_id) {
      const { data } = await admin.getUserById(u.auth_user_id);
      if (data?.user) {
        const drift = data.user.phone !== phone || data.user.app_metadata?.dots_role !== u.role;
        console.log(`- ${u.username}: ${drift ? 'DRIFT' : 'OK'}`);
        if (drift && apply) { const r = await admin.updateUserById(u.auth_user_id, { phone, phone_confirm: true, app_metadata: meta }); console.log('  update:', r.error ? r.error.message : 'OK'); }
        continue;
      }
    }
    console.log(`- ${u.username}: MISSING auth user`);
    if (!apply) continue;
    const r = await admin.createUser({ phone, phone_confirm: true, app_metadata: meta });
    if (r.error || !r.data.user) { console.log('  create:', r.error?.message); continue; }
    await pool.query('UPDATE users SET auth_user_id=$2 WHERE id=$1', [u.id, r.data.user.id]);
    console.log('  created');
  }
  if (!apply) console.log('\n(dry run) jalankan dengan --apply untuk menerapkan.');
  await pool.end();
})().catch(e => { console.error('✘', e.message); process.exit(1); });
