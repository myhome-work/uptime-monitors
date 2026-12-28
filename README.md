# Uptime & API Monitoring Dashboard

Dashboard pemantauan ketersediaan (*uptime*) dan waktu respons (*latency*) untuk website maupun endpoint API secara real-time. Dibangun dengan backend **Go**, database **PostgreSQL (Neon)**, dan frontend **TypeScript** + **Chart.js**.

---

## Fitur Utama

* **Manajemen Monitor (CRUD):** Tambah, lihat, dan hapus target URL/API yang ingin dipantau.
* **Background Worker (Go):** Pengecekan status HTTP dan latensi secara otomatis di latar belakang.
* **Grafik Riwayat Latensi:** Visualisasi waktu respons secara interaktif menggunakan Chart.js.
* **Pause / Resume:** Jeda atau lanjutkan pemantauan untuk target tertentu tanpa menghapus riwayat datanya.
* **Banner Alert Interaktif:** Notifikasi visual langsung saat ada layanan yang mengalami gangguan (*down*).
* **Alarm Audio (*Beep*):** Peringatan suara berulang menggunakan Web Audio API ketika monitor terdeteksi tidak aktif.

---

## Teknologi yang Digunakan

* **Backend:** Go (Golang), Dockerfile
* **Database:** PostgreSQL (Neon Cloud)
* **Frontend:** HTML, CSS, TypeScript, Chart.js, Web Audio API
* **Containerization:** Docker

---

## Struktur Proyek

```text
uptime-monitor/
├── backend/
│   ├── Dockerfile
│   └── main.go
├── frontend/          # (atau file build TypeScript)
├── init.sql           # Skema tabel monitors & heartbeats
└── README.md
