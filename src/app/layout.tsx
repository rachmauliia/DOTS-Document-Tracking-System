import type { Metadata } from 'next';
import { headers } from 'next/headers';
import './globals.css';

export const metadata: Metadata = {
  title: 'DOTS – Digitalisasi Pelacakan Dokumen Secara Sistematis',
  robots: { index: false, follow: false }, // aplikasi internal: jangan diindeks mesin pencari
};

const themeInit = `try{document.documentElement.dataset.theme=localStorage.getItem('dots_theme')||'light'}catch(e){document.documentElement.dataset.theme='light'}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // nonce dari middleware: skrip inline hanya boleh jalan bila membawa nonce yang sama dengan CSP
  const nonce = (await headers()).get('x-nonce') || undefined;
  return (
    <html lang="id" suppressHydrationWarning>
      <head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeInit }} /></head>
      <body>{children}</body>
    </html>
  );
}
