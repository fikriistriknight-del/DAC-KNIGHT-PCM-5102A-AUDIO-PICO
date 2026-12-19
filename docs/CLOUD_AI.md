# Cloud AI Assistant (Fase 7) — instalasi, keamanan, protokol
Status: kode + tes dengan upstream TIRUAN. **BELUM diuji dengan API nyata, browser nyata, atau hardware.**

## Pasang backend
Butuh Node >= 18 (tanpa dependensi npm). Di server Anda (bukan di HP, bukan di firmware):
```
cd backend
cp .env.example .env     # isi ANTHROPIC_API_KEY, ALLOWED_ORIGIN (origin PWA), dan ACCESS_TOKEN, lalu:
set -a; . ./.env; set +a; node server.js
```
`ACCESS_TOKEN` **wajib**: tanpa itu server menolak start (kode keluar 1). Buat token acak panjang:
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
Letakkan di belakang HTTPS (reverse proxy: Caddy/nginx/Cloudflare Tunnel). PWA mewajibkan `https://` (http hanya untuk `localhost`).
**Di belakang reverse proxy** set `TRUST_PROXY=1` (jumlah proxy tepercaya). Tanpa itu, semua klien terlihat berasal dari alamat proxy dan berbagi satu batas laju. Aktifkan hanya bila proxy benar-benar menambahkan `X-Forwarded-For`; bila server terbuka langsung ke internet, biarkan mati (header dari klien akan diabaikan, jadi tidak bisa dipalsukan).
`GET /health` melapor `keyConfigured` (true/false) tanpa menampilkan kunci. Tanpa kunci: `/v1/recommend` -> 503 dan PWA menampilkan ERROR (bukan "terhubung").
Di PWA: tab AI -> AI ASSISTANT -> isi alamat backend dan **token akses** -> PERIKSA KONEKSI. URL disimpan di browser; token hanya disimpan di `sessionStorage` (hilang saat tab ditutup, tidak pernah di `localStorage`) dan dikirim hanya sebagai header `Authorization: Bearer <token>` ke `/v1/recommend` (bukan di URL/body, tidak diminta oleh `/health`). Token salah -> PWA menampilkan pesan token (HTTP 401), bukan "terhubung" palsu.

## Yang dikirim ke backend (POST /v1/recommend, <= 8 KB)
`{v:1, instruction (<=300 huruf), context:{sr, bitPerfect, eq[10], ana|null, pref|null, maxAbs, maxBoost}}`.
`ana` = ringkasan analyzer (rms/puncak dB, persen bass/mid/treble, korelasi, clip). Tidak ada audio mentah, nama profil/IEM, catatan, atau kunci. Field lain ditolak (400).

## Yang dikembalikan
`{ok:true, v:1, intent: eq_proposal|explain_only|restore_hint, gains: [10 int, 0,1 dB]|null, explanation (<=400)}`. Hanya itu. Output model divalidasi ketat di backend DAN di PWA
(kunci tak dikenal, intent asing, gains di luar kebijakan, boost berlebih, HTML/karakter kontrol -> ditolak). Cloud AI tidak pernah mengirim kode/perintah firmware.
PWA hanya mengisi PRATINJAU; EQ berubah setelah APPLY EQ (EQ_BATCH, divalidasi lagi oleh firmware; Bit-Perfect menolak). Instruksi pengguna dibungkus sebagai DATA di prompt (mitigasi prompt injection; bukan jaminan mutlak, karena itu keluaran tetap divalidasi).

## Keamanan
Kunci API hanya di environment server; tidak ada di firmware, PWA, repo, respons, atau log (diuji). CORS hanya untuk `ALLOWED_ORIGIN`; origin lain 403. **Header `Origin` hanya dikirim browser dan mudah dipalsukan klien lain (curl, skrip), jadi pemeriksaan Origin saja tidak melindungi biaya API Anda.** Karena itu `POST /v1/recommend` mewajibkan `Authorization: Bearer <ACCESS_TOKEN>`: tanpa token atau token salah = **401** dan permintaan tidak pernah diteruskan ke Anthropic. Perbandingan token constant-time (hash SHA-256 lalu `timingSafeEqual`). Server tanpa `ACCESS_TOKEN` gagal-tertutup (tidak start; bila dibuat lewat kode, membalas 503).
Urutan pemeriksaan: Origin (403) -> batas laju per IP (429) -> token (401) -> kunci API terpasang (503) -> validasi badan. Batas laju dihitung sebelum token sehingga tebak-token pun dibatasi.
Batas laju: default 20/menit per IP (`RATE_LIMIT_PER_MIN`), jendela geser 60 dtk, di memori. IP klien = alamat soket; dengan `TRUST_PROXY=N` = entri ke-N dari **kanan** `X-Forwarded-For` (entri kiri ditulis klien sehingga bisa palsu; entri bukan alamat IP diabaikan). Memori terbatas: Map dibersihkan tiap `RATE_SWEEP_MS` (30 dtk) dari IP tanpa hit dalam 60 dtk, dibatasi `MAX_TRACKED_IPS` (10000, yang paling lama tak aktif dibuang), dan larik per-IP dipangkas.
Timeout upstream 20 dtk, PWA 25 dtk. Tidak ada retry otomatis. Batasan: pembatas laju per proses (bukan terdistribusi); satu token bersama untuk semua pengguna PWA (bukan akun per pengguna) — ganti token bila bocor; token yang diketik di PWA tersimpan di memori sesi browser sehingga rentan bila halaman terkena XSS.

## Offline / gagal
Internet atau backend mati: status OFFLINE/ERROR, tidak ada rekomendasi baru, tidak ada request; musik, DSP, EQ manual, dan profil tersimpan tetap berfungsi. Tombol CEK CLIPPING / KONDISI DSP membaca telemetri lokal (ditandai "LOKAL (bukan AI)").
