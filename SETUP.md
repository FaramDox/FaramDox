# Panduan Pengaturan GitHub Profile FaramDox

Project ini sudah disesuaikan dengan profil publik **[FaramDox](https://github.com/FaramDox)**. Nama, role, lokasi, tautan, teknologi, serta repositori pilihan sudah diisi di `profile/config.json`.

Setelah pengaturan awal, semua detail profil cukup diedit dari **`profile/config.json`**. File SVG di `profile/cards/` dibuat ulang otomatis oleh generator, jadi jangan mengedit kartu satu per satu.

## 1. Persiapan

Pastikan komputer sudah memiliki:

- Node.js versi **22 atau lebih baru**.
- npm (terpasang bersama Node.js).
- Koneksi internet untuk memasang dependensi dan mengambil avatar GitHub.
- Git, jika ingin mengunggah project ke GitHub.

Ekstrak ZIP, lalu buka folder `FaramDox-GitHub-Profile` di VS Code. Folder tersebut berisi `README.md`, `profile/`, `.github/`, `package.json`, dan file pendukung lainnya.

## 2. Informasi profil yang sudah diatur

| Bagian | Nilai |
|---|---|
| Username | `FaramDox` |
| Nama tampilan | `DAMAR` |
| Nama lengkap | Damar Adin Firdaus |
| Role | Frontend Developer & TRPL Student |
| Lokasi | Lampung, Indonesia |
| Website | portofolio-damaradinfirdaus.vercel.app |
| Instagram | `@faramdox.dev` |
| LinkedIn | `damaradinfirdaus` |
| Email | `mradinfirdaus@gmail.com` |

Kartu proyek menampilkan Portofolio V4, Portofolio V3, README profil FaramDox, dan kartu menuju daftar repositori publik lainnya. Dua repositori portofolio menggunakan deskripsi dan teknologi dari README repositori masing-masing. Kartu keempat adalah tautan daftar repositori, bukan klaim bahwa ada repo baru bernama "More Repositories".

## 3. Avatar profil

Secara default, generator mengambil avatar publik GitHub FaramDox dari `photoUrl`, lalu mengubahnya menjadi mosaik kotak 40 × 40.

Jika ingin memakai foto sendiri:

1. Simpan foto wajah di `profile/assets/photo.jpg`.
2. Jalankan ulang `npm run render`.
3. Foto lokal akan dipakai lebih dulu daripada avatar dari `photoUrl`.

Jika foto lokal tidak tersedia, generator akan mencoba mengambil avatar dari `photoUrl`. Jika keduanya tidak bisa diakses, header memakai ilustrasi pengganti.

## 4. Instalasi dan membuat kartu

Buka terminal pada folder utama project, lalu jalankan:

```bash
npm install
npm run build
npm run check
```

Kegunaan perintah:

- `npm install`: memasang Sharp, Simple Icons, dan subset-font sesuai versi yang ditentukan.
- `npm run build`: mengambil data GitHub (jika token tersedia), lalu membuat README dan kartu SVG tema terang/gelap.
- `npm run check`: memeriksa apakah semua 32 file SVG bisa dibaca dan dirender.

## 5. Mengambil statistik GitHub asli

Script `profile/fetch.mjs` mengambil kalender kontribusi, commit contribution, pull request contribution, issue contribution, jumlah stars dari repositori milik akun, jumlah repositori, followers, dan bahasa pemrograman melalui GitHub GraphQL API.

Untuk menjalankan dari PowerShell Windows:

```powershell
$env:GITHUB_TOKEN="TOKEN_GITHUB_MILIKMU"
npm run fetch
npm run render
npm run check
```

Jangan memasukkan token ke `config.json`, README, atau file yang akan diunggah. Jangan bagikan token kepada orang lain.

Kalau token tidak tersedia, proses fetch akan menampilkan pesan lalu berhenti normal. Kartu statistik, bahasa, dan streak memakai **Sample data** sampai data asli berhasil diambil. Angka contoh bukan statistik asli akun.

Saat dijalankan lewat GitHub Actions, workflow memakai `GITHUB_TOKEN` bawaan GitHub secara otomatis.

## 6. Melihat preview

Cara mudah: buka `preview/standalone.html` di browser. Halaman ini menyimpan gambar kartu di dalam HTML, jadi tidak memerlukan server lokal.

Atau jalankan server lokal dari folder utama:

```bash
python -m http.server 8000
```

Lalu buka `http://localhost:8000/preview/`.

Tombol **Light** dan **Dark** digunakan untuk melihat kedua tema pada lebar yang mendekati README GitHub.

## 7. Memasang sebagai README profil GitHub

1. Buat atau buka repositori publik bernama **`FaramDox`** pada akun GitHub Anda.
2. Pastikan repositori tersebut memiliki file `README.md` di root.
3. Salin semua isi folder project ini ke root repositori `FaramDox`.
4. Commit dan push ke branch `main`.
5. Buka halaman profil `https://github.com/FaramDox` untuk melihat hasilnya.

Jangan mengganti nama repositori profil menjadi nama lain. Nama repositori harus sama dengan username GitHub, yaitu `FaramDox`.

## 8. Pembaruan otomatis

Workflow berada di `.github/workflows/profile-cards.yml`. Workflow akan berjalan:

- Setiap hari sesuai jadwal.
- Saat dijalankan manual melalui tab **Actions**.
- Saat ada perubahan pada folder `profile/`, selain perubahan yang hanya terjadi di `profile/cards/` atau `profile/data/`.

Workflow memiliki izin `contents: write`, memakai `GITHUB_TOKEN` bawaan, membuat ulang kartu, lalu commit dan push hasilnya hanya jika ada perubahan.

## 9. File penting

| File/folder | Fungsi |
|---|---|
| `profile/config.json` | Tempat mengubah nama, role, lokasi, about, stack, proyek, tautan dan avatar. |
| `profile/fetch.mjs` | Mengambil data GitHub melalui GraphQL. |
| `profile/render.mjs` | Menghasilkan kartu SVG tema terang/gelap dan `README.md`. |
| `profile/cards/` | Hasil 32 kartu SVG. Jangan diedit manual karena akan dibuat ulang. |
| `profile/assets/` | Tempat foto profil lokal jika ingin mengganti avatar GitHub. |
| `profile/data/` | Data GitHub hasil fetch; tidak dimasukkan ke Git. |
| `.github/workflows/profile-cards.yml` | Pembaruan kartu otomatis di GitHub Actions. |
| `preview/` | Halaman preview kartu. |

**Ingat:** setelah mengubah isi `profile/config.json`, jalankan `npm run render` agar README dan kartu SVG ikut diperbarui.
