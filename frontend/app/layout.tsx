import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';

// Same font families, locally bundled to keep builds independent of Google Fonts availability.
const inter = localFont({
  src: './fonts/inter-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
});
const instrumentSerif = localFont({
  src: [
    { path: './fonts/instrument-serif-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './fonts/instrument-serif-latin-400-italic.woff2', weight: '400', style: 'italic' },
  ],
  variable: '--font-instrument-serif',
  display: 'swap',
});
const jetbrainsMono = localFont({
  src: './fonts/jetbrains-mono-latin-wght-normal.woff2',
  weight: '100 800',
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://briefready-wheat-nine.vercel.app'),
  title: 'BriefReady — Verified Project Briefs',
  openGraph: { title: 'BriefReady — Verified Project Briefs', description: 'Turn messy client conversations into evidence-backed project briefs.', type: 'website' },
  twitter: { card: 'summary_large_image' },
  description:
    'Turn messy client conversations into exact-quote verified project briefs, deliverables checklists, and prioritized client questions. Zero login, stateless.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('briefready_theme');var d=s==='dark';document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${instrumentSerif.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        data-stage="entry"
        className="min-h-screen flex flex-col antialiased selection:bg-[var(--confirmed-wash)] selection:text-[var(--ink)]"
      >
        {children}
      </body>
    </html>
  );
}
