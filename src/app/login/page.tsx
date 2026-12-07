import LoginView from '../../components/LoginView';
import { query } from '../../server/db';
import { getSessionUser } from '../../server/auth';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await getSessionUser()) redirect('/dashboard');
  const show = process.env.SHOW_DEMO_LOGIN !== 'false';
  const demo = show ? await query<{ username: string; status: string }>('SELECT username, status FROM users ORDER BY role, nama').catch(() => []) : [];
  return <LoginView demo={demo.map(d => ({ user: d.username, status: d.status }))} showDemo={show} />;
}
