# Laporan migrasi sistem perhitungan: yongkya23 → Fayren Projects

Tanggal: 2026-12-16. Tidak ada commit, push, atau perubahan pada repository GitHub.

## 1. Ringkasan

Hasil audit: **logika perhitungan yang diminta sudah ada di Fayren** dan lebih ketat daripada referensi yongkya23. Fayren sudah membaca kalender kontribusi gabungan publik + privat lewat GraphQL `contributionsCollection` (angka agregat saja), memverifikasi akun dan scope token, menghitung ulang streak dari kalender yang sama, dan memblokir publish saat data tidak valid. Karena itu migrasi tidak menyalin ulang kode referensi. Sesuai aturan "jika tidak perlu diubah, jangan ubah", perubahan dibatasi pada:

1. **Satu perbaikan kecil di `lib/contributions.mjs`** (kalender tahun pertama, lihat bagian 5).
2. **Lima tes baru (59–63) di `tools/test.mjs`** untuk bagian dari daftar tes wajib yang belum tercakup (streak, kabisat, pergantian tahun, angka harian, agregat vs detail repository, rentang tanggal, keterbatasan metode referensi).
3. File laporan ini.

Desain, SVG, workflow, konfigurasi, README, dan aset tidak berubah.

## 2. File yang dibaca

yongkya23: `.github/scripts/career-card.mjs`, `rank-card.mjs`, `range-card.mjs`, `.github/workflows/cards.yml`.
Fayren: `lib/contributions.mjs`, `lib/http.mjs`, `.github/scripts/career-card.mjs`, `rank-card.mjs`, `range-card.mjs`, `generate-cards.mjs`, `.github/workflows/cards.yml`, `tools/verify-dist.mjs`, `tools/test.mjs`, `config/profile.mjs`, `package.json`, `INSTALLATION.md` (bagian token).

## 3. Pemetaan fungsi

| Fungsi / logika yongkya23 | Keputusan | Alasan |
|---|---|---|
| `fetchStats`: kalender per tahun lewat satu query dengan alias `yYYYY: contributionsCollection(from,to)` | **Sudah ada di Fayren** (`fetchContributions`) | Pendekatan yang sama, ditambah validasi kelengkapan per tahun |
| Pemotongan hari di bawah `createdAt` | **Diadaptasi** | Fayren kini menerima kalender tahun pertama yang dimulai pada tanggal akun dibuat (bagian 5) |
| Penggabungan semua minggu semua tahun lewat `flatMap` tanpa dedup | **Tidak digunakan** | Sel batas minggu bisa muncul di dua kalender tahun dan terhitung dua kali (tes 63). Fayren hanya mengambil hari di dalam tahunnya |
| `streaks(days)` | **Dipertahankan** (identik di kedua proyek) | Sudah benar; kini diuji (tes 59) |
| `ceremonies(days)` | **Dipertahankan** | Tidak terkait perhitungan yang diperbaiki |
| `fetchTotal` (scraping HTML `github.com/users/.../contributions`) untuk Rank | **Tidak digunakan** | Rapuh terhadap perubahan HTML; Fayren memakai total kalender GraphQL yang sama dengan kartu lain |
| `rankFor`, `renderRankCard`, `renderCareerCard`, `renderRangeCard` | **Tidak digunakan** | Itu desain/branding Valorant; Fayren memakai desain NIKKE sendiri |
| Label `COMMITS · LAST YEAR`, `CONTRIBUTED TO · LAST YEAR` | **Tidak digunakan** | `repositoriesContributedTo` tidak punya batas tanggal, jadi klaim "LAST YEAR" tidak terbukti. Fayren sudah memakai `RECENT · PUBLIC` |
| `repositories(first:100)` tanpa paginasi | **Tidak digunakan** | Fayren mengikuti halaman repository (sampai 1000) |
| Workflow memakai `GITHUB_TOKEN` bawaan Actions | **Tidak digunakan** | Komentar referensi sendiri menyebut "Public repositories only". Fayren memakai `CONTRIBUTIONS_TOKEN` milik pemilik profil dan memverifikasinya |
| Error GraphQL langsung melempar `JSON.stringify(errors)` | **Tidak digunakan** | Fayren membersihkan pesan error dan menyaring token |

## 4. Logika Fayren yang dipertahankan

Struktur proyek, `config/profile.mjs`, generator `generate-cards.mjs`, format SVG, `status.json` (termasuk bukti `source`), `verify-dist.mjs`, batas data basi 12 jam, pemblokiran publish saat gagal, penyaringan secret, serta `cards.yml` (jadwal hourly, `workflow_dispatch`, `push` ke `main`, publish hanya ke `output`, tanpa commit/push ke `main`).

## 5. Perubahan yang dilakukan

**`lib/contributions.mjs`** (sekitar 10 baris, bagian riwayat harian per tahun):
sebelumnya kalender tahun pertama wajib mulai tepat 1 Januari. Referensi menghitung dari `createdAt`. Kini kalender tahun pertama boleh mulai pada tanggal pembuatan akun; hari sebelum tanggal itu boleh tidak dikirim (dihitung 0, riwayat tetap mulai 1 Januari). Mulai dari tanggal pembuatan, setiap hari wajib ada: hari hilang, awal yang terlambat, atau total yang tidak cocok tetap ditolak.
Catatan jujur: saya **tidak bisa memastikan** apakah GitHub memang memotong `startedAt` pada tanggal pembuatan akun (API asli tidak terjangkau). Ini pelonggaran defensif; untuk data yang sebelumnya lolos, hasilnya identik byte per byte.

