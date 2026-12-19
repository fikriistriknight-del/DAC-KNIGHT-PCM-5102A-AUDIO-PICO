// Tes Fase 7: backend Cloud AI dengan upstream TIRUAN (server HTTP lokal). BUKAN uji dengan API Anthropic nyata.
'use strict';
const http = require('http');
const B = require('../backend/server.js');
let pass = 0, fail = 0, finished = false; const CHECK = (c, m) => { if (c) pass++; else { fail++; console.log('  GAGAL: ' + m); } };
process.on('exit', () => { if (!finished) { console.log('  GAGAL: tes berhenti sebelum selesai'); process.exitCode = 1; } });
const SECRET = 'sk-ant-RAHASIA-12345';
const TOKEN = 'tok-akses-RAHASIA-67890-abcdef';   // v0.7.1: ACCESS_TOKEN
const { spawnSync } = require('child_process');
const goodCtx = { sr: 48000, bitPerfect: false, eq: new Array(10).fill(0), ana: null, pref: null, maxAbs: 30, maxBoost: 30 };
const goodReq = { v: 1, instruction: 'bass lebih dalam', context: goodCtx };

// request(body|raw, opts) -> {code, json, headers}
const call = (port, method, path, body, headers) => new Promise((resolve) => {
  const raw = body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body));
  const r = http.request({ host: '127.0.0.1', port, method, path, headers: Object.assign(raw !== undefined ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(raw) } : {}, headers || {}) }, (res) => {
    let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(d); } catch (e) {} resolve({ code: res.statusCode, json: j, text: d, headers: res.headers }); });
  });
  r.on('error', (e) => resolve({ code: 0, err: e.message })); if (raw !== undefined) r.write(raw); r.end();
});
const listen = (srv) => new Promise((res) => srv.listen(0, '127.0.0.1', () => res(srv.address().port)));

