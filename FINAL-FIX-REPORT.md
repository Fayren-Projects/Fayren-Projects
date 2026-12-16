# FINAL-FIX-REPORT: Fayren NIKKE Profile, sistem kontribusi

> Catatan riwayat: laporan ini mencatat keadaan pada tahap itu. Keputusan tentang label COMMITS di bawah (tetap `PUBLIC`) kemudian **direvisi atas permintaan pemilik** menjadi `LAST YEAR · PUBLIC + PRIVATE`; lihat `FINAL-REVISION-REPORT.md`. Bagian lain tidak berubah.

Tanggal: 2026-12-16. Sumber: `Fayren-NIKKE-profile.zip` terbaru (hasil tahap migrasi; tidak ada ZIP baru yang dilampirkan pada permintaan ini). Tidak ada commit, push, atau perubahan pada repository GitHub.

## Status Pengerjaan

- **Audit:** selesai. Temuan A terbukti dan direproduksi. Temuan B: bagian dokumentasi/komentar terbukti keliru dan sudah dikoreksi; permintaan mengganti label `PUBLIC` menjadi `PUBLIC + PRIVATE` **tidak dilakukan** karena tidak ada bukti yang mendukungnya (lihat di bawah).
- **Perbaikan test:** selesai. Test ke-50 tidak lagi memanggil layanan luar; ada penegak "tanpa jaringan" untuk seluruh suite.
- **Perbaikan Career Card:** sebagian, dengan alasan. Komentar dan `INSTALLATION.md` dikoreksi; label kartu dan seluruh query tidak diubah.
- **Private Contributions:** dipertahankan utuh. Tidak ada kode produksi yang berubah.
- **Regression Check:** selesai. Empat file berubah, tidak ada yang tidak disengaja.

## 1. Ringkasan dua temuan

### A. Test suite bergantung pada jaringan

**Penyebab (terbukti).** Test ke-50 menjalankan CLI di child process dengan `--only spotify,views` tanpa stub. Views card memanggil `https://visitor-badge.laobi.icu/badge?...` lewat `fetchRetry` (3 percobaan, timeout 15 detik, jeda 1 dan 2 detik). Saya memuat sebuah penjaga `fetch` lewat `NODE_OPTIONS` (berlaku juga di child process) dan menjalankan suite sebelum perbaikan: **satu-satunya** panggilan nyata dalam 63 test adalah 3 permintaan itu, dari satu child process. Saat jaringan ditolak, test lulus cepat; saat jaringan menggantung, test 50 gagal. Itu menjelaskan mengapa hasilnya berbeda antar lingkungan.

**Solusi.**
1. Test 50 kini memakai driver di dalam child process yang memasang stub `fetch`: kegagalan jaringan untuk `visitor-badge.laobi.icu`, dan mencatat `STUB-HIT` / `STUB-MISS`. Test memastikan kartu Views memang meminta penghitung (bukan melewatinya), tidak meminta host lain, `views` berstatus `failed` tanpa memblokir, `spotify` `unconfigured`, dan exit code 0. Maksud test (penghitung yang tak terjangkau tidak boleh memblokir publish) tetap sama.
2. Di awal `tools/test.mjs`, `fetch` asli diganti penegak yang mencatat lalu menolak setiap permintaan, di proses utama dan di semua child process (`NODE_OPTIONS`). Test baru **64** (terakhir) gagal bila ada satu permintaan pun yang mencapai `fetch` asli.
3. Kode produksi Views card tidak diubah. Tidak ada test dihapus, dilewati, atau diberi timeout lebih panjang.

### B. Label dan dokumentasi Career Card

**Temuan yang terbukti.** Komentar di `career-card.mjs` dan baris di `INSTALLATION.md` menyatakan sebagai fakta bahwa COMMITS "hanya publik karena token tanpa scope `repo`". Itu kesimpulan, bukan fakta yang dinyatakan GitHub. Kedua teks (dan satu kalimat serupa di `MIGRATION-REPORT.md` buatan saya) sudah dikoreksi: kini menyebut apa yang didokumentasikan GitHub, apa yang diperkirakan, dan bahwa pembagian itu belum diverifikasi ke API asli.