**`tools/test.mjs`**: tes 59–63 ditambahkan. Tes 1–58 tidak diubah.

Ditambah: `MIGRATION-REPORT.md`. Dihapus: tidak ada.

## 6. Hasil tes (`npm test`): 63 lulus, 0 gagal

Pemetaan ke daftar tes wajib:

| # | Tes wajib | Tes |
|---|---|---|
| 1 | Total publik + privat | 45 (215 = 128 publik + 87 privat), 60 |
| 2 | Kalender harian publik + privat | 60 (713 hari dicek satu per satu) |
| 3 | Current streak | **59** (hari ini kosong tidak memutus; hari ini terisi; dua hari kosong = 0; dibanding oracle independen) |
| 4 | Longest streak | **59** (24 hari hanya bila hari privat ikut dihitung; hanya-publik = 1) |
| 5 | Tahun kabisat | 55, **59** (29 Feb 2028; Feb non-kabisat 2027) |
| 6 | Pergantian tahun | **59** (31 Des → 1 Jan), 45 |
| 7 | Tanggal hilang dan duplikat | 47, 55 (26 jenis kerusakan) |
| 8 | Agregat vs detail repository | **61** |
| 9 | Token akun yang salah | 54 |
| 10 | Token izin tidak memadai | 54 |
| 11 | Kegagalan GitHub API | 49, 50 |
| 12 | Rentang tanggal eksplisit | 56, **62** |
| 13 | Privasi (SVG, log, status.json) | 48, 56 |
| 14 | Regresi seluruh kartu | 58 (+ perbandingan bagian 7) |

Tes baru diperiksa dengan mutasi: mengembalikan `contributions.mjs` lama membuat tes 62 gagal; merusak logika streak membuat tes 59 gagal.

Tes 63 mereplikasi metode agregasi referensi dan menunjukkan: pada kalender yang sel batasnya berisi hitungan nyata, referensi menghitung 420 (7 hari ganda) sedangkan Fayren 399 (benar). Ini bergantung pada asumsi perilaku sel batas GitHub yang tidak dapat saya verifikasi live.

## 7. Perbandingan sebelum dan sesudah

Pipeline lengkap (`generateCards`) dijalankan pada ZIP asli dan hasil migrasi dengan data uji identik (dua skenario: `plain` dan `mixed` dengan streak lintas tahun publik+privat selang-seling).

| Item | Hasil |
|---|---|
| Angka kontribusi (rolling, sejak akun dibuat) | identik (215 / 378; 255 / 418) |
| Kalender harian (713 hari) | identik |
| Current / longest streak | identik (plain: 2 / 3; mixed: 7 / 24 hari, 2025-12-20 → 2026-01-12) |
| Rank | identik (VETERAN 1 · 28; VETERAN 2 · 3) |
| `rank.svg`, `career.svg`, `range.svg`, `status.json` | identik byte per byte di kedua skenario |
| `README.md` dan `assets/` setelah `build` | identik |
| File berbeda antara ZIP asli dan hasil | hanya `lib/contributions.mjs` dan `tools/test.mjs` |

Desain seluruh kartu identik dengan versi sebelumnya.

## 8. Batas pengujian API asli

**Integrasi live ke GitHub BELUM terverifikasi.** Dari lingkungan ini `api.github.com` ditolak oleh proxy (HTTP 403), dan saya tidak memiliki token Anda. Semua tes memakai server tiruan (mock) yang menirukan bentuk respons GraphQL. Yang belum terbukti:

- bahwa kontribusi privat benar-benar muncul di angka asli. Ini bergantung pada pengaturan profil **Include private contributions on my profile** (tidak dapat dibaca lewat API) dan pada `CONTRIBUTIONS_TOKEN` classic milik akun Anda dengan scope `read:user`;
- perilaku batas minggu pada kalender asli GitHub, dan apakah `startedAt` tahun pertama dipotong pada tanggal akun dibuat;
- skema field terhadap API asli (skema publik tidak dapat diunduh dari sini).

Cara memverifikasi: jalankan workflow **Profile cards** lewat *Run workflow*, lalu pastikan langkah "Generate live cards" hijau, `status.json` di branch `output` memuat `source.accountVerified` dan `source.tokenScopeVerified` bernilai `true`, dan angka **TOTAL CONTRIBUTIONS / HITS** cocok dengan angka "contributions in the last year" di profil Anda (dengan pengaturan privat aktif).

## 9. Hal yang sengaja tidak diubah

- `LAST 365 DAYS` pada Rank: jendela GitHub dimulai pada waktu yang sama setahun lalu, sehingga dua hari tepinya parsial. Itu definisi GitHub sendiri; label tidak diubah.
- `COMMITS`: memakai jendela tanggal eksplisit dari GitHub. Label pada tahap ini `LAST YEAR · PUBLIC`; kemudian direvisi menjadi `LAST YEAR · PUBLIC + PRIVATE` (lihat `FINAL-REVISION-REPORT.md`).
- `PULL REQUESTS`, `ISSUES`, `STARS EARNED`, `LANGUAGES`: tetap publik.