(async () => {
  // ---- validator murni ----
  CHECK(B.validateRequest(goodReq) === null, 'permintaan valid');
  const badReqs = [null, [], { v: 2, instruction: 'x', context: goodCtx }, { v: 1, instruction: '', context: goodCtx }, { v: 1, instruction: 'x'.repeat(301), context: goodCtx },
    { v: 1, instruction: 'x', context: goodCtx, audio: 'AAAA' }, { v: 1, instruction: 'x', context: Object.assign({}, goodCtx, { name: 'x' }) },
    { v: 1, instruction: 'x', context: Object.assign({}, goodCtx, { eq: [1, 2] }) }, { v: 1, instruction: 'x', context: Object.assign({}, goodCtx, { eq: new Array(10).fill(999) }) },
    { v: 1, instruction: 'x', context: Object.assign({}, goodCtx, { sr: 12345 }) }, { v: 1, instruction: 'x', context: Object.assign({}, goodCtx, { bitPerfect: 'ya' }) },
    { v: 1, instruction: 'x', context: Object.assign({}, goodCtx, { ana: { rmsDb: 0, peakDb: 0, bassPct: 0, midPct: 0, treblePct: 0, corr: 0, clip: false, rawAudio: [1] } }) },
    { v: 1, instruction: 'x', context: Object.assign({}, goodCtx, { pref: { bass: 99, mid: 0, treble: 0 } }) }, { v: 1, instruction: 'x', context: Object.assign({}, goodCtx, { maxAbs: 500 }) }];
  badReqs.forEach((b, i) => CHECK(B.validateRequest(b) !== null, 'permintaan buruk #' + i + ' ditolak'));
  const okRec = { intent: 'eq_proposal', gains: [10, 0, 0, 0, 0, 0, 0, 0, 0, -10], explanation: 'ok' };
  CHECK(B.validateRecommendation(okRec, 30, 30) === null, 'rekomendasi valid');
  CHECK(B.validateRecommendation(Object.assign({}, okRec, { cmd: 'EQ 12' }), 30, 30) !== null, 'kunci tak dikenal ditolak');
  CHECK(B.validateRecommendation(Object.assign({}, okRec, { gains: [31, 0, 0, 0, 0, 0, 0, 0, 0, 0] }), 30, 30) !== null, 'di luar batas ditolak');
  CHECK(B.validateRecommendation(Object.assign({}, okRec, { gains: [20, 0, 0, 0, 0, 0, 0, 0, 0, 0] }), 30, 10) !== null, 'boost melebihi maxBoost ditolak');
  CHECK(B.extractJson({ content: [{ type: 'text', text: 'Berikut: ```json\n{"a":1}\n```' }] }).a === 1, 'extractJson dari markdown');
  CHECK(B.extractJson({ content: [] }) === null && B.extractJson(null) === null && B.extractJson({ content: [{ type: 'text', text: '{rusak' }] }) === null, 'extractJson gagal aman');

  // ---- upstream tiruan ----
  let upMode = 'ok', upSeen = [];
  const upstream = http.createServer((req, res) => {
    let d = ''; req.on('data', (c) => { d += c; }); req.on('end', () => {
      upSeen.push({ headers: req.headers, body: d });
      if (upMode === 'hang') return;                                        // tidak pernah menjawab
      if (upMode === '500') { res.writeHead(500); return res.end('{}'); }
      if (upMode === 'notjson') { res.writeHead(200); return res.end('<html>'); }
      const rec = upMode === 'overlimit' ? { intent: 'eq_proposal', gains: [99, 0, 0, 0, 0, 0, 0, 0, 0, 0], explanation: 'x' }
        : upMode === 'extra' ? { intent: 'eq_proposal', gains: new Array(10).fill(0), explanation: 'x', shell: 'rm -rf /' }
        : upMode === 'injection' ? { intent: 'run', gains: null, explanation: 'x' }
        : upMode === 'explain' ? { intent: 'explain_only', gains: null, explanation: 'Penjelasan.' } : okRec;
      const text = upMode === 'prose' ? 'Tentu! {"intent":"explain_only","gains":null,"explanation":"dengan teks sekitar"} semoga membantu' : JSON.stringify(rec);
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ content: [{ type: 'text', text }] }));
    });
  });
  const upPort = await listen(upstream);
  const logs = []; const mk = (o) => B.createServer(Object.assign(B.cfgFromEnv({}), { apiKey: SECRET, accessToken: TOKEN, upstream: 'http://127.0.0.1:' + upPort + '/v1/messages', allowedOrigin: 'https://pwa.example', timeoutMs: 400, rateLimit: 1000 }, o || {}), { log: (m) => logs.push(m) });
  const srv = mk(); const port = await listen(srv);
  const OR = { origin: 'https://pwa.example', authorization: 'Bearer ' + TOKEN };
  const OO = { origin: 'https://pwa.example' };   // tanpa token

  let r = await call(port, 'GET', '/health', undefined, OR);
  CHECK(r.code === 200 && r.json.service === 'knight-dac-cloud-ai' && r.json.keyConfigured === true, 'health ok'); CHECK(!r.text.includes(SECRET), 'health tidak membocorkan kunci');
  CHECK(r.headers['access-control-allow-origin'] === 'https://pwa.example', 'CORS hanya untuk origin yang diizinkan');
  r = await call(port, 'GET', '/health', undefined, { origin: 'https://jahat.example' }); CHECK(r.code === 403 && !r.headers['access-control-allow-origin'], 'origin asing ditolak');
  r = await call(port, 'GET', '/lain', undefined, OR); CHECK(r.code === 404, '404');

  r = await call(port, 'POST', '/v1/recommend', goodReq, OR);
  CHECK(r.code === 200 && r.json.ok && r.json.intent === 'eq_proposal' && r.json.gains.length === 10, 'rekomendasi sukses');
  CHECK(!r.text.includes(SECRET), 'respons tidak memuat kunci'); CHECK(Object.keys(r.json).sort().join() === 'explanation,gains,intent,ok,v', 'respons hanya field terstruktur');
  CHECK(upSeen[0].headers['x-api-key'] === SECRET && !upSeen[0].body.includes(SECRET), 'kunci dikirim hanya sebagai header ke upstream, bukan di body');
  CHECK(upSeen[0].body.includes('maxAbs') && !/"name"|notes/.test(upSeen[0].body), 'upstream menerima konteks minimum');
  CHECK(JSON.parse(upSeen[0].body).messages[0].content.includes('INSTRUKSI PENGGUNA (data)'), 'instruksi pengguna dibungkus sebagai DATA');
  upMode = 'explain'; r = await call(port, 'POST', '/v1/recommend', goodReq, OR); CHECK(r.code === 200 && r.json.gains === null && r.json.intent === 'explain_only', 'explain_only: gains null');
  upMode = 'prose'; r = await call(port, 'POST', '/v1/recommend', goodReq, OR); CHECK(r.code === 200 && r.json.intent === 'explain_only', 'JSON di antara teks tetap diekstrak');
  for (const [m, why] of [['overlimit', 'melewati batas'], ['extra', 'kunci tak dikenal'], ['injection', 'intent asing']]) { upMode = m; r = await call(port, 'POST', '/v1/recommend', goodReq, OR); CHECK(r.code === 502 && r.json.error === 'keluaran_model_tidak_valid' && !r.json.gains, 'model ' + why + ': 502 tanpa gains'); }
  upMode = '500'; r = await call(port, 'POST', '/v1/recommend', goodReq, OR); CHECK(r.code === 502 && r.json.error === 'upstream_gagal', 'upstream 500 -> 502'); CHECK(!r.text.includes(SECRET), 'galat tidak membocorkan kunci');
  upMode = 'notjson'; r = await call(port, 'POST', '/v1/recommend', goodReq, OR); CHECK(r.code === 502, 'upstream bukan JSON -> 502');
  upMode = 'hang'; r = await call(port, 'POST', '/v1/recommend', goodReq, OR); CHECK(r.code === 504 && r.json.error === 'upstream_timeout', 'upstream menggantung -> 504 (timeout)');
  upMode = 'ok';
  r = await call(port, 'POST', '/v1/recommend', '{rusak', OR); CHECK(r.code === 400 && r.json.error === 'json', 'JSON rusak -> 400');
  r = await call(port, 'POST', '/v1/recommend', Object.assign({}, goodReq, { audio: 'AAAA' }), OR); CHECK(r.code === 400 && r.json.detail === 'field_tak_dikenal', 'field audio ditolak (tidak ada audio mentah)');
  r = await call(port, 'POST', '/v1/recommend', { v: 1, instruction: 'x'.repeat(9000), context: goodCtx }, OR); CHECK(r.code === 413 || r.code === 0, 'badan terlalu besar -> 413/putus');
  r = await call(port, 'POST', '/v1/recommend', goodReq, { origin: 'https://jahat.example' }); CHECK(r.code === 403, 'POST dari origin asing ditolak');
  r = await call(port, 'OPTIONS', '/v1/recommend', undefined, OR); CHECK(r.code === 204, 'preflight');
  CHECK(!logs.join('\n').includes(SECRET), 'log tidak memuat kunci');

  // ---- tanpa kunci / pembatas laju ----
  const s2 = mk({ apiKey: '' }); const p2 = await listen(s2);
  r = await call(p2, 'POST', '/v1/recommend', goodReq, OR); CHECK(r.code === 503 && r.json.error === 'kunci_api_belum_dipasang', 'tanpa kunci -> 503');
  r = await call(p2, 'GET', '/health', undefined, OR); CHECK(r.json.keyConfigured === false, 'health melaporkan kunci belum dipasang');
  const s3 = mk({ rateLimit: 3 }); const p3 = await listen(s3); let last = 0;
  for (let i = 0; i < 5; i++) last = (await call(p3, 'POST', '/v1/recommend', goodReq, OR)).code; CHECK(last === 429, 'pembatas laju -> 429');
  const s4 = mk({ allowedOrigin: '' }); const p4 = await listen(s4); r = await call(p4, 'GET', '/health', undefined, OR); CHECK(r.code === 403, 'ALLOWED_ORIGIN kosong: semua origin browser ditolak');
  r = await call(p4, 'GET', '/health'); CHECK(r.code === 200, 'klien tanpa Origin (curl) tetap boleh cek health');
  // backend tidak berisi kunci di source
  const src = require('fs').readFileSync(__dirname + '/../backend/server.js', 'utf8'); CHECK(!/sk-ant-[A-Za-z0-9]/.test(src), 'source backend tanpa kunci');

  // ================= v0.7.1: token akses wajib (poin 8) =================
  CHECK(B.tokenOk('abc', 'Bearer abc') && B.tokenOk('abc', 'bearer abc') && B.tokenOk('abc', 'BEARER   abc'), 'tokenOk: skema Bearer tidak peka huruf besar/kecil');
  CHECK(!B.tokenOk('abc', 'Bearer abd') && !B.tokenOk('abc', 'Bearer abcd') && !B.tokenOk('abc', 'Bearer ab') && !B.tokenOk('abc', 'abc') && !B.tokenOk('abc', 'Basic abc') && !B.tokenOk('abc', 'Bearer') && !B.tokenOk('abc', 'Bearer ') && !B.tokenOk('abc', '') && !B.tokenOk('abc', undefined) && !B.tokenOk('abc', 'Bearer abc extra'),
        'tokenOk: salah/berbeda panjang/tanpa skema/skema lain/kosong ditolak');
  CHECK(!B.tokenOk('', 'Bearer ') && !B.tokenOk('', 'Bearer x') && !B.tokenOk(undefined, 'Bearer x'), 'tokenOk: token server kosong TIDAK PERNAH cocok (gagal-tertutup)');
  const upBefore = upSeen.length;
  r = await call(port, 'POST', '/v1/recommend', goodReq, OO);
  CHECK(r.code === 401 && r.json.error === 'token_salah_atau_tidak_ada' && r.headers['www-authenticate'] === 'Bearer', 'tanpa token -> 401 (+ WWW-Authenticate)');
  r = await call(port, 'POST', '/v1/recommend', goodReq, { origin: 'https://pwa.example', authorization: 'Bearer salah-salah-salah' }); CHECK(r.code === 401, 'token salah -> 401');
  r = await call(port, 'POST', '/v1/recommend', goodReq, { origin: 'https://pwa.example', authorization: 'Bearer ' + TOKEN + 'x' }); CHECK(r.code === 401, 'token kelebihan satu karakter -> 401');
  r = await call(port, 'POST', '/v1/recommend', goodReq, { origin: 'https://pwa.example', authorization: TOKEN }); CHECK(r.code === 401, 'token tanpa skema Bearer -> 401');
  r = await call(port, 'POST', '/v1/recommend', goodReq, { origin: 'https://pwa.example', authorization: 'Basic ' + TOKEN }); CHECK(r.code === 401, 'skema Basic -> 401');
  CHECK(upSeen.length === upBefore, 'permintaan tanpa/salah token TIDAK sampai ke upstream (tidak ada biaya API)');
  CHECK(!r.text.includes(TOKEN) && !r.text.includes(SECRET), '401 tidak membocorkan token/kunci');
  r = await call(port, 'POST', '/v1/recommend', goodReq); CHECK(r.code === 401, 'klien non-browser (tanpa Origin) tanpa token -> 401: Origin saja tidak melindungi');
  r = await call(port, 'POST', '/v1/recommend', goodReq, { authorization: 'Bearer ' + TOKEN }); CHECK(r.code === 200 && r.json.ok, 'klien non-browser dengan token benar -> 200');
  r = await call(port, 'POST', '/v1/recommend', goodReq, { origin: 'https://pwa.example', authorization: 'bearer ' + TOKEN }); CHECK(r.code === 200, 'skema "bearer" huruf kecil diterima');
  r = await call(port, 'POST', '/v1/recommend', goodReq, { origin: 'https://jahat.example', authorization: 'Bearer ' + TOKEN }); CHECK(r.code === 403, 'token benar dari origin asing tetap 403 (kedua lapis berlaku)');
  r = await call(port, 'OPTIONS', '/v1/recommend', undefined, OO); CHECK(r.code === 204 && /authorization/.test(r.headers['access-control-allow-headers']), 'preflight mengizinkan header Authorization (tanpa token)');
  r = await call(port, 'GET', '/health', undefined, OO); CHECK(r.code === 200, '/health tetap terbuka tanpa token (dipakai tombol PERIKSA KONEKSI)');
  { const s5 = mk({ accessToken: '' }); const p5 = await listen(s5);                          // server tanpa token terkonfigurasi
    r = await call(p5, 'POST', '/v1/recommend', goodReq, OR); CHECK(r.code === 503 && r.json.error === 'token_akses_belum_dipasang', 'server tanpa ACCESS_TOKEN: 503 (gagal-tertutup, tidak pernah terbuka)');
    r = await call(p5, 'POST', '/v1/recommend', goodReq, { origin: 'https://pwa.example', authorization: 'Bearer ' }); CHECK(r.code === 503, 'server tanpa ACCESS_TOKEN: header Bearer kosong juga tidak membuka akses');
    s5.close(); }
  { const s6 = mk({ rateLimit: 3 }); const p6 = await listen(s6); let c = [];                   // tebak-token dibatasi laju (batas laju dihitung SEBELUM token)
    for (let i = 0; i < 6; i++) c.push((await call(p6, 'POST', '/v1/recommend', goodReq, { origin: 'https://pwa.example', authorization: 'Bearer tebakan' + i })).code);
    CHECK(c.slice(0, 3).every((x) => x === 401) && c.slice(3).every((x) => x === 429), 'tebak token: 3x 401 lalu 429 (brute force dibatasi)'); s6.close(); }
  { const env = B.cfgFromEnv({ ACCESS_TOKEN: 'abc', TRUST_PROXY: '2', MAX_TRACKED_IPS: '50', RATE_SWEEP_MS: '1000' });
    CHECK(env.accessToken === 'abc' && env.trustProxyHops === 2 && env.maxTrackedIps === 50 && env.sweepMs === 1000, 'cfgFromEnv membaca ACCESS_TOKEN/TRUST_PROXY/MAX_TRACKED_IPS/RATE_SWEEP_MS');
    const d = B.cfgFromEnv({}); CHECK(d.accessToken === '' && d.trustProxyHops === 0 && d.maxTrackedIps === 10000 && d.sweepMs === 30000, 'default: tanpa token, proxy TIDAK dipercaya, 10000 IP, sweep 30 dtk'); }
  { const o = spawnSync(process.execPath, [__dirname + '/../backend/server.js'], { env: { PATH: process.env.PATH, PORT: '0' }, encoding: 'utf8', timeout: 5000 });
    CHECK(o.status === 1 && /ACCESS_TOKEN/.test(o.stderr), 'start tanpa ACCESS_TOKEN: proses keluar kode 1 dengan pesan jelas'); }

  // ================= v0.7.1: rate limit di belakang proxy (poin 7) =================
  CHECK([['', 0], [undefined, 0], ['0', 0], ['false', 0], ['off', 0], ['true', 1], ['1', 1], ['2', 2], ['10', 10], ['11', 0], ['-1', 0], ['abc', 0], ['1.5', 0]].every(([v, e]) => B.parseTrustProxy(v) === e), 'parseTrustProxy: nilai tak dikenal = TIDAK percaya header');
  { const mkReq = (xff, ip) => ({ socket: { remoteAddress: ip || '10.0.0.9' }, headers: xff === undefined ? {} : { 'x-forwarded-for': xff } });
    const off = { trustProxyHops: 0 }, on1 = { trustProxyHops: 1 }, on2 = { trustProxyHops: 2 };
    CHECK(B.clientIp(mkReq('1.2.3.4'), off) === '10.0.0.9', 'TRUST_PROXY mati: X-Forwarded-For DIABAIKAN (tidak bisa dipalsukan)');
    CHECK(B.clientIp(mkReq('1.2.3.4'), on1) === '1.2.3.4' && B.clientIp(mkReq('203.0.113.7'), on1) === '203.0.113.7', 'TRUST_PROXY=1: IP dari header');
    CHECK(B.clientIp(mkReq('6.6.6.6, 203.0.113.7'), on1) === '203.0.113.7', 'entri palsu di kiri diabaikan: dipakai entri paling kanan (ditambah proxy)');
    CHECK(B.clientIp(mkReq('6.6.6.6, 203.0.113.7, 10.1.1.1'), on2) === '203.0.113.7', 'TRUST_PROXY=2: entri ke-2 dari kanan');
    CHECK(B.clientIp(mkReq('2001:db8::1'), on1) === '2001:db8::1', 'IPv6 diterima');
    CHECK(B.clientIp(mkReq(undefined), on1) === '10.0.0.9' && B.clientIp(mkReq(''), on1) === '10.0.0.9', 'header tidak ada/kosong: alamat soket');
    CHECK(B.clientIp(mkReq('bukan-ip'), on1) === '10.0.0.9' && B.clientIp(mkReq('1.2.3.4, <script>'), on1) === '10.0.0.9' && B.clientIp(mkReq('1.2.3.4'), on2) === '10.0.0.9', 'entri sampah / hop kurang: kembali ke alamat soket (tidak ada kunci sampah)'); }
  { const ipOf = (n) => ({ origin: 'https://pwa.example', authorization: 'Bearer ' + TOKEN, 'x-forwarded-for': n });
    const s7 = mk({ rateLimit: 2, trustProxyHops: 0 }); const p7 = await listen(s7); let c = [];
    for (let i = 0; i < 4; i++) c.push((await call(p7, 'POST', '/v1/recommend', goodReq, ipOf('203.0.113.' + (10 + i)))).code);
    CHECK(c[2] === 429 && c[3] === 429, 'proxy tidak dipercaya: memutar X-Forwarded-For TIDAK menghindari batas laju'); s7.close();
    const s8 = mk({ rateLimit: 2, trustProxyHops: 1 }); const p8 = await listen(s8); c = [];
    for (let i = 0; i < 3; i++) c.push((await call(p8, 'POST', '/v1/recommend', goodReq, ipOf('203.0.113.1'))).code);
    CHECK(c[0] === 200 && c[1] === 200 && c[2] === 429, 'proxy dipercaya: klien A dibatasi setelah 2 permintaan');
    r = await call(p8, 'POST', '/v1/recommend', goodReq, ipOf('203.0.113.2')); CHECK(r.code === 200, 'proxy dipercaya: klien B TIDAK ikut terbatasi (batas tidak lagi global)');
    r = await call(p8, 'POST', '/v1/recommend', goodReq, ipOf('6.6.6.6, 203.0.113.1')); CHECK(r.code === 429, 'proxy dipercaya: awalan entri palsu tidak melepas klien A dari batasnya');
    s8.close(); }

  // ================= v0.7.1: Map pembatas laju dibersihkan & dibatasi (poin 9) =================
  { const L = B.createRateLimiter({ limit: 3, windowMs: 60000, maxKeys: 100 });
    L.hit('a', 0); L.hit('b', 0); L.hit('c', 30000);
    CHECK(L.size() === 3, 'limiter: 3 IP terlacak');
    L.sweep(59999); CHECK(L.size() === 3, 'sweep sebelum 60 dtk: tidak ada yang dihapus');
    L.sweep(60000); CHECK(L.size() === 1, 'sweep pada 60 dtk: IP tanpa hit dalam 60 dtk dihapus (a, b), c (hit 30 dtk) tetap');
    L.sweep(90000); CHECK(L.size() === 0, 'sweep berikutnya: Map kosong');
    for (let i = 0; i < 1000; i++) L.hit('banjir', 1000 + i);
    CHECK(L.count('banjir') <= 4 && L.size() === 1, 'banjir 1000 request satu IP: larik dibatasi limit+1 (memori & waktu terbatas)');
    CHECK(L.hit('banjir', 2000) === true, 'pembanjir tetap dibatasi (terbatasi walau larik dipangkas)');
    const L2 = B.createRateLimiter({ limit: 3, windowMs: 60000, maxKeys: 100 }); for (let i = 0; i < 3; i++) L2.hit('x', i);
    CHECK(L2.hit('x', 3) === true && L2.hit('x', 60002) === false, 'jendela geser: boleh lagi setelah hit lama keluar dari 60 dtk'); }
  { const L = B.createRateLimiter({ limit: 1, windowMs: 60000, maxKeys: 5 });
    L.hit('ip0', 0); CHECK(L.hit('ip0', 1) === true, 'limiter: ip0 terbatasi');
    for (let i = 1; i <= 5; i++) L.hit('ip' + i, 10 + i);
    CHECK(L.size() === 5, 'maxKeys: ukuran Map tidak melebihi batas (6 IP masuk, 5 tersisa)');
    CHECK(L.hit('ip0', 20) === false, 'maxKeys: IP paling lama tak aktif (ip0) yang dibuang');
    const L3 = B.createRateLimiter({ limit: 5, windowMs: 60000, maxKeys: 3 }); L3.hit('a', 1); L3.hit('b', 2); L3.hit('c', 3); L3.hit('a', 4); L3.hit('d', 5);
    CHECK(L3.size() === 3 && L3.count('a') === 2 && L3.count('b') === 0, 'maxKeys: pembuangan LRU (a baru dipakai tetap, b yang lama dibuang)');
    for (let i = 0; i < 20000; i++) L3.hit('rot' + i, 100 + i); CHECK(L3.size() === 3, 'rotasi 20000 IP: Map tetap 3 entri'); }
  { const s9 = mk({ rateLimit: 5, trustProxyHops: 1, maxTrackedIps: 3, sweepMs: 20 }); const p9 = await listen(s9);
    const xo = (n) => ({ origin: 'https://pwa.example', authorization: 'Bearer ' + TOKEN, 'x-forwarded-for': '198.51.100.' + n });
    for (let i = 1; i <= 6; i++) await call(p9, 'POST', '/v1/recommend', goodReq, xo(i));
    CHECK(s9._rl.size() === 3, 'server: 6 IP berbeda lewat proxy, Map dibatasi 3');
    const realNow = Date.now; Date.now = () => realNow() + 61000;                              // maju 61 dtk untuk timer sweep
    try { await new Promise((res) => setTimeout(res, 120)); } finally { Date.now = realNow; }
    CHECK(s9._rl.size() === 0, 'server: timer sweep berkala menghapus IP tanpa hit dalam 60 dtk');
    s9.close(); }
  for (const s of [srv, s2, s3, s4, upstream]) s.close();
  finished = true; console.log('test_backend: ' + pass + ' lolos, ' + fail + ' gagal'); process.exit(fail ? 1 : 0);
})();
