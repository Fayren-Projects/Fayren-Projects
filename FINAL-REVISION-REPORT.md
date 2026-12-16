# FINAL-REVISION-REPORT: label COMMITS pada Career Card

Tanggal: 2026-12-16. Sumber: `Fayren-NIKKE-profile.zip` hasil tahap sebelumnya (tidak ada berkas baru di folder lampiran; ZIP itu juga yang berisi `FINAL-FIX-REPORT.md`). Tidak ada commit, push, atau perubahan pada repository GitHub.

## 1. Ringkasan revisi

Label baris COMMITS pada Career Card diubah dari `LAST YEAR · PUBLIC` menjadi `LAST YEAR · PUBLIC + PRIVATE`, sesuai permintaan pemilik, beserta `aria-label`, `<desc>`, komentar, dokumentasi, dan test 56 yang merujuk ke label itu. Query GraphQL, `lib/contributions.mjs`, dan seluruh sistem kontribusi tidak disentuh.

Audit implementasi (sebelum mengubah): query COMMITS adalah
`contributionsCollection(from:$from, to:$to) { totalCommitContributions }`. Query itu **tidak memiliki filter privasi** (berbeda dengan `repositories(... privacy:PUBLIC)` dan `repositoriesContributedTo(... privacy:PUBLIC)` di query yang sama), tidak meminta `restrictedContributionsCount`, dan tidak meminta nama/URL repository atau pesan commit. Jadi label baru **tidak bertentangan dengan cara query tertulis**.

Yang tetap perlu dinyatakan jujur: bahwa angka itu *benar-benar memuat* commit privat untuk token `read:user` **belum terbukti**. Dokumentasi GitHub mendefinisikan `totalCommitContributions` hanya sebagai "How many commits were made by the user in this time span", dan melaporkan kontribusi yang tidak dapat diakses pemanggil secara terpisah (`restrictedContributionsCount`, tidak diminta di sini). Karena itu semua teks pendukung (komentar, `INSTALLATION.md`) merumuskan label sebagai "apa yang GitHub hitung untuk akun Anda", bergantung pada pengaturan profil **Include private contributions on my profile** dan pada apa yang GitHub sertakan untuk token tanpa scope `repo`, dan menyatakan bahwa hal itu belum dikonfirmasi ke API asli. Revisi ini adalah keputusan pemilik; verifikasi live tetap menjadi tanggung jawab uji berikutnya (bagian 12).

## 2. File yang berubah

| File | Alasan |
|---|---|
| `.github/scripts/career-card.mjs` | Label baris COMMITS; `aria-label`; `<desc>`; komentar cakupan. Selain itu kode identik |
| `INSTALLATION.md` | Butir COMMITS pada "What the Personnel Record labels mean" diselaraskan dengan label baru |
| `tools/test.mjs` | Hanya test 56 (lihat bagian 6) |
| `MIGRATION-REPORT.md` | Satu butir yang menyebut label lama diperbarui |
| `FINAL-FIX-REPORT.md` | Satu catatan riwayat di bagian atas; isi laporan tidak diubah |
| `FINAL-REVISION-REPORT.md` | Baru (laporan ini) |

Tidak ada file dihapus. Tidak ada dependency baru. 94 file di sumber, 95 di hasil (laporan ini).

## 3. Label lama dan baru

| | Teks |
|---|---|
| Lama | `LAST YEAR · PUBLIC` |
| Baru | `LAST YEAR · PUBLIC + PRIVATE` |

Muat di baris tanpa mengubah tata letak: catatan berakhir sekitar x=374, kolom angka rata kanan di x=550 (diukur dengan metrik font yang dipakai kartu). Catatan label lain tidak berubah: `ALL TIME · PUBLIC` (pull request, issue), `PUBLIC REPOS` (bintang), `RECENT · PUBLIC` (contributed to), header `ACTIVITY: PUBLIC + PRIVATE // REPOS: PUBLIC`.

## 4. Perubahan `aria-label` dan `<desc>`

- `aria-label` lama: `... Public repositories only: 3 commits last year, 1 pull requests, 0 issues, ...`
- `aria-label` baru: `... 3 commits last year (public and private). Public repositories only: 1 pull requests, 0 issues, ...` (kalimat "Public repositories only" kini hanya mencakup yang memang publik).
- `<desc>`: `public commit, pull request, ...` menjadi `a last-year commit count (public and private), public pull request, issue, star and contributed-to counts, ...`.

## 5. Perubahan dokumentasi

- Komentar kepala `career-card.mjs`: baris COMMITS kini menjelaskan bahwa query tidak difilter privasi, label PUBLIC + PRIVATE, ketergantungan pada pengaturan profil dan perilaku GitHub untuk token `read:user`, dan bahwa porsi privat belum dicek ke API asli; hanya angka yang dibaca.
- `INSTALLATION.md`: butir COMMITS ditulis ulang dengan isi yang sama. Keterangan lama ("expected to count public repositories ... which is why the card says PUBLIC") dihapus karena bertentangan dengan label baru. Paragraf tentang pengaturan "Include private contributions on my profile" (bagian F2) tidak diubah.
- `MIGRATION-REPORT.md` dan `FINAL-FIX-REPORT.md`: hanya penunjuk riwayat; laporan lama tetap mencatat keadaan pada masanya.
- Tidak ada pencarian-dan-ganti global; setiap kemunculan dibaca dalam konteksnya.

