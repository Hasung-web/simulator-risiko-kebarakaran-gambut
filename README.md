# Simulator Risiko Kebakaran Gambut 

Proyek UAS **Sistem Informasi Kehutanan** (Politeknik Pertanian Negeri Samarinda).
Aplikasi web statis yang mengubah data sensor harian lahan gambut Sabangau menjadi kelas risiko kebakaran yang mudah dipahami.

- **URL aplikasi (Vercel):** _isi setelah deploy_
- **URL github(repository):**https://github.com/Hasung-web/simulator-risiko-kebarakaran-gambut 

> ⚠️ Aplikasi ini proyek belajar dan **bukan alat peringatan dini resmi**.

## Fitur (W1–W6)

| Kode | Fitur | Di mana |
|---|---|---|
| Konsep | Simulator slider + peta kelas WT × hujan + riwayat kelas harian | Tab *Simulator* |
| W1 | Tabel dan grafik deret waktu, hari data hilang ditandai | Tab *Data & Imputasi* |
| W2 | Imputasi: interpolasi linier, spline kubik alami, k-NN temporal; asli vs imputasi di grafik | Tab *Data & Imputasi* |
| W3 | Sembunyikan 10% nilai diketahui (berbenih, diulang), RMSE dan MAPE per metode | Tab *Evaluasi* |
| W4 | Proyeksi WT h = 4 hari: regresi linier, rata-rata bergerak, exponential smoothing; dipilih lewat uji mundur | Tab *Proyeksi* |
| W5 | Empat kelas risiko dengan aturan transparan + rekomendasi tindakan | Tab *Aturan Risiko* |
| W6 | Metodologi, asumsi, keterbatasan, sitasi | Tab *Metodologi* |
| Bonus | Unggah CSV sendiri, ekspor hasil imputasi ke CSV, deteksi pencilan SM | Tab *Data & Imputasi* |

## Cara menjalankan

Tanpa build dan tanpa dependensi. Karena data dimuat dengan `fetch`, jalankan lewat server statis (bukan `file://`):

```bash
npx serve .          # atau: python3 -m http.server 8000
```

Uji hitungan (Node 18+): `node tests/run.mjs`

### Deploy ke Vercel (Hobby, gratis)
1. Push folder ini ke repositori GitHub **publik**.
2. Di vercel.com: *Add New → Project* → impor repositori. Framework preset: **Other**; tanpa build command dan output directory (biarkan kosong/root).
3. Deploy, lalu salin URL (`https://….vercel.app`) ke bagian atas README ini dan ke Edlink. Buka di jendela privat untuk memastikan bisa diakses tanpa login.

## Struktur

```
index.html  style.css
js/data.js      parser CSV (desimal koma), deteksi pencilan
js/impute.js    metode imputasi, RMSE/MAPE, evaluasi
js/forecast.js  proyeksi sederhana + uji mundur
js/risk.js      aturan klasifikasi risiko
js/charts.js    grafik garis SVG buatan sendiri
js/app.js       antarmuka
data/sabangau.csv   dataset dari dosen (192 hari, tidak diubah)
tests/run.mjs       tes otomatis
```

## Tangkapan layar

| Simulator (desktop) | Simulator (ponsel) |
|---|---|
| ![](screenshots/simulator-desktop.png) | ![](screenshots/simulator-mobile.png) |
| ![](screenshots/data-imputasi.png) | ![](screenshots/proyeksi.png) |

## Ringkasan satu halaman

**Data.** 192 hari. Hilang: WT, SM, dan hujan pada hari 114–116; suhu pada hari 145. Dugaan pencilan SM pada hari 184–189 (turun ke 12–25%), tetap dipakai kecuali dicentang.

**Metode imputasi terbaik** (WT, 10% disembunyikan, 200 ulangan, seed 42):

| Metode | RMSE (m) | MAPE |
|---|---|---|
| **Interpolasi linier** | **0,0285** | **1,93 %** |
| Spline kubik alami | 0,0331 | 2,43 % |
| k-NN temporal (k=4) | 0,0373 | 3,07 % |

Pada pola blok 3 hari berurutan, interpolasi linier juga terbaik (RMSE 0,0370 m; MAPE 3,00 %). Untuk SM, linier juga terbaik; untuk suhu, k-NN sedikit unggul. Angka dapat diulang lewat tab *Evaluasi*.

**Proyeksi.** Uji mundur memilih exponential smoothing (RMSE 0,0660 m) di atas regresi linier (0,0894 m), karena muka air melonjak mendadak saat hujan sehingga ekstrapolasi tren menambah galat.

**Aturan risiko** (buatan sendiri): kelas dasar dari WT (≥ −0,4 m Rendah; −0,6…−0,4 Sedang; −0,8…−0,6 Tinggi; < −0,8 Ekstrem), lalu SM < 50% → naik 1 kelas, hujan ≥ 0,03 → turun 1 kelas.

**Keterbatasan.** Satu lokasi, 192 hari, tanpa validasi terhadap kejadian kebakaran nyata; ambang SM dan hujan belum dikalibrasi; proyeksi tanpa prakiraan cuaca; satuan hujan tidak tercantum pada CSV; bukan alat resmi.

## Sumber dan pustaka

- Mahdiyasa et al. (2025), *Ecological Informatics*, doi:10.1016/j.ecoinf.2025.103532.
- Taufik et al. (2022), *Agricultural and Forest Meteorology*.
- Repositori peatfr (github.com/mellygsln/peatfr) — hanya sebagai rujukan alur keilmuan; kode **tidak** disalin, algoritma ditulis sendiri.
- Peraturan Pemerintah No. 57 Tahun 2016 (ambang muka air tanah −0,4 m).
- Syam'ani (2025), *Pemrosesan Citra Penginderaan Jauh Berbasis Python dan Google Earth Engine, Vol. 1*, ULM Press (Bab II.E–F, III.D, III.H, III.J).
- Tanpa pustaka pihak ketiga (grafik SVG, parser, dan perhitungan JavaScript murni).
- Alat bantu AI (Claude) dipakai membantu menulis kode; penulis bertanggung jawab memahami dan menjelaskannya.

Data : sabangau.csv