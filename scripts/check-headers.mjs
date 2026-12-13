#!/usr/bin/env node
/**
 * Audit HTTP security headers sebuah URL dengan kriteria yang sama seperti securityheaders.com:
 * 6 header wajib (HSTS, CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy)
 * + peringatan untuk CSP yang terlalu longgar. Dipakai SETELAH deploy:
 *   npm run check:headers -- https://domain-anda.vercel.app
 * Mengikuti redirect dan memeriksa setiap hop (mis. / → /login). Tanpa dependensi tambahan (Node 18+ fetch).
 */
const base = process.argv[2];
if (!base) { console.error('Pakai: npm run check:headers -- https://domain-anda'); process.exit(2); }
const paths = process.argv.slice(3).length ? process.argv.slice(3) : ['/', '/login', '/api/state'];
const REQ = ['strict-transport-security', 'content-security-policy', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'permissions-policy'];
let fail = 0;

function grade(h, url) {
  const miss = REQ.filter(k => !h.get(k)), warn = [];
  const https = url.startsWith('https:');
  if (!https) warn.push('bukan HTTPS: HSTS diabaikan browser (uji di URL production https://)');
  const hsts = h.get('strict-transport-security') || '', age = +(hsts.match(/max-age=(\d+)/) || [])[1] || 0;
  if (hsts && age < 31536000) warn.push('HSTS max-age < 1 tahun');
  const csp = h.get('content-security-policy') || '';
  const script = (csp.match(/script-src([^;]*)/) || [])[1] || (csp.match(/default-src([^;]*)/) || [])[1] || '';
  if (/'unsafe-eval'/.test(script)) warn.push("CSP script-src memuat 'unsafe-eval'");
  if (/'unsafe-inline'/.test(script) && !/'nonce-|'strict-dynamic'/.test(script)) warn.push("CSP script-src memuat 'unsafe-inline' tanpa nonce");
  if (/(^|\s)(\*|https:|http:)(\s|$)/.test(script)) warn.push('CSP script-src memakai wildcard/skema');
  if (csp && !/frame-ancestors/.test(csp) && !h.get('x-frame-options')) warn.push('tidak ada perlindungan framing');
  if (h.get('x-powered-by')) warn.push('X-Powered-By terekspos: ' + h.get('x-powered-by'));
  const g = miss.length === 0 ? (warn.length ? 'A' : 'A+') : miss.length === 1 ? 'B' : miss.length === 2 ? 'C' : miss.length <= 4 ? 'D' : 'F';
  return { g, miss, warn };
}

for (const p of paths) {
  let url = new URL(p, base).toString();
  for (let hop = 0; hop < 5; hop++) {
    const r = await fetch(url, { redirect: 'manual' });
    const { g, miss, warn } = grade(r.headers, url);
    console.log(`\n${r.status} ${url}\n  Perkiraan grade: ${g}`);
    for (const k of REQ) console.log(`  ${r.headers.get(k) ? '✔' : '✘'} ${k}${r.headers.get(k) ? ': ' + r.headers.get(k).slice(0, 90) + (r.headers.get(k).length > 90 ? '…' : '') : ''}`);
    warn.forEach(w => console.log('  ⚠ ' + w));
    if (miss.length) fail++;
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) url = new URL(loc, url).toString(); else break;
  }
}
console.log(fail ? `\n✘ ${fail} respons belum lengkap headernya.` : '\n✔ Semua respons memuat 6 header wajib securityheaders.com.');
console.log('Konfirmasi akhir tetap di https://securityheaders.com (centang "Hide results" bila perlu).');
process.exit(fail ? 1 : 0);
