import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AppProvider from '../../components/AppProvider';
import Shell from '../../components/Shell';
import { SESSION_COOKIE, getSessionUser } from '../../server/auth';
import { loadState } from '../../server/state';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getSessionUser();
  if (!me) {
    // cookie ada tetapi akun sudah tidak ada -> bersihkan dulu agar tidak berputar
    if ((await cookies()).get(SESSION_COOKIE)) redirect('/api/auth/clear');
    redirect('/login');
  }
  const initial = await loadState(me);
  return <AppProvider initial={initial}><Shell>{children}</Shell></AppProvider>;
}
