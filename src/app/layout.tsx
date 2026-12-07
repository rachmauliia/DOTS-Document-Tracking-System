import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'DOTS – Digitalisasi Pelacakan Dokumen Secara Sistematis' };

const themeInit = `try{document.documentElement.dataset.theme=localStorage.getItem('dots_theme')||'light'}catch(e){document.documentElement.dataset.theme='light'}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeInit }} /></head>
      <body>{children}</body>
    </html>
  );
}
