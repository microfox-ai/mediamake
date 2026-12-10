import type { Metadata } from 'next';
import { TypokineticsWorkspace } from '@/components/typokinetics/TypokineticsWorkspace';

export const metadata: Metadata = {
  title: 'Typokinetics · MediaMake',
  description:
    'Browse the typography styles, play any of them live over your song, set a style for each part of it and save the result',
};

export default function TypokineticsPage() {
  return <TypokineticsWorkspace />;
}
