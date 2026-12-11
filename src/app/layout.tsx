import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/instrument-sans/wght.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/playfair-display/latin-600.css';
import '@fontsource/nunito/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Seraphon — Music, tuned to you',
  description: 'Discover and play music, live radio and your local collection with an adaptive interface.',
  applicationName: 'Seraphon',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/mark.svg' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#101018',
};

const audioOrigins = [
  'https://api.audius.co', 'https://api.jamendo.com', 'https://archive.org', 'https://de1.api.radio-browser.info',
];

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en">
    <head>
      {audioOrigins.map(origin => <link key={'dns-' + origin} rel="dns-prefetch" href={origin}/>)}
      {audioOrigins.map(origin => <link key={'connect-' + origin} rel="preconnect" href={origin} crossOrigin="anonymous"/>)}
    </head>
    <body>{children}</body>
  </html>;
}
