import { Suspense } from 'react';
import { WritepadProject } from '@/components/writepad/project-page';

export const metadata = { title: 'Writepad · MediaMake' };

/** /app/writepad/[id]: one writing project: its files, drafts, notes and suggestions. */
export default async function AppWritepadProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <WritepadProject id={id} />
    </Suspense>
  );
}
