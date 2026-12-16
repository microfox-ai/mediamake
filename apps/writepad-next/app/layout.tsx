import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'Writepad', description: 'A Markdown-first writing workspace for novels, lyrics and anything you write.' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
