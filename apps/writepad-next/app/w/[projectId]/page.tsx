'use client';
import { use } from 'react';
import { Workspace } from '@/components/Workspace';

export default function WorkspacePage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ doc?: string }> }) {
  const { projectId } = use(params);
  const { doc } = use(searchParams);
  return <Workspace projectId={projectId} initialDoc={doc && /^[A-Za-z0-9_-]{1,64}$/.test(doc) ? doc : null} />;
}
