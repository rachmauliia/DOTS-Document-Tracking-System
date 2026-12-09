// Menyalin file WebAssembly MediaPipe ke public/mediapipe agar di-host sendiri
// (tanpa CDN pihak ketiga, sehingga CSP tetap ketat). Dijalankan otomatis saat install/build.
import fs from 'node:fs';
import path from 'node:path';

const src = path.join(process.cwd(), 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const dst = path.join(process.cwd(), 'public', 'mediapipe');
const files = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];
if (!fs.existsSync(src)) { console.warn('[copy-mediapipe] @mediapipe/tasks-vision belum terpasang, dilewati.'); process.exit(0); }
fs.mkdirSync(dst, { recursive: true });
for (const f of files) fs.copyFileSync(path.join(src, f), path.join(dst, f));
console.log('[copy-mediapipe] disalin ke public/mediapipe:', files.join(', '));
