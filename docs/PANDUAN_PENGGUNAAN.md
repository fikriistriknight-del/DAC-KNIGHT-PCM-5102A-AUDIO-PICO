# Panduan penggunaan — Knight-DAC AI Hybrid v0.7.0
Semua fitur AI ada di tab **AI** pada PWA (Chrome/Edge desktop, atau Chrome Android + OTG). Status: belum diuji di browser/hardware nyata.

## Prinsip
- Musik, DSP, dan EQ manual tidak bergantung pada AI, HP, atau internet. Cabut HP: DAC jalan terus dengan pengaturan terakhir.
- AI hanya mengisi **pratinjau**. EQ berubah setelah **APPLY EQ**, dan firmware menolak nilai tidak valid.
- **Bit-Perfect aktif** = EQ/crossfeed dari AI ditolak ("EQ belum dapat diterapkan"). Bit-Perfect tidak pernah diubah otomatis.

## Alur singkat
1. Sambungkan perangkat (tombol sambung). Tab AI menampilkan status perangkat, link AI, internet, Cloud AI.
2. **Audio Analyzer**: ON (default OFF), pilih interval 100/200/250 ms. Hasil = karakter musik, **bukan** respons IEM.
3. **Profil IEM**: isi nama, IEM, preferensi bass/mid/treble, preamp, target CUSTOM. Koreksi IEM hanya bila Anda memberi data pengukuran yang lolos pemeriksaan dan mencentang konfirmasi. HITUNG -> pratinjau.
4. **EQ AI**: atur pratinjau, Adaptation Strength, **APPLY EQ**; **KEMBALIKAN** / **RESET** tersedia.
5. **Auto EQ**: mode STATIC / ADAPTIVE / HYBRID, update 500–1000 ms, perubahan bertahap. Berhenti sendiri bila EQ diubah manual, 3 kali gagal, atau Manual Override aktif.
6. **AI Assistant**: isi alamat backend -> PERIKSA KONEKSI -> ketik instruksi ("buat bass lebih dalam"). Hasil = rekomendasi di pratinjau. CEK CLIPPING / KONDISI DSP dibaca lokal (bukan AI).
7. Offline/backend mati: status OFFLINE/ERROR, tidak ada rekomendasi baru; yang lain tetap jalan.

## Pasang backend Cloud AI
Lihat `docs/CLOUD_AI.md` (Node >= 18, `backend/.env.example` -> `.env`, isi `ANTHROPIC_API_KEY` dan `ALLOWED_ORIGIN`, jalankan di belakang HTTPS). Jangan taruh kunci di firmware/PWA/repo.

## Build & flash
`pio run -e pico` -> `.pio/build/pico/firmware.uf2`; tahan BOOTSEL, colok USB, salin UF2 ke drive `RPI-RP2`. Preset lama dimigrasi otomatis dari Flash v3/v4/v5/v6 ke v7.

## Protokol USB
Lihat `docs/ARSITEKTUR_DAN_PROTOKOL_AI.md` (frame `AI:<hex>`, CRC16, ACK/NACK, seq; protokol baris lama tetap kompatibel).


## Dashboard v0.7.0
**Navigasi**: sidebar (di HP: tombol ☰) berisi Overview, Audio Control, Equalizer, Audio Analyzer, VU Meter, System Monitoring, OLED Configuration, Presets, Performance Protection, Device Information, Advanced Settings, AI Center. Halaman terakhir diingat.
**Tema**: tombol Dark / Light / Mono di header; tersimpan di browser. Mono = hitam-putih penuh, VU analog tampil sebagai instrumen klasik (muka putih, jarum hitam, zona merah tebal).

**Rotary knob** (Audio Control): putar dengan drag melingkar, roda mouse, atau panah keyboard (Home/End = min/maks). Ketuk angka untuk mengetik nilai (divalidasi min/maks); klik dua kali = reset. "ATUR KNOB": klik knob untuk mengubah fungsi, ukuran, tampilan, urutan, atau menghapusnya; tambah knob baru; "KONFIGURASI DEFAULT" mengembalikan 4 knob awal. Fungsi tersedia: Preamp, Balance, Crossfeed, Night Mode, Limiter Threshold, Soft Fade, OLED Brightness, OLED VU Sensitivity. **Master Volume tidak ada**: volume utama dikendalikan host USB, firmware tidak punya perintah untuk itu. EQ 10-band tetap di halaman Equalizer.

**VU Meter**: Analog, Digital, Stereo Bar, Peak Meter (klik = reset puncak & clip), Spectrum 3-pita (butuh Audio Analyzer ON). Nilai = puncak sampel dari firmware dalam dBFS (bukan SPL). Sensitivitas & respons jarum (VU 300 ms / Cepat / PPM) hanya memengaruhi tampilan web.

**OLED Configuration**: pilih layout, siklus halaman otomatis, elemen yang ditampilkan, urutan baris layout Custom, timeout redup/tidur, sensitivitas batang analyzer, refresh (Hemat 250 ms / Normal / Cepat 80 ms, dibatasi pada >=96 kHz). Setiap perubahan dikirim sebagai perintah `OLED ...`; lencana "SINKRON DENGAN PERANGKAT" muncul hanya setelah firmware mengonfirmasi nilainya. Mode ON/DIM/SLEEP/OFF ada di kartu "Hardware & Layar OLED" di halaman yang sama. Pratinjau di web adalah perkiraan; layar asli digambar firmware.
- Layout **Analyzer 3-pita**: energi bass/mid/treble dari Audio Analyzer ringan (harus ON; mati otomatis saat beban tinggi). Ini **bukan** spektrum 32-bar: itu butuh FFT/filter bank di Core 1 dan sengaja tidak ditambahkan demi stabilitas audio.
- Layout **VU+Peak**: bar linear; tanda dB mengikuti sensitivitas VU OLED.

**Perintah serial baru**: `OLED GET`, `OLED LAYOUT <CLASSIC|VUPEAK|ANALYZER|INFO|SYSTEM|COMPACT|CUSTOM>`, `OLED TIMEOUT <dim> <sleep>`, `OLED CYCLE <0|3..60>`, `OLED PAGES <mask>`, `OLED INFO <mask>`, `OLED SENS <5..40>`, `OLED REFRESH <NORMAL|ECO|FAST>`, `OLED CUSTOM <i0> <i1> <i2> <i3>`, `OLED DEFAULT`, `ANA ON|OFF`.
Bit `INFO`: 1 preset, 2 format, 4 laju/USB, 8 peak hold, 16 baris bawah, 32 BYP/PRT. Item CUSTOM: 0 kosong, 1 preset, 2 format, 3 laju, 4 EQ/LIM/CF, 5 CPU, 6 DSP+ring, 7 proteksi, 8 keluaran, 9 error.
