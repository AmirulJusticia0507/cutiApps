# 🗓️ Aplikasi Pengajuan Cuti Pegawai

Sistem informasi pengajuan, verifikasi, dan pelaporan cuti pegawai berbasis web dengan autentikasi JWT, pembatasan hak akses berdasarkan **role** dan **OPD**, kalkulasi hari cuti otomatis, serta pengelolaan kuota cuti tahunan.

![Go](<https://img.shields.io/badge/Backend-Go%20%2B%20Gin-00ADD8?logo=go&logoColor=white>)
![Next.js](<https://img.shields.io/badge/Frontend-Next.js%20%2B%20Tailwind-000000?logo=nextdotjs&logoColor=white>)
![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![JWT](https://img.shields.io/badge/Auth-JWT-000000?logo=jsonwebtokens&logoColor=white)
![Docker](<https://img.shields.io/badge/Deploy-Docker%20Compose-2496ED?logo=docker&logoColor=white>)
![OpenAPI](<https://img.shields.io/badge/API-OpenAPI%20%2F%20Swagger-85EA2D?logo=swagger&logoColor=black>)

---

## 📑 Daftar Isi

- [Deskripsi](#-deskripsi)
- [Teknologi](#-teknologi)
- [Fitur Utama](#-fitur-utama)
- [Role &amp; Hak Akses](#-role--hak-akses)
- [Jenis Cuti](#-jenis-cuti)
- [Alur Status Pengajuan](#-alur-status-pengajuan)
- [Aturan Bisnis](#-aturan-bisnis)
- [PWA (Progressive Web App)](#-pwa-progressive-web-app)
- [Arsitektur Sistem](#-arsitektur-sistem)
- [Struktur Folder](#-struktur-folder)
- [Skema Database](#-skema-database)
- [Dokumentasi API](#-dokumentasi-api)
- [Data Seeder](#-data-seeder)
- [Menjalankan Aplikasi](#-menjalankan-aplikasi)
- [Docker Compose (Build, Push, Up)](#-docker-compose-build-push-up)
- [Environment Variables](#-environment-variables)
- [Testing](#-testing)
- [Aspek Penilaian](#-aspek-penilaian)

---

## 📖 Deskripsi

Aplikasi Pengajuan Cuti Pegawai adalah sistem internal pemerintahan daerah untuk mengelola cuti pegawai di lingkungan beberapa OPD (Organisasi Perangkat Daerah). Pegawai dapat mengajukan cuti secara online, admin kepegawaian memverifikasi pengajuan, dan seluruh data cuti dapat dilaporkan serta difilter sesuai kebutuhan.

Sistem ini menangani:

- Autentikasi berbasis **nomor WhatsApp + password** dengan token **JWT**.
- **CAPTCHA matematika** dan pembatasan percobaan login per IP.
- Pembatasan data berdasarkan **role** dan **OPD**.
- **Kalkulasi otomatis** jumlah hari cuti (hari kerja / hari kalender).
- **Validasi kuota** cuti tahunan.
- **Upload lampiran PDF** (maksimal 2 MB) untuk cuti sakit.
- **Workflow verifikasi** (setuju/tolak) oleh admin kepegawaian.
- **Laporan & filter** cuti.

---

## 🛠️ Teknologi

| Layer          | Teknologi                                   |
| -------------- | ------------------------------------------- |
| Backend        | Go (Golang) + Gin                           |
| Frontend       | Next.js + Tailwind CSS                      |
| Database       | PostgreSQL                                  |
| Autentikasi    | JWT (JSON Web Token) + bcrypt password hash |
| Dokumentasi    | OpenAPI (Swagger) + Postman / Bruno         |
| Kontainerisasi | Docker + Docker Compose                     |

---

## ✨ Fitur Utama

### 🔐 Autentikasi & Profil

- Login menggunakan **nomor WhatsApp** dan **password**, dilindungi **CAPTCHA matematika** sekali pakai (berlaku 2 menit).
- Token **JWT** untuk otorisasi setiap request.
- Endpoint `me` untuk mengambil profil user beserta **sisa kuota cuti**.
- Menu **profil user** di pojok kanan atas dashboard, termasuk **Ubah Password** mandiri (password lama diverifikasi; pengguna bebas menentukan panjang password baru dan sebaiknya memilih yang mudah diingat).
- Password awal akun diatur admin saat dibuat; pengguna disarankan segera menggantinya lewat menu profil.
- **Riwayat password** mencatat pembuatan akun, perubahan sendiri, perubahan admin, dan reset admin (tanpa menyimpan password lama).
- **Reset password oleh admin** mengatur password sementara ke 8 digit terakhir nomor WhatsApp lewat tombol **Reset** di Master Pegawai.

### 👥 Master Data Pegawai (Admin Kepegawaian)

- Tabel pegawai per OPD: **Nomor WhatsApp, Nama, OPD, Role, Sisa Kuota CT**.
- Operasi **CRUD** pegawai dan **reset password** per pegawai.
- Tombol **Cetak / PDF** untuk mencetak daftar pegawai (kop OPD, tanggal cetak, dan kolom tanda tangan) atau menyimpannya sebagai PDF lewat dialog cetak browser.

### 📝 Pengajuan Cuti (Pegawai & Admin)

- Form pengajuan dengan:
  - **OPD** otomatis (autocomplete, sesuai user; pegawai terkunci, admin dapat memilih pegawai di OPD-nya).
  - **Pegawai** terkunci untuk role pegawai; admin dapat memilih pegawai OPD-nya.
  - **Jenis cuti** + informasi **sisa kuota**.
  - **Tanggal awal & akhir** dengan **hitung jumlah hari otomatis**.
  - **Deteksi bentrok tanggal**: pengajuan ditolak bila tanggalnya beririsan dengan pengajuan lain pegawai yang sama (status pengajuan/disetujui).
  - **Upload PDF** (maks. 2 MB) yang **wajib & muncul khusus Cuti Sakit (CS)**.
  - Tombol submit dengan validasi form.

### ✅ Verifikasi Cuti (Admin Kepegawaian)

- Daftar pengajuan cuti sesuai OPD admin.
- **Filter**: pegawai, jenis cuti, dan status.
- **Preview lampiran PDF**.
- Aksi **Setujui** (status 2) / **Tolak** (status 3).
- Verifikasi berjalan dalam **satu transaksi database** (kunci baris, cek bentrok, potong kuota per tahun, ubah status) sehingga tidak ada kuota yang terpotong sebagian bila gagal.
- **Edit** pengajuan diperbolehkan **hanya saat status 1**.

### 📊 Laporan Cuti (Admin & Pegawai)

- Tabel laporan: **Nomor WhatsApp, Nama, OPD, Jenis Cuti, Tanggal Awal–Akhir, Jumlah Hari, Status, Preview Lampiran**.
- **Filter**: rentang tanggal, jenis cuti, status verifikasi, dan pegawai (khusus admin).
- Pegawai hanya melihat **data pribadi**.

---

## 🔑 Role & Hak Akses

| Kode  | Role                        | Hak Akses                                                                                                  |
| ----- | --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `1` | **Admin Kepegawaian** | Master data pegawai (CRUD), pengajuan cuti, verifikasi cuti, laporan semua pegawai 1 OPD, hapus pengajuan. |
| `2` | **Pegawai**           | Pengajuan cuti pribadi, edit pengajuan sendiri (status 1), laporan cuti pribadi.                           |

> **Catatan:** Admin kepegawaian hanya dapat mengelola & memverifikasi data pada **OPD-nya sendiri**.

### Daftar OPD

| Kode OPD | Nama OPD                                      |
| -------- | --------------------------------------------- |
| `145`  | Dinas Komunikasi Informatika dan Persandian   |
| `147`  | Dinas Kesehatan                               |
| `164`  | Dinas Pendidikan Pemuda dan Olahraga          |
| `159`  | Dinas Pemadam Kebakaran dan Penyelamatan      |

---

## 🏷️ Jenis Cuti

| Kode    | Nama                |  Kuota Tahunan  | Potong Kuota | Metode Hitung Hari    | Syarat Khusus                      |
| ------- | ------------------- | :--------------: | :----------: | --------------------- | ---------------------------------- |
| `CT`  | Cuti Tahunan        |        12        |    ✅ Ya    | Hari kerja (Sen–Jum) | –                                 |
| `CS`  | Cuti Sakit          | ∞ (tanpa batas) |   ❌ Tidak   | Hari kalender         | **Wajib upload PDF ≤ 2 MB** |
| `CAP` | Cuti Alasan Penting | ∞ (tanpa batas) |   ❌ Tidak   | Hari kerja (Sen–Jum) | –                                 |
| `CB`  | Cuti Besar          |        40        |    ✅ Ya    | Hari kerja (Sen–Jum) | –                                 |
| `CM`  | Cuti Melahirkan     |        90        |    ✅ Ya    | Hari kalender         | –                                 |

**Keterangan metode hitung:**

- **Hari kerja (Sen–Jum):** Sabtu & Minggu tidak dihitung.
- **Hari kalender:** seluruh hari dihitung termasuk Sabtu, Minggu, dan hari libur.

---

## 🔄 Alur Status Pengajuan

```mermaid
stateDiagram-v2
    [*] --> Pengajuan: Submit (status 1)
    Pengajuan --> Disetujui: Admin setujui (status 2)
    Pengajuan --> Ditolak: Admin tolak (status 3)
    Pengajuan --> Pengajuan: Edit (pemilik) / Hapus (admin)
    Ditolak --> [*]: Dapat dihapus admin
    Disetujui --> [*]: Final (tidak dapat dihapus)
```

| Status | Nama                | Deskripsi                                                                                  |
| :----: | ------------------- | ------------------------------------------------------------------------------------------ |
| `1` | **Pengajuan** | Baru diajukan, masih dapat **diedit** pemilik & **dihapus** admin.             |
| `2` | **Disetujui** | Kuota cuti **berkurang final**, data bersifat **final** (tidak dapat dihapus). |
| `3` | **Ditolak**   | Kuota **tidak berkurang**, data dapat **dihapus** admin kepegawaian.           |

---

## 📏 Aturan Bisnis

1. **Perhitungan hari otomatis** berdasarkan jenis cuti (hari kerja / hari kalender).
2. **Validasi kuota** dilakukan saat pengajuan & finalisasi persetujuan.
3. **Kuota berkurang final** hanya ketika status berubah menjadi **Disetujui (2)**.
4. **Edit** hanya diperbolehkan saat status **Pengajuan (1)**.
5. **Hapus** hanya oleh **Admin Kepegawaian**; status **Disetujui (2)** bersifat final.
6. **Lampiran PDF** wajib untuk **CS**, maksimal **2 MB**.
7. **Tanggal cuti tidak boleh bentrok** dengan pengajuan lain pegawai yang sama berstatus **Pengajuan (1)** atau **Disetujui (2)**; pengajuan **Ditolak (3)** tidak menghalangi.
8. Admin hanya dapat mengakses data pada **OPD-nya**.
9. Pegawai hanya dapat mengakses **data pribadi**.

---

## 📱 PWA (Progressive Web App)

Frontend dapat dipasang sebagai aplikasi di Android, iOS, dan desktop.

- `app/manifest.ts` — manifest (`/manifest.webmanifest`): nama, ikon, warna tema, dan shortcut.
- `public/sw.js` — service worker: cache aset statis, *network-first* untuk navigasi, fallback ke `/offline`.
- `app/offline/page.tsx` — halaman yang tampil saat tidak ada koneksi.
- `components/ServiceWorkerRegister.tsx` — registrasi service worker (hanya pada build production).
- `components/InstallAppButton.tsx` — tombol **Install Aplikasi** di menu profil.
- Ikon: `public/icons/*` dan `app/icon.png` (favicon).

> **Catatan:** service worker hanya aktif pada build **production** dan origin aman (**HTTPS** atau `localhost`). Request ke `/api/*` tidak pernah disimpan di cache agar data cuti tetap aman. Jika aset/strategi cache berubah, naikkan `CACHE_NAME` di `public/sw.js` agar cache lama dibersihkan.

---

## 🏗️ Arsitektur Sistem

```mermaid
flowchart LR
    U[User / Browser] -->|HTTPS| FE[Next.js Frontend]
    FE -->|REST API + JWT| BE[Go Gin Backend]
    BE -->|SQL| DB[(PostgreSQL)]
    BE -->|Simpan PDF| FS[(File Storage)]
```

- **Frontend** (Next.js + Tailwind) menyajikan UI per role.
- **Backend** (Go + Gin) menangani logika bisnis, autentikasi, dan validasi.
- **PostgreSQL** menyimpan seluruh data transaksi & referensi.
- **File Storage** menyimpan lampiran PDF cuti sakit.

---

## 📂 Struktur Folder

```text
cutiApps/
├── backend/                  # Go + Gin
│   ├── cmd/
│   │   └── server/
│   │       └── main.go
│   ├── internal/
│   │   ├── config/           # Konfigurasi env & DB
│   │   ├── database/         # Koneksi PostgreSQL
│   │   ├── auth/             # JWT & hashing password
│   │   ├── middleware/       # JWT, RBAC, OPD scope
│   │   ├── handler/          # HTTP handler (auth, pegawai, cuti, ...)
│   │   ├── service/          # Logika bisnis & perhitungan hari/kuota
│   │   ├── repository/       # Akses database
│   │   ├── model/            # Struct & entity
│   │   ├── router/           # Definisi route & RBAC
│   │   └── httpx/            # Helper response JSON
│   ├── migrations/           # SQL migration
│   ├── seeders/              # Data seeder
│   ├── docs/                 # OpenAPI / Swagger
│   ├── Dockerfile
│   └── go.mod
├── frontend/                 # Next.js + Tailwind
│   ├── app/
│   │   ├── login/
│   │   ├── (dashboard)/
│   │   │   ├── dashboard/
│   │   │   ├── pegawai/
│   │   │   ├── pengajuan/
│   │   │   ├── verifikasi/
│   │   │   ├── laporan/
│   │   │   └── layout.tsx
│   │   ├── layout.tsx
│   │   └── globals.css
│   ├── components/           # Modal, badge status, tombol lampiran
│   ├── lib/                  # API client, auth helper, format tanggal
│   ├── public/
│   ├── Dockerfile
│   └── package.json
├── docs/
│   ├── postman/              # Postman collection + environment
│   └── bruno/                # Bruno collection + environment
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## 🗄️ Skema Database

```mermaid
erDiagram
    OPD ||--o{ PEGAWAI : memiliki
    PEGAWAI ||--o{ CUTI : mengajukan
    JENIS_CUTI ||--o{ CUTI : kategori
    PEGAWAI ||--o{ KUOTA_CUTI : memiliki

    OPD {
        int id PK
        string kode
        string nama
    }
    JENIS_CUTI {
        int id PK
        string kode
        string nama
        int kuota_tahunan
        bool potong_kuota
        string metode_hitung
    }
    PEGAWAI {
        int id PK
        string nomor_wa UK
        string nama
        int opd_id FK
        int role
        string password_hash
        bool aktif
    }
    KUOTA_CUTI {
        int id PK
        int pegawai_id FK
        int jenis_cuti_id FK
        int tahun
        int kuota
        int terpakai
    }
    CUTI {
        int id PK
        int pegawai_id FK
        int opd_id FK
        int jenis_cuti_id FK
        date tanggal_awal
        date tanggal_akhir
        int jumlah_hari
        string alasan
        int status
        string lampiran_path
        int verified_by
        datetime verified_at
    }
```

### Tabel Utama

| Tabel          | Deskripsi                                                          |
| -------------- | ------------------------------------------------------------------ |
| `opd`        | Data referensi OPD.                                                |
| `jenis_cuti` | Data referensi jenis cuti beserta aturan kuota & hitung hari.      |
| `pegawai`    | Data pegawai sekaligus akun login (nomor WA, password hash, role, OPD; NIP lama opsional). |
| `kuota_cuti` | Kuota cuti per pegawai per jenis per tahun (kuota & terpakai).     |
| `cuti`       | Data pengajuan cuti, status, lampiran, dan jejak verifikasi.       |

---

## 📡 Dokumentasi API

Base URL: `http://localhost:18082/api`

Autentikasi: sertakan header `Authorization: Bearer <token>` untuk seluruh endpoint terproteksi.

Dokumentasi interaktif (OpenAPI/Swagger) tersedia di:

- Swagger UI (Docker Compose): `http://localhost:8081`
- File spec: `backend/docs/openapi.yaml` (juga disajikan backend di `http://localhost:8080/docs/openapi.yaml`)

Koleksi Postman/Bruno: `docs/postman/` & `docs/bruno/`.

Cara pakai singkat:

- **Postman**: Import `docs/postman/CutiApps.postman_collection.json` dan `docs/postman/CutiApps.postman_environment.json`, pilih environment *CutiApps Local*, lalu jalankan **Ambil CAPTCHA** sebelum **Login**. Request CAPTCHA menghitung jawaban dan menyimpan `{{captcha_token}}` + `{{captcha_answer}}` otomatis; token tersimpan ke `{{token}}` setelah login.
- **Bruno**: Buka folder `docs/bruno/`, pilih environment *Local*, lalu jalankan **Ambil CAPTCHA** (seq 1) sebelum **Login** (seq 2). Variabel `{{captcha_token}}`/`{{captcha_answer}}` dan `{{token}}` terisi otomatis.
- Ganti `baseUrl` bila backend berjalan di host/port lain. Login memakai nomor WhatsApp dan password sementara yang diatur saat akun dibuat.

### Ringkasan Endpoint

#### 🔐 Auth

| Method | Endpoint             | Deskripsi                                  | Akses  |
| ------ | -------------------- | ------------------------------------------ | ------ |
| GET    | `/api/auth/captcha`  | Buat soal CAPTCHA matematika (sekali pakai) | Publik |
| POST   | `/api/auth/login`    | Login (nomor WhatsApp + password + CAPTCHA) → JWT | Publik |
| GET    | `/api/auth/me`       | Profil user + sisa kuota                    | Auth   |
| PUT    | `/api/auth/password` | Ubah password sendiri                       | Auth   |
| GET    | `/api/auth/password/history` | Riwayat perubahan password sendiri  | Auth   |

Login dilindungi **CAPTCHA matematika** dan pembatasan percobaan per IP. Ambil soal lewat `GET /api/auth/captcha`, lalu kirim `captcha_token` beserta `captcha_answer` pada body login. Token hanya berlaku 2 menit dan langsung hangus setelah dipakai (benar maupun salah).

**Contoh Login**

```http
GET /api/auth/captcha
```

```json
{ "question": "7 - 2", "token": "3Xb9...Pq" }
```

```http
POST /api/auth/login
Content-Type: application/json

{
  "nomor_wa": "+6281328665984",
  "password": "password-sementara",
  "captcha_token": "3Xb9...Pq",
  "captcha_answer": 5
}
```

```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": 1,
    "nomor_wa": "+6281328665984",
    "nama": "Amri Dwi Hudaya",
    "role": 1,
    "opd": { "kode": "145", "nama": "Diskominfosan" },
    "sisa_kuota_ct": 7
  }
}
```

**Contoh Ubah Password**

```http
PUT /api/auth/password
Authorization: Bearer <token>
Content-Type: application/json

{
  "password_lama": "19940130",
  "password_baru": "password-baru-anda"
}
```

Setiap perubahan password (dibuat, diubah sendiri, diubah admin, atau direset admin) dicatat di `password_history` tanpa menyimpan password lama. Riwayat dapat dilihat lewat menu profil → **Riwayat Password** atau endpoint `GET /api/auth/password/history`.

#### 🗂️ Master Referensi

| Method | Endpoint            | Deskripsi         | Akses |
| ------ | ------------------- | ----------------- | ----- |
| GET    | `/api/opd`        | Daftar OPD        | Auth  |
| POST   | `/api/opd`        | Tambah data OPD   | Admin |
| GET    | `/api/jenis-cuti` | Daftar jenis cuti | Auth  |
| POST   | `/api/jenis-cuti` | Tambah jenis cuti | Admin |

#### 👥 Pegawai

| Method | Endpoint              | Deskripsi                    | Akses |
| ------ | --------------------- | ---------------------------- | ----- |
| GET    | `/api/pegawai`      | Daftar pegawai (1 OPD admin) | Admin |
| GET    | `/api/pegawai/{id}` | Detail pegawai               | Admin |
| POST   | `/api/pegawai`      | Tambah pegawai               | Admin |
| PUT    | `/api/pegawai/{id}` | Ubah pegawai                 | Admin |
| DELETE | `/api/pegawai/{id}` | Hapus pegawai                | Admin |
| POST   | `/api/pegawai/{id}/reset-password`   | Reset password ke 8 digit terakhir nomor WA | Admin |
| GET    | `/api/pegawai/{id}/password-history` | Riwayat password pegawai              | Admin |

#### 📝 Cuti

| Method | Endpoint                      | Deskripsi                             | Akses           |
| ------ | ----------------------------- | ------------------------------------- | --------------- |
| GET    | `/api/cuti`                 | Daftar/laporan cuti + filter          | Admin & Pegawai |
| GET    | `/api/cuti/{id}`            | Detail cuti                           | Admin & Pegawai |
| POST   | `/api/cuti`                 | Ajukan cuti (`multipart/form-data`) | Admin & Pegawai |
| PUT    | `/api/cuti/{id}`            | Edit cuti (hanya status 1)            | Admin & Pegawai |
| DELETE | `/api/cuti/{id}`            | Hapus cuti (bukan status 2)           | Admin           |
| GET    | `/api/cuti/{id}/lampiran`   | Preview/unduh lampiran PDF            | Admin & Pegawai |
| PATCH  | `/api/cuti/{id}/verifikasi` | Setujui (2) / Tolak (3)               | Admin           |

**Contoh Pengajuan Cuti (multipart/form-data)**

```http
POST /api/cuti
Authorization: Bearer <token>
Content-Type: multipart/form-data

pegawai_id=1
jenis_cuti_id=2
tanggal_awal=2026-01-05
tanggal_akhir=2026-01-07
alasan="Demam dan perlu istirahat"
lampiran=@surat_dokter.pdf
```

> `lampiran` **wajib** untuk jenis cuti **CS**, maksimal **2 MB**, format **PDF**.

**Contoh Verifikasi**

```http
PATCH /api/cuti/12/verifikasi
Authorization: Bearer <token>
Content-Type: application/json

{
  "status": 2,
  "catatan": "Disetujui"
}
```

**Query Parameter Laporan (`GET /api/cuti`)**

| Parameter           | Deskripsi                        |
| ------------------- | -------------------------------- |
| `tanggal_awal`    | Filter rentang tanggal (awal)    |
| `tanggal_akhir`   | Filter rentang tanggal (akhir)   |
| `jenis_cuti`      | Filter jenis cuti (kode)         |
| `status`          | Filter status verifikasi (1/2/3) |
| `pegawai_id`      | Filter pegawai (khusus admin)    |
| `page`, `limit` | Pagination                       |

---

## 🌱 Data Seeder

Seeder menyediakan data awal untuk pengujian:

- **OPD**: 145 Diskominfosan, 147 Dinas Kesehatan, 164 Disdikpora, 159 Dinas Pemadam Kebakaran dan Penyelamatan.
- **Jenis Cuti**: CT, CS, CAP, CB, CM sesuai tabel [Jenis Cuti](#-jenis-cuti).
- **18 akun WhatsApp** pada OPD 145: login memakai nomor WhatsApp dan password sementara yang diatur saat seed. Ganti password tiap akun setelah login pertama.
- **Kuota cuti**: kuota tahunan CT = 12, CB = 40, CM = 90 untuk tahun berjalan, dengan `terpakai` awal sesuai data seeder.

### Akun Awal OPD Informatika

| Nomor WhatsApp (login) | Nama | OPD | Role |
| ---------------------- | ---- | --- | ---- |
| `+6282134402383` | Amirul Putra Justicia | 145 | Admin Kepegawaian |
| `+6281328665984` | Amri Dwi Hudaya | 145 | Admin Kepegawaian |
| `+6281277652477` | Aditya Gusti Mandala Putra | 145 | Pegawai |
| `+6282238406517` | Alif Dewantoro | 145 | Pegawai |
| `+6282213247456` | Arief Budi Prasetyo | 145 | Pegawai |
| `+6285155012387` | Sipatanjana | 145 | Pegawai |
| `+628122640175` | Berlian Rezki Wijayanti | 145 | Pegawai |
| `+62895380607760` | Binta Wahyu Wicaksono | 145 | Pegawai |
| `+6282247776646` | Muhammad Ilham Pradanto | 145 | Pegawai |
| `+6281327023563` | Muhammad Farhan Juna | 145 | Pegawai |
| `+6285172342403` | Anggin Megantara | 145 | Pegawai |
| `+6281903874977` | Dzikri Noval Saputra | 145 | Pegawai |
| `+6287871882002` | Felda Putri Widya Rachmawati | 145 | Pegawai |
| `+6289674555439` | Yuda Nur Fadillah | 145 | Pegawai |
| `+6282233229091` | Ahilla Haffat Kammala | 145 | Pegawai |
| `+6285177116077` | Lussy Ilka Sukmawati | 145 | Pegawai |
| `+6282132588958` | Al Hazir Akbar | 145 | Pegawai |
| `+6282220945823` | Dian Ghazy Alfuadi | 145 | Pegawai |

Seeder lokal menjalankan referensi, data demo lama (dinonaktifkan), dan 18 akun nomor WA. Isi `INITIAL_PASSWORD` pada `.env`, lalu jalankan `docker compose --profile local-db up -d`.

---

## 🚀 Menjalankan Aplikasi

### Prasyarat

- Go 1.26+
- Node.js 20+
- PostgreSQL 16+
- Docker & Docker Compose (opsional)

### 1) Backend

Untuk PostgreSQL terkelola seperti Neon, isi `DATABASE_URL` dan `INITIAL_PASSWORD` pada `.env` root repo. `INITIAL_PASSWORD` dipakai bersama untuk 18 akun awal; setelah login, setiap pegawai sebaiknya menggantinya. URL dipakai langsung oleh backend, termasuk TLS (`sslmode=require`). Jangan commit `.env`. File Compose cloud berdiri sendiri agar tidak meminta konfigurasi database lokal. Migrasikan skema dengan `docker compose -f docker-compose.cloud.yml run --rm migrate-cloud`, lalu isi akun awal dengan `docker compose -f docker-compose.cloud.yml run --rm seed-cloud`. Untuk database lokal, `docker compose --profile local-db up -d` menjalankan migrasi dan seed.

**Dengan Go-Task (disarankan):**

```bash
cd backend
task dev          # hot reload via Air
# atau
task run          # jalankan tanpa hot reload
```

Task otomatis memuat konfigurasi dari `.env` di root repo. Perintah lain: `task build`, `task start`, `task test`, `task fmt`, `task vet`, `task tidy`.

> `task dev` mengunduh Air secara otomatis lewat `go run` saat pertama kali dijalankan, jadi tidak perlu instalasi global.

**Manual:**

```bash
cd backend
go mod download
go run ./cmd/server
```

Sesuaikan environment (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`, dst.) bila tidak memakai nilai default.
Atau isi `DATABASE_URL=postgresql://...` untuk koneksi managed PostgreSQL; nilai ini mengesampingkan konfigurasi `DB_*`.

Backend berjalan di `http://localhost:8080`.

### 2) Frontend

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Frontend berjalan di `http://localhost:3000`.

---

## 🐳 Docker Compose (Build, Push, Up)

### Struktur `docker-compose.yml`

Service utama: `db` (PostgreSQL lokal, profil `local-db`), `migrate` dan `seeder` (profil `local-db`), `swagger` (Swagger UI), `backend` (Go), `frontend` (Next.js). `docker-compose.cloud.yml` menyediakan `migrate-cloud` dan `seed-cloud` untuk Neon.

Seluruh service hanya di-bind ke `127.0.0.1`. Database dapat diakses dari host pada `localhost:5433` (port host diatur `DB_PORT`, dipilih 5433 agar tidak bentrok dengan PostgreSQL lokal di 5432).

> Password & secret dibaca dari `.env`. Salin `.env.example` menjadi `.env`, lalu ganti `DB_PASSWORD` dan `JWT_SECRET` dengan nilai acak. Backend menolak berjalan jika masih memakai nilai bawaan.

### Build image

```bash
docker compose build
```

### Jalankan (up)

```bash
docker compose up -d
```

Akses:

- Frontend: `http://localhost:3000`
- Backend (health & API): `http://localhost:8080`
- Swagger UI: `http://localhost:8081`
- OpenAPI JSON/YAML: `http://localhost:8080/docs/openapi.yaml`

### Push image ke registry

```bash
# Login ke registry (contoh Docker Hub)
docker login

# Tag & push
docker tag cutiapps-backend  <registry>/cutiapps-backend:latest
docker tag cutiapps-frontend <registry>/cutiapps-frontend:latest
docker push <registry>/cutiapps-backend:latest
docker push <registry>/cutiapps-frontend:latest
```

### Perintah berguna

```bash
docker compose logs -f          # lihat log
docker compose down             # hentikan & hapus container
docker compose down -v          # hentikan & hapus volume (reset DB)
docker compose ps               # status service
```

---

## ⚙️ Environment Variables

### Backend (`.env`)

```env
APP_PORT=18082
DATABASE_URL=
INITIAL_PASSWORD=<password-sementara-minimal-8-karakter>
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=<password-database-acak-dan-panjang>
DB_NAME=cutiapps
JWT_SECRET=<secret-acak-minimal-32-karakter>
JWT_EXPIRE_HOURS=8
DB_SSLMODE=disable
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
UPLOAD_DIR=./uploads
MAX_UPLOAD_MB=2
```

### Frontend (`.env.local`)

```env
NEXT_PUBLIC_API_URL=http://localhost:18082/api
```

---

## 🧪 Testing

```bash
# Backend unit & integration test
cd backend
go test ./...

# Frontend type check & build
cd frontend
npm run build
```

Skenario uji utama:

- Login & validasi token JWT (termasuk CAPTCHA sekali pakai dan rate limit percobaan login).
- Perhitungan hari CT/CS/CAP/CB/CM.
- Validasi kuota & pengurangan kuota saat disetujui.
- Penolakan pengajuan dengan tanggal **bentrok** (HTTP 409).
- Verifikasi transaksional: gagal potong kuota → status tidak berubah.
- Upload PDF wajib untuk CS & batas 2 MB.
- Edit hanya status 1, hapus oleh admin, status 2 final.
- Pembatasan akses role & OPD.

Unit test backend mencakup:

- `internal/service/date_test.go` — `HitungHari` (hari kerja vs hari kalender, akhir pekan, lintas bulan, tahun kabisat, rentang terbalik) dan `ValidRentang`.
- `internal/service/kuota_test.go` — `SisaKuota` (tidak pernah negatif) dan `KuotaCukup` (termasuk jenis cuti tanpa potong kuota).
- `internal/service/periode_test.go` — `Bentrok` (irisan inklusif) dan `SebaranHari` (pemecahan hari per tahun kalender).
- `internal/auth/captcha_test.go` — CAPTCHA sekali pakai, jawaban salah, token tak dikenal, dan soal tidak pernah negatif.
- `internal/middleware/security_test.go` — rate limit login per IP, isolasi antar-IP, dan reset setelah login berhasil.

---

## 🏆 Aspek Penilaian

| Aspek                                    | Bobot | Fokus                                                                            |
| ---------------------------------------- | :---: | -------------------------------------------------------------------------------- |
| **Fungsionalitas & Logika Bisnis** |  30%  | Semua fungsi berjalan lancar, auto hitung hari, validasi kuota.                  |
| **Kualitas UI/UX**                 |  25%  | Tampilan nyaman & modern, sesuai role, form responsif, pesan sukses/error jelas. |
| **Keamanan & Hak Akses**           |  15%  | JWT, hashing password (bcrypt), CAPTCHA & rate limit login, pembatasan akses role & OPD. |
| **Dokumentasi API**                |  15%  | Postman Collection / Bruno, OpenAPI.                                             |
| **Kerapian Kode**                  |  15%  | Struktur folder bersih, konsisten, mudah dipelihara.                             |

---

## 📄 Lisensi

Proyek ini dibuat untuk keperluan internal. Silakan sesuaikan lisensi sesuai kebutuhan instansi.
