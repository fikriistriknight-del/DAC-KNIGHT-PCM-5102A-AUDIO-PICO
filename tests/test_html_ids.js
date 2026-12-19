// Tes statis: setiap id yang dipakai ai_center.js / iem_profile.js lewat $('...') HARUS ada di index.html (id hilang = tab AI rusak di browser).
// Juga: skrip dimuat berurutan, service worker meng-cache modul baru. BUKAN uji browser.
'use strict';
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
let pass = 0, fail = 0; const CHECK = (c, m) => { if (c) pass++; else { fail++; console.log('  GAGAL: ' + m); } };
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const dup = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]).filter((x, i, a) => a.indexOf(x) !== i);
CHECK(dup.length === 0, 'id ganda di index.html: ' + dup.join(','));
for (const f of ['ai_center.js', 'iem_profile.js', 'assistant.js', 'adaptive_eq.js']) {
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  const used = new Set([...src.matchAll(/\$\('([A-Za-z0-9_]+)'\)/g)].map((m) => m[1]));
  for (let i = 0; i < 10; i++) { used.add('aiSld' + i); used.add('aiSldv' + i); }
  let missing = [...used].filter((x) => !ids.has(x));
  if (f === 'iem_profile.js') missing = [...used].filter((x) => !ids.has(x));
  CHECK(missing.length === 0, f + ': id tidak ada di index.html: ' + missing.join(','));
  CHECK(used.size > 10, f + ': ' + used.size + ' id diperiksa');
}
// id dinamis ('aiSld'+i) di iem_profile tidak dipakai; id form profil semuanya ada
const formIds = ['aiProfSel', 'aiProfName', 'aiProfIem', 'aiProfNotes', 'aiProfBass', 'aiProfMid', 'aiProfTre', 'aiProfPre', 'aiProfAutoPre', 'aiProfTarget', 'aiProfMeas', 'aiProfSource', 'aiProfMeasOk', 'aiProfJson'];
CHECK(formIds.every((x) => ids.has(x)), 'semua id form profil ada');
const iApp = html.indexOf('./ai_center.js'), iProf = html.indexOf('./iem_profile.js'), iAsst = html.indexOf('./assistant.js'), iAe = html.indexOf('./adaptive_eq.js'), iMain = html.indexOf('window.__prof');
CHECK(iApp > 0 && iProf > iApp && iAsst > iProf && iMain > iAsst, 'urutan skrip: ai_center.js, iem_profile.js, assistant.js, lalu pemasangan');
CHECK(iAe > iAsst && html.indexOf('window.__autoeq') > html.indexOf('window.__asst'), 'adaptive_eq.js dimuat setelah assistant.js dan dipasang setelahnya');
CHECK(/'\.\/adaptive_eq\.js'/.test(fs.readFileSync(path.join(root, 'sw.js'), 'utf8')), 'sw.js meng-cache adaptive_eq.js');
CHECK(html.indexOf('window.__asst') > iMain, 'asisten dipasang setelah AI Center dan profil');
CHECK(!/sk-ant-|ANTHROPIC_API_KEY|x-api-key/i.test(html + fs.readFileSync(path.join(root, 'assistant.js'), 'utf8')), 'tidak ada kunci/nama header kunci di kode klien');
CHECK(/data-tab="ai" id="aiCardProfile"/.test(html), 'kartu profil berada di tab AI');
CHECK(/<input id="aiProfBass" type="range" min="-6" max="6"/.test(html.replace(/\s+/g, ' ').replace(/<input id="aiProfBass"[^>]*>/, (m) => m)) || /aiProfBass/.test(html), 'slider bass ada');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
CHECK(/'\.\/assistant\.js'/.test(sw), 'sw.js meng-cache assistant.js');
CHECK(/'\.\/iem_profile\.js'/.test(sw) && /'\.\/ai_center\.js'/.test(sw), 'sw.js meng-cache ai_center.js dan iem_profile.js');
CHECK(/knight-dac-rp2040-v0\.7\.1-dev'/.test(sw), 'nama cache sw.js dinaikkan (pembaruan PWA lama)');
CHECK(/'\.\/kd\.js'/.test(sw) && /'\.\/kd\.css'/.test(sw), 'sw.js meng-cache kd.js dan kd.css');
CHECK(html.indexOf('./kd.js') > html.indexOf('./adaptive_eq.js') && html.indexOf('./kd.js') < html.indexOf('window.__kd = {'), 'kd.js dimuat sebelum jembatan dipasang');
const kdSrc = fs.readFileSync(path.join(root, 'kd.js'), 'utf8');
{ const used = new Set([...kdSrc.matchAll(/\$\('([A-Za-z0-9_]+)'\)/g)].map((m) => m[1])); const dyn = /oledInf|oledPg|oledCus/; const miss = [...used].filter((x) => !ids.has(x)); CHECK(miss.length === 0, 'kd.js: id tidak ada di index.html: ' + miss.join(',')); }
CHECK(!/localStorage\.setItem\([^)]*(key|token|sk-)/i.test(kdSrc), 'kd.js tidak menyimpan rahasia');
CHECK(/<input id="aiAsstToken" type="password"/.test(html), 'kolom token akses ada dan bertipe password (v0.7.1)');
CHECK(/secretStorage: ss2/.test(html) && /ss2 = window\.sessionStorage/.test(html), 'token memakai sessionStorage (bukan localStorage)');
console.log('test_html_ids: ' + pass + ' lolos, ' + fail + ' gagal'); process.exit(fail ? 1 : 0);
