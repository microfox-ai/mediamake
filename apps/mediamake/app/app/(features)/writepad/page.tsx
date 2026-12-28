import { WritepadProjects } from '@/components/writepad/projects-page';

export const metadata = { title: 'Writepad · MediaMake' };

/** /app/writepad: the writing projects connected from the Writepad app (lib/writepad). */
export default function AppWritepadPage() {
  return <WritepadProjects />;
}
