import { redirect } from 'next/navigation';
import { APP_HOME, pageOpens, WRITEPAD_HREF } from '@/lib/app-shell/nav';
import { getAppViewer } from '@/lib/app-shell/viewer';

/**
 * Writepad's projects are shown to the memberships that can sync them (Plus and above, lib/app-shell/nav): anyone
 * else who is signed in is sent to the app's Home. The routes check it themselves (lib/writepad/access).
 */
export default async function WritepadLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getAppViewer();
  if (viewer.clientId && !pageOpens(viewer.tier, WRITEPAD_HREF)) redirect(APP_HOME);
  return children;
}
