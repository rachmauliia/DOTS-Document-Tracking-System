import path from 'node:path';

/*
 * Header keamanan statis untuk SEMUA respons (halaman, API, file statis).
 * Content-Security-Policy dibuat per-request (pakai nonce) di src/middleware.ts.
 *
 * Catatan Permissions-Policy: camera=(self) SENGAJA diizinkan untuk origin sendiri karena
 * DOTS memakai kamera untuk scan QR, foto bukti, dan scan wajah. Jika diset camera=()
 * seperti saran umum, fitur kamera akan mati total.
 */
const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: [
      'camera=(self)', 'microphone=()', 'geolocation=()', 'payment=()', 'usb=()', 'serial=()',
      'magnetometer=()', 'gyroscope=()', 'accelerometer=()', 'midi=()',
      'display-capture=()', 'browsing-topics=()', 'bluetooth=()', 'hid=()', 'xr-spatial-tracking=()',
      'idle-detection=()', 'screen-wake-lock=()', 'fullscreen=(self)', 'autoplay=(self)',
    ].join(', '),
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
];

const nextConfig = {
  outputFileTracingRoot: path.join(process.cwd()),
  reactStrictMode: true,
  poweredByHeader: false, // sembunyikan "X-Powered-By: Next.js"
  productionBrowserSourceMaps: false,
  serverExternalPackages: ['pg', 'bcryptjs'],
  // Telegram linking codes / OTPs must never be written to logs by fetch caching.
  logging: { fetches: { fullUrl: false } },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // API responses: private data, never cached; JSON only, so the strictest possible CSP.
      // (Page CSP is per-request in src/middleware.ts, which does NOT set CSP on /api -> no conflict.)
      { source: '/api/:path*', headers: [
        { key: 'Cache-Control', value: 'no-store, max-age=0' },
        { key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" },
      ] },
      // File model & wasm deteksi wajah boleh di-cache lama.
      { source: '/mediapipe/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }] },
      { source: '/models/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }] },
    ];
  },
};
export default nextConfig;
