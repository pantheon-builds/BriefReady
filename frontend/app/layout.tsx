import type { Metadata, Viewport } from 'next';
import { Geist, Instrument_Serif } from 'next/font/google';
import './globals.css';

const geist = Geist({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-geist',
  display: 'swap',
});

const instrumentSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-instrument-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://briefready-wheat-nine.vercel.app'),
  title: 'BriefReady — Verified Project Briefs',
  openGraph: {
    title: 'BriefReady — Verified Project Briefs',
    description: 'Turn messy client conversations into evidence-backed project briefs.',
    type: 'website',
  },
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
      className={`${geist.variable} ${instrumentSerif.variable}`}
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
