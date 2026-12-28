# DH Downloader

Aplikasi web downloader untuk **tautan HTTPS langsung** ke file video/audio yang memang diizinkan pemiliknya untuk diunduh. Mendukung MP4, WEBM, MOV, MP3, M4A, AAC, OGG, dan WAV berdasarkan `Content-Type` dari server sumber.

## Fitur
- UI dark premium responsif untuk Android dan desktop.
- Backend Node.js + Express.
- Database SQLite untuk riwayat maksimal 30 item yang ditampilkan.
- Validasi HTTPS, pemeriksaan DNS/IP publik, tanpa redirect, batas 500 MB.
- Tidak mengambil media dari halaman platform, tidak melewati login, paywall, DRM, atau pembatasan akses.

## Menjalankan di komputer
1. Pasang Node.js 20 atau lebih baru.
2. Ekstrak folder proyek.
3. Buka terminal di folder proyek.
4. Jalankan:
   ```bash
   npm install
   npm start
   ```
5. Buka `http://localhost:3000`.

## Menjalankan dari Android
Cara termudah adalah memakai editor/terminal Android yang mendukung Node.js, atau deploy ke hosting Node.js. Untuk penggunaan sehari-hari, deploy sekali lalu buka URL website dari Chrome Android. Beberapa hosting memerlukan volume/disk persisten agar file `downloads.db` tidak hilang saat instance diganti.

## Deploy
Deploy sebagai aplikasi Node.js pada layanan hosting yang mendukung Node 20 dan persistent disk:
- Build/install command: `npm install`
- Start command: `npm start`
- Environment: `NODE_ENV=production`
- Opsional: `DB_PATH=/lokasi/disk-persisten/downloads.db`

Jangan memakai filesystem sementara jika ingin riwayat tetap tersimpan.

## API
- `GET /api/history` — daftar riwayat terbaru.
- `DELETE /api/history` — hapus riwayat.
- `POST /api/download` — body JSON `{ "url": "https://host/path/file.mp4" }`, lalu server memvalidasi dan mengirim file.

## Batasan dan keamanan
- Hanya URL HTTPS langsung yang mengembalikan MIME video/audio yang didukung.
- Redirect tidak didukung; tempel URL file akhir.
- Maksimum 500 MB. Server mem-buffer file sebelum mengirim, sehingga penggunaan RAM dapat tinggi. Untuk produksi berskala besar, ubah ke streaming dengan batas byte dan validasi MIME yang tetap aman.
- Pemeriksaan DNS/IP adalah lapisan mitigasi SSRF, bukan jaminan keamanan absolut pada semua konfigurasi jaringan/proxy. Jalankan di lingkungan hosting yang terisolasi dan batasi egress jaringan bila dipakai publik.
- Tambahkan rate limiting, autentikasi/admin, batas kuota, logging, dan kebijakan privasi sebelum membuka layanan ke publik.
- Hormati hak cipta dan ketentuan situs. Jangan unduh konten tanpa izin.
