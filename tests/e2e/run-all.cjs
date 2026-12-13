// Uji E2E lengkap. Pakai: BASE_URL=http://localhost:3000 node tests/e2e/run-all.cjs [suite ...]
// Butuh database berisi data seed (npm run db:setup) dan SHOW_DEMO_LOGIN=true untuk akun demo.
const { chromium, t, results } = require('./lib.cjs');
const SUITES = { login: require('./login.cjs'), notif: require('./notif.cjs'), handover: require('./handover.cjs'), scanner: require('./scanner.cjs'), camera: require('./camera.cjs'), charts: require('./charts.cjs'), master: require('./master.cjs'), ui4: require('./ui4.cjs'), final5: require('./final5.cjs'), crawl: require('./crawl.cjs') };
(async () => {
  const pick = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SUITES);
  const br = await chromium.launch(); const bag = [];
  // Batas login 20×/10 menit per IP: tiap konteks uji diberi IP berbeda (lokal saja; di Vercel header ini
  // ditimpa edge Vercel sehingga tidak bisa dipalsukan klien).
  let ipN = 1; const nc = br.newContext.bind(br);
  br.newContext = (o = {}) => nc({ ...o, extraHTTPHeaders: { ...(o.extraHTTPHeaders || {}), 'x-real-ip': '10.9.0.' + (ipN++ % 250) } });
  for (const k of pick) { try { await SUITES[k](br, bag); } catch (e) { t(false, `suite ${k} berhenti: ${e.message.split('\n')[0]}`); } }
  await br.close();
  console.log('\n# Konsol selama semua uji: ' + (bag.length ? bag.length + ' masalah\n' + bag.join('\n') : '0 error/warning'));
  const bad = results.filter(r => !r.ok);
  console.log(`\nHASIL: ${results.length - bad.length}/${results.length} PASS` + (bad.length ? `, ${bad.length} FAIL:\n- ` + bad.map(r => r.msg).join('\n- ') : ''));
  process.exit(bad.length || bag.length ? 1 : 0);
})();
