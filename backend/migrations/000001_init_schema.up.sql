-- ─────────────────────────────────────────────────────────────
-- 000001_init_schema.up.sql
-- Skema awal Aplikasi Pengajuan Cuti Pegawai
-- ─────────────────────────────────────────────────────────────

-- Dibutuhkan untuk hashing password (bcrypt) pada seeder
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Data referensi OPD
CREATE TABLE opd (
    id      SERIAL PRIMARY KEY,
    kode    VARCHAR(10)  NOT NULL UNIQUE,
    nama    VARCHAR(150) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Data referensi jenis cuti
CREATE TABLE jenis_cuti (
    id             SERIAL PRIMARY KEY,
    kode           VARCHAR(10)  NOT NULL UNIQUE,
    nama           VARCHAR(100) NOT NULL,
    kuota_tahunan  INTEGER      NOT NULL DEFAULT 0,  -- 0 = tanpa batas
    potong_kuota   BOOLEAN      NOT NULL DEFAULT false,
    metode_hitung  VARCHAR(20)  NOT NULL             -- 'hari_kerja' | 'hari_kalender'
                   CHECK (metode_hitung IN ('hari_kerja', 'hari_kalender')),
    wajib_lampiran BOOLEAN      NOT NULL DEFAULT false,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Pegawai sekaligus akun login
CREATE TABLE pegawai (
    id            SERIAL PRIMARY KEY,
    nip           VARCHAR(30)  NOT NULL UNIQUE,
    nama          VARCHAR(150) NOT NULL,
    opd_id        INTEGER      NOT NULL REFERENCES opd(id) ON DELETE RESTRICT,
    role          SMALLINT     NOT NULL DEFAULT 2 CHECK (role IN (1, 2)), -- 1 admin kepegawaian, 2 pegawai
    password_hash VARCHAR(255) NOT NULL,
    aktif         BOOLEAN      NOT NULL DEFAULT true,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_pegawai_opd ON pegawai(opd_id);

-- Kuota cuti per pegawai per jenis per tahun
CREATE TABLE kuota_cuti (
    id            SERIAL PRIMARY KEY,
    pegawai_id    INTEGER NOT NULL REFERENCES pegawai(id) ON DELETE CASCADE,
    jenis_cuti_id INTEGER NOT NULL REFERENCES jenis_cuti(id) ON DELETE RESTRICT,
    tahun         INTEGER NOT NULL,
    kuota         INTEGER NOT NULL DEFAULT 0,
    terpakai      INTEGER NOT NULL DEFAULT 0,
    UNIQUE (pegawai_id, jenis_cuti_id, tahun)
);

-- Pengajuan cuti
CREATE TABLE cuti (
    id             SERIAL PRIMARY KEY,
    pegawai_id     INTEGER     NOT NULL REFERENCES pegawai(id) ON DELETE RESTRICT,
    opd_id         INTEGER     NOT NULL REFERENCES opd(id) ON DELETE RESTRICT,
    jenis_cuti_id  INTEGER     NOT NULL REFERENCES jenis_cuti(id) ON DELETE RESTRICT,
    tanggal_awal   DATE        NOT NULL,
    tanggal_akhir  DATE        NOT NULL,
    jumlah_hari    INTEGER     NOT NULL CHECK (jumlah_hari > 0),
    alasan         TEXT,
    status         SMALLINT    NOT NULL DEFAULT 1 CHECK (status IN (1, 2, 3)), -- 1 pengajuan, 2 disetujui, 3 ditolak
    lampiran_path  VARCHAR(255),
    catatan_verifikasi TEXT,
    verified_by    INTEGER     REFERENCES pegawai(id) ON DELETE SET NULL,
    verified_at    TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (tanggal_akhir >= tanggal_awal)
);

CREATE INDEX idx_cuti_opd        ON cuti(opd_id);
CREATE INDEX idx_cuti_pegawai    ON cuti(pegawai_id);
CREATE INDEX idx_cuti_status     ON cuti(status);
CREATE INDEX idx_cuti_tanggal    ON cuti(tanggal_awal, tanggal_akhir);
