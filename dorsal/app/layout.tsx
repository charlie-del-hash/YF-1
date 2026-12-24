import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { copy } from '@/lib/copy/es-ES';
import { ServiceWorker } from '@/features/pwa/service-worker';
import './globals.css';

/* Two families, clearly distinct in width and personality. Barlow Condensed is
   bib and jersey lettering and is only ever used on numerals, times, paces and
   single words — never on a sentence. Archivo does the talking.

   Both live in assets/fonts, so nothing asks Google for them: not at runtime,
   which would be one more third party touching a user's IP address (05-RGPD
   §1), and not at build time either. It used to at build time, and Google now
   and then answers with a link Next cannot read: the build dies, and with it
   whatever was being deployed.

   Each has a second file for the letters Spanish does not use and people's
   names do — Ștefan, Łukasz — which a phone only fetches if it meets one.
   Options are spelled out because next/font reads them without running this. */
const display = localFont({
  src: [
    { path: '../assets/fonts/BarlowCondensed-600-latin.woff2', weight: '600' },
    { path: '../assets/fonts/BarlowCondensed-700-latin.woff2', weight: '700' },
    { path: '../assets/fonts/BarlowCondensed-800-latin.woff2', weight: '800' },
  ],
  variable: '--font-barlow-condensed',
  display: 'swap',
});
const displayExt = localFont({
  src: [
    { path: '../assets/fonts/BarlowCondensed-600-latin-ext.woff2', weight: '600' },
    { path: '../assets/fonts/BarlowCondensed-700-latin-ext.woff2', weight: '700' },
    { path: '../assets/fonts/BarlowCondensed-800-latin-ext.woff2', weight: '800' },
  ],
  variable: '--font-barlow-condensed-ext',
  display: 'swap',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
  adjustFontFallback: false,
  preload: false,
});

const body = localFont({
  src: [
    { path: '../assets/fonts/Archivo-400-latin.woff2', weight: '400' },
    { path: '../assets/fonts/Archivo-500-latin.woff2', weight: '500' },
    { path: '../assets/fonts/Archivo-600-latin.woff2', weight: '600' },
  ],
  variable: '--font-archivo',
  display: 'swap',
});
const bodyExt = localFont({
  src: [
    { path: '../assets/fonts/Archivo-400-latin-ext.woff2', weight: '400' },
    { path: '../assets/fonts/Archivo-500-latin-ext.woff2', weight: '500' },
    { path: '../assets/fonts/Archivo-600-latin-ext.woff2', weight: '600' },
  ],
  variable: '--font-archivo-ext',
  display: 'swap',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
  adjustFontFallback: false,
  preload: false,
});

const fonts = [display, displayExt, body, bodyExt].map((font) => font.variable).join(' ');

export const metadata: Metadata = {
  title: { default: copy.app.name, template: `%s · ${copy.app.name}` },
  description: copy.app.tagline,
  applicationName: copy.app.name,
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
  manifest: '/manifest.webmanifest',
  // iOS ignores the manifest for both of these, so they are declared twice on
  // purpose: once for every other browser, once for Safari.
  appleWebApp: { capable: true, title: copy.app.name, statusBarStyle: 'default' },
  icons: { apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0e5c8c',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={copy.app.lang} className={fonts}>
      <body className="min-h-dvh antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-linea focus:px-3 focus:py-2"
        >
          {copy.app.skipToContent}
        </a>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
