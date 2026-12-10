import type { Metadata } from 'next';
import { LyricMakerWorkspace } from '@/components/lyric-maker/LyricMakerWorkspace';

export const metadata: Metadata = {
  title: 'Lyric Maker · MediaMake',
  description:
    'Browse the typography styles, play any of them live over your song, set a style for each part of it and save the result',
};

export default function LyricMakerPage() {
  return <LyricMakerWorkspace />;
}
