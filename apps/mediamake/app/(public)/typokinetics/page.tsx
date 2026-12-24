import type { Metadata } from 'next';
import { TypokineticsWorkspace } from '@/components/typokinetics/TypokineticsWorkspace';

export const metadata: Metadata = {
  title: 'Typokinetics · MediaMake',
  description:
    'Pick the look of your lyrics: word effects, layouts and font mixes, each playing live. Add what you like to a cart with your notes and copy it as one prompt',
};

export default function TypokineticsPage() {
  return <TypokineticsWorkspace />;
}
