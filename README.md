# Webcam Spectrophotometer — Real-time Optical Analysis

Aplikasi spektrofotometer berbasis web menggunakan kamera webcam sebagai sensor intensitas cahaya. Aplikasi ini dirancang untuk mengukur spektrum intensitas cahaya, transmitansi (%T), dan absorbansi (A) secara real-time dari larutan sampel dengan melakukan serangkaian percobaan (9 kali ulangan).

---

## Fitur Utama

- **Live Sensor Feed**: Streaming video webcam secara real-time disertai visualisasi Region of Interest (ROI) pada bagian tengah layar.
- **Real-time Readings**: Deteksi otomatis nilai intensitas cahaya (dalam satuan Lux) dan panjang gelombang (dalam nanometer) dari ROI.
- **Modular Experiment Flow**: Panduan terintegrasi untuk melakukan 9 tahap percobaan:
  1. **Kuvet Kosong** (3 kali ulangan) — Baseline correction.
  2. **Aquabidest / $I_0$** (3 kali ulangan) — Intensitas referensi.
  3. **Larutan Sampel / $I$** (3 kali ulangan) — Intensitas sampel.
- **Kalkulasi Otomatis**: Menghitung rata-rata intensitas masing-masing kelompok, transmitansi ($T = \frac{I}{I_0} \times 100\%$), serta absorbansi ($A = -\log_{10}(\frac{I}{I_0})$) per panjang gelombang.
- **Eksport Data Lengkap**:
  - Ekspor data spektrum mentah per percobaan ke Excel (`.xlsx`).
  - Ekspor hasil analisis transmitansi dan absorbansi lengkap ke Excel (`.xlsx`).
  - Perekaman video otomatis setiap percobaan ke format `.mp4` (H.264) untuk peninjauan kembali.

---

## Struktur Proyek (Modular)

Proyek ini telah direfaktor menjadi beberapa modul terpisah untuk kemudahan pemeliharaan:

```text
spektrofotometer/
│
├── app/
│   ├── app.py           # Entry point utama FastAPI server & router.
│   ├── config.py        # Konstanta konfigurasi percobaan & path sistem.
│   ├── state.py         # Pengelola state global aplikasi & logika matematika transmitansi.
│   ├── camera.py        # Pengendali webcam (OpenCV), kalkulasi ROI, dan video writer.
│   ├── exporter.py      # Pengelola pembuatan dokumen laporan Excel (openpyxl).
│   │
│   ├── static/          # Aset statis web (CSS, JS, dan grafik).
│   ├── templates/       # Template HTML (Jinja2).
│   └── recordings/      # Folder tempat penyimpanan video MP4 hasil rekaman percobaan.
│
├── requirements.txt     # Daftar pustaka / library Python yang dibutuhkan.
└── README.md            # Dokumentasi panduan penggunaan proyek.
```

---

## Persyaratan Sistem & Instalasi

### 1. Prasyarat
Pastikan sistem Anda sudah terinstal **Python 3.8+** dan kamera webcam eksternal terhubung di port USB.

### 2. Instalasi Dependensi
Buka terminal/command prompt pada direktori utama proyek (`spektrofotometer/`) lalu jalankan perintah berikut:

```bash
pip install -r requirements.txt
```

---

## Cara Menjalankan Aplikasi

Jalankan perintah berikut pada direktori utama proyek (`spektrofotometer/`):

```bash
python app/app.py
```

Setelah server aktif, buka web browser Anda dan akses alamat berikut:
```text
http://localhost:8000/
```

---

## Alur Percobaan di Dashboard

1. **Persiapan**: Tempatkan kuvet kosong pada spektrofotometer, lalu tekan tombol **Mulai Percobaan** untuk memulai ulangan pertama kelompok **Kuvet Kosong**.
2. **Perekaman**: Sistem akan merekam data secara real-time. Tekan **Stop** jika pengukuran dirasa sudah cukup stabil (ulangi hingga 3 kali ulangan).
3. **Referensi & Sampel**: Lanjutkan proses perekaman yang sama untuk kelompok **Aquabidest ($I_0$)** (3 kali) dan kelompok **Larutan Sampel ($I$)** (3 kali).
4. **Analisis**: Setelah total 9 percobaan selesai, dashboard secara otomatis akan menampilkan bagan grafik hasil analisis transmitansi (%T) lengkap beserta tombol ekspor berkas analisis Excel.
5. **Reset**: Gunakan tombol **Reset Semua** jika ingin mengosongkan seluruh data untuk memulai pengujian baru.