**Yang tidak saya lakukan: mengganti label menjadi `LAST YEAR · PUBLIC + PRIVATE`.** Alasannya:
- Dokumentasi resmi GitHub ([GraphQL reference: ContributionsCollection](https://docs.github.com/en/enterprise-cloud@latest/graphql/reference/users)) mendefinisikan `totalCommitContributions` hanya sebagai "How many commits were made by the user in this time span." Tidak ada pernyataan bahwa angka itu menyertakan commit privat.
- Dokumen yang sama mendefinisikan `restrictedContributionsCount` sebagai "A count of contributions made by the user that the viewer cannot access" (hanya bernilai di atas nol bila pengguna membagikan hitungan kontribusi privatnya), dan `hasAnyRestrictedContributions` sebagai kontribusi yang tidak terlihat karena berada di repository privat. Artinya kontribusi privat yang tidak dapat diakses dilaporkan di kolom terpisah, bukan di hitungan bertipe seperti `totalCommitContributions`.
- Jadi label `PUBLIC + PRIVATE` pada angka COMMITS akan menjadi klaim yang **tidak terbukti dan menurut dokumentasi kemungkinan salah**, sedangkan label `PUBLIC` adalah perkiraan yang konsisten dengan dokumentasi. Aturan Anda sendiri: koreksi hanya yang terbukti tidak akurat, dan jangan mengklaim berdasarkan asumsi.
- Kontribusi privat memang dihitung, tetapi di tempat yang tepat: **TOTAL CONTRIBUTIONS, streak, sparkline, badge, Rank, dan Simulation Room** (kalender gabungan; header kartu sudah menyatakan "ACTIVITY: PUBLIC + PRIVATE // REPOS: PUBLIC"). Scope `repo` tidak ditambahkan.

Jika pengujian live Anda menunjukkan sebaliknya (COMMITS ikut menghitung commit privat dengan token `read:user`), perubahannya kecil: teks catatan baris `COMMITS` di `.github/scripts/career-card.mjs`, kalimat serupa di `aria-label` kartu, dan pin di test 56 (`notes` dan regex `aria-label`). Saya sengaja tidak mengubahnya tanpa bukti.

## 2. Perubahan file

| File | Perubahan | Alasan |
|---|---|---|
| `tools/test.mjs` | Test 50 memakai driver ber-stub di child process; penegak tanpa jaringan di awal file; test 64 | Temuan A. Tes 1–49 dan 51–63 tidak diubah |
| `.github/scripts/career-card.mjs` | **Hanya baris komentar** (kode identik, diverifikasi dengan membuang baris komentar lalu membandingkan) | Temuan B: kesimpulan dinyatakan sebagai fakta |
| `INSTALLATION.md` | Satu butir di "What the Personnel Record labels mean" | Temuan B, sama seperti di atas |
| `MIGRATION-REPORT.md` | Satu butir di bagian 9 | Mengoreksi kalimat serupa buatan saya |
| `FINAL-FIX-REPORT.md` | Baru | Laporan ini |

Tidak ada file dihapus. Tidak ada dependency baru.

## 3. File yang diperiksa dan tidak berubah

`lib/*` (termasuk `contributions.mjs`, `http.mjs`, `nikke.mjs`, font), `.github/scripts/rank-card.mjs`, `range-card.mjs`, `views-card.mjs`, `spotify-card.mjs`, `spotify-auth.mjs`, `generate-cards.mjs`, `.github/workflows/cards.yml`, `tools/{build,validate,verify-dist,readme,panels}.mjs`, `config/`, `characters/`, `api/`, `assets/` (semua SVG, WebP, ikon), `README.md`, `NOTICE.md`, `package.json`, `vercel.json`, `.gitignore`. Pembandingan memakai `diff -r` terhadap ZIP sumber: identik byte per byte.

## 4. Hasil `validate`

`node tools/validate.mjs`: **Configuration is valid**, exit 0. Lima peringatan konfigurasi yang sudah ada sebelumnya (bukan bagian perbaikan ini): `githubUsername` sama dengan nama brand; `instagram`, `tiktok`, `discord` masih placeholder; `profile.bio` masih placeholder.

## 5. Hasil `build`

`node tools/build.mjs` (dijalankan di salinan sementara agar pohon kerja tidak berubah): exit 0, 16 file dibangun. `README.md` dan `assets/` hasil build **identik** dengan yang ada di proyek. Semua `*.mjs` lolos `node --check`.

## 6. Hasil test

- `node tools/test.mjs`: **64 dijalankan, 64 lulus, 0 gagal, 0 dilewati**, exit code 0, sekitar 27 detik.
- Tiga run berturut-turut identik (64/64, exit 0, 26–27 detik); laporan run 1 dan 3 sama persis. Tidak ada direktori sementara tersisa.
- Ketergantungan network: **tidak ada**. Test 64 membuktikannya untuk proses utama dan child process. Suite juga dijalankan di bawah penjaga eksternal dalam mode jaringan *menolak* dan *menggantung*: keduanya 64/64, exit 0, 26 detik, nol permintaan nyata.
- Mutasi: mengembalikan test 50 ke versi tanpa stub membuat test 64 gagal dan menyebut 3 permintaan ke `visitor-badge.laobi.icu`.
- Jumlah test: 58 asli + 5 (tahap migrasi) + 1 (test 64) = 64.

## 7. Regression check

- Struktur direktori identik (93 file di sumber dan hasil, direktori sama).
- Pipeline lengkap (`generateCards`) dijalankan pada ZIP sumber dan hasil akhir dengan data uji identik pada dua skenario (`plain`, `mixed`): `rank.svg`, `career.svg`, `range.svg`, `status.json`, serta angka (total, kalender harian, streak, rank) **identik byte per byte**. Tidak ada secret atau detail privat di keluaran.
- Desain, SVG, Spotify, Views (produksi), workflow, footer, konfigurasi: tidak berubah.

## 8. Status verifikasi kontribusi publik dan privat

Terbukti oleh tes (dengan server GitHub tiruan): kalender gabungan publik + privat, total dihitung sekali, kalender harian, streak (termasuk kabisat, pergantian tahun, hari ini kosong), verifikasi akun lewat `/user` dan `viewer`, verifikasi scope lewat `X-OAuth-Scopes`, kelengkapan kalender, rentang tanggal, konsistensi total, penolakan data tidak valid, dan gerbang publish (`verify-dist`). Hanya hitungan yang diminta; tidak ada nama repository, URL, atau commit message privat yang diminta, disimpan, digambar, atau dicatat (test 48 dan 56).

`status.json` hanya membuktikan **akun dan scope token terverifikasi** (`accountVerified`, `tokenScopeVerified`) dan jendela tanggal. Itu **bukan** bukti bahwa pengaturan "Include private contributions on my profile" aktif; sistem tidak mengklaimnya dan `INSTALLATION.md` (bagian F2) tetap menjelaskan bahwa pengaturan itu harus diaktifkan pemilik profil dan tidak dapat dibaca lewat API.

## 9. Belum dapat diverifikasi

- **Semua tes memakai server GitHub tiruan.** Dari lingkungan ini `api.github.com` ditolak proxy (HTTP 403) dan tidak ada token Anda. Integrasi live belum terverifikasi.
- Apakah kontribusi privat muncul di angka asli: bergantung pada pengaturan profil dan `CONTRIBUTIONS_TOKEN` classic `read:user` milik akun Anda.
- Cakupan sebenarnya `totalCommitContributions` (publik saja atau lebih): tidak dinyatakan GitHub; bukti yang ada hanya dokumentasi. Cara memeriksa: bandingkan angka COMMITS dengan jumlah commit publik Anda dalam setahun, dengan dan tanpa aktivitas di repository privat.
- Perilaku batas minggu pada kalender asli dan `startedAt` tahun pertama (lihat `MIGRATION-REPORT.md`).
- Layanan visitor counter sebenarnya tidak lagi diuji sama sekali oleh suite; perilaku produksinya tidak berubah dan tetap tidak memblokir publish saat gagal.
