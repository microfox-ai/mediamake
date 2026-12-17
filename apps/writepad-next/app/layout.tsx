import type { Metadata } from 'next';
import { Afacad_Flux, Caveat, Crimson_Pro, EB_Garamond, Geist_Mono, Inter, JetBrains_Mono, Libre_Baskerville, Lora, Merriweather, Nunito, Open_Sans, Playfair_Display, Poppins, Roboto, Source_Serif_4, Special_Elite } from 'next/font/google';
import './globals.css';
import { THEME_INIT_SCRIPT } from '@/lib/client/theme-init';
import { PREFS_INIT_SCRIPT } from '@/lib/client/editor-prefs';

// The MediaMake brand typeface, as on the MediaMake site.
const brand = Afacad_Flux({ variable: '--font-brand', subsets: ['latin'] });
const mono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });
// The writing fonts a person can pick (Text appearance). preload:false means a font's file is fetched only when a page uses it.
const lora = Lora({ variable: '--wf-lora', subsets: ['latin'], display: 'swap', preload: false });
const merriweather = Merriweather({ variable: '--wf-merriweather', subsets: ['latin'], display: 'swap', preload: false, weight: ['400', '700'] });
const playfair = Playfair_Display({ variable: '--wf-playfair', subsets: ['latin'], display: 'swap', preload: false });
const sourceserif = Source_Serif_4({ variable: '--wf-sourceserif', subsets: ['latin'], display: 'swap', preload: false });
const crimson = Crimson_Pro({ variable: '--wf-crimson', subsets: ['latin'], display: 'swap', preload: false });
const garamond = EB_Garamond({ variable: '--wf-garamond', subsets: ['latin'], display: 'swap', preload: false });
const baskerville = Libre_Baskerville({ variable: '--wf-baskerville', subsets: ['latin'], display: 'swap', preload: false, weight: ['400', '700'] });
const inter = Inter({ variable: '--wf-inter', subsets: ['latin'], display: 'swap', preload: false });
const opensans = Open_Sans({ variable: '--wf-opensans', subsets: ['latin'], display: 'swap', preload: false });
const roboto = Roboto({ variable: '--wf-roboto', subsets: ['latin'], display: 'swap', preload: false, weight: ['400', '500', '700'] });
const poppins = Poppins({ variable: '--wf-poppins', subsets: ['latin'], display: 'swap', preload: false, weight: ['400', '600'] });
const nunito = Nunito({ variable: '--wf-nunito', subsets: ['latin'], display: 'swap', preload: false });
const caveat = Caveat({ variable: '--wf-caveat', subsets: ['latin'], display: 'swap', preload: false });
const specialelite = Special_Elite({ variable: '--wf-specialelite', subsets: ['latin'], display: 'swap', preload: false, weight: '400' });
const jetbrains = JetBrains_Mono({ variable: '--wf-jetbrains', subsets: ['latin'], display: 'swap', preload: false });
const webFonts = [lora, merriweather, playfair, sourceserif, crimson, garamond, baskerville, inter, opensans, roboto, poppins, nunito, caveat, specialelite, jetbrains].map((f) => f.variable).join(' ');
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

export const metadata: Metadata = {
  title: 'Writepad', description: 'A Markdown-first writing workspace for novels, lyrics and anything you write.',
  icons: { icon: [{ url: `${base}/brand/favicon.ico`, sizes: '32x32' }, { url: `${base}/brand/favicon.svg`, type: 'image/svg+xml' }] },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-theme is set by the script below before first paint, so the server markup and the browser differ on purpose
    <html lang="en" data-theme="dark" className={`${brand.variable} ${mono.variable} ${webFonts}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `${THEME_INIT_SCRIPT};${PREFS_INIT_SCRIPT}` }} /></head>
      <body>{children}</body>
    </html>
  );
}