## 6. Perubahan test (hanya test 56)

1. Ekspektasi catatan COMMITS: `LAST YEAR · PUBLIC + PRIVATE`.
2. Regex `aria-label` dan pemeriksaan `<desc>` disesuaikan.
3. Asersi "PRIVATE muncul tepat sekali" diganti menjadi "tepat dua kali: header dan catatan COMMITS", ditambah pemeriksaan bahwa baris PULL REQUESTS, ISSUES, STARS EARNED, CONTRIBUTED TO tidak menyebut PRIVATE.
4. Asersi baru dalam test yang sama (alasan: agar label tidak bisa menyimpang diam-diam dari query): bagian COMMITS pada query harus persis `contributionsCollection(from:$from, to:$to) { totalCommitContributions }` tanpa `privacy`, `restricted`, atau `PUBLIC`.

Tidak ada test ditambah, dihapus, atau dilewati. Test 50 dan 64 identik dengan versi sebelumnya (dibandingkan per blok); keduanya tetap berfungsi. Perbandingan per blok: dari 64 test, hanya test 56 yang berbeda.

Mutasi: mengembalikan label ke `PUBLIC` membuat test 56 gagal; menambahkan `restrictedContributionsCount` ke query COMMITS membuat test 48 dan 56 gagal.

## 7. Hasil `validate`

`node tools/validate.mjs`: **Configuration is valid**, exit 0. Lima peringatan konfigurasi yang sudah ada sebelumnya (nama pengguna sama dengan nama brand; `instagram`, `tiktok`, `discord`, `profile.bio` masih placeholder); tidak terkait revisi ini.

## 8. Hasil `build`

`node tools/build.mjs` (di salinan sementara): exit 0, 16 file dibangun. `README.md` dan `assets/` hasil build identik dengan yang ada di proyek. Semua `*.mjs` lolos `node --check`.

## 9. Hasil test

- `node tools/test.mjs`: **64 dijalankan, 64 lulus, 0 gagal, 0 dilewati**, exit code 0, 24–26 detik.
- Tiga run berturut-turut identik (64 baris PASS, 0 SKIP; laporan run 1 dan 3 sama persis); tidak ada direktori sementara tersisa.
- Test 64 tetap menegakkan larangan network: tidak ada permintaan yang mencapai `fetch` asli, di proses utama maupun child process. Test 50 tetap memakai stub di child process.
- Tidak ada informasi repository privat di keluaran: test 48 dan 56 lulus (tidak ada nama repository, URL, atau pesan commit yang diminta atau digambar).

## 10. Regression check (terhadap ZIP sumber)

- Struktur direktori identik; 94 file di sumber dan hasil sebelum laporan ini.
- Identik byte per byte: `assets/`, `lib/` (termasuk `contributions.mjs`), `config/`, `characters/`, `api/`, `.github/workflows/`, `README.md`, `package.json`, `vercel.json`, `rank-card.mjs`, `range-card.mjs`, `views-card.mjs`, `spotify-card.mjs`, `generate-cards.mjs`, `tools/build.mjs`, `validate.mjs`, `verify-dist.mjs`.
- `career-card.mjs`: setelah membuang baris komentar, hanya tiga baris kode berbeda (label, `aria-label`, `<desc>`).
- Pipeline kartu lengkap dijalankan pada sumber dan revisi dengan data uji identik, dua skenario: `rank.svg`, `range.svg`, `status.json`, dan angka (total, kalender harian, streak, rank) **identik byte per byte**. `career.svg` berbeda **hanya** pada tiga teks tadi (catatan COMMITS, `aria-label`, `<desc>`); tidak ada perubahan warna, ukuran, posisi, atau struktur. Test 58 (pin regresi tata letak) tetap lulus.

## 11. Konfirmasi: query dan sistem kontribusi tidak berubah

Semua query GraphQL identik dengan sumber (tidak ada baris kode query yang berubah). `lib/contributions.mjs`, kalender, total, streak, Rank, Simulation Room, agregasi publik + privat, verifikasi akun dan scope, validasi kalender, dan publish gate tidak disentuh. Scope token tetap `read:user`.

## 12. Keterbatasan

- **Semua tes memakai server GitHub tiruan.** Dari lingkungan ini `api.github.com` tidak terjangkau (HTTP 403 dari proxy) dan tidak ada token Anda. Integrasi live belum terverifikasi.
- **Isi sebenarnya angka COMMITS belum terbukti.** Apakah `totalCommitContributions` dengan token `read:user` menyertakan commit di repository privat tidak dinyatakan dokumentasi GitHub; hasilnya bisa saja hanya publik. Cara memeriksanya: jalankan workflow *Profile cards*, lalu bandingkan angka COMMITS dengan jumlah commit Anda setahun terakhir yang terlihat di profil GitHub (dengan pengaturan privat aktif), atau bandingkan sebelum dan sesudah melakukan commit di repository privat. Jika terbukti hanya publik, label dapat dikembalikan dengan mengubah tiga tempat: catatan baris COMMITS dan `aria-label` di `career-card.mjs`, serta test 56.
- `status.json` hanya membuktikan akun dan scope token terverifikasi; itu tidak membuktikan pengaturan "Include private contributions on my profile" aktif, dan sistem tidak mengklaimnya.
