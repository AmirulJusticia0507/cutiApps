ALTER TABLE opd
    ADD COLUMN lokasi_kantor_lat DOUBLE PRECISION,
    ADD COLUMN lokasi_kantor_lng DOUBLE PRECISION,
    ADD COLUMN radius_presensi_meter INTEGER NOT NULL DEFAULT 100,
    ADD CONSTRAINT ck_opd_lokasi_kantor CHECK (
        (lokasi_kantor_lat IS NULL AND lokasi_kantor_lng IS NULL)
        OR (lokasi_kantor_lat BETWEEN -90 AND 90 AND lokasi_kantor_lng BETWEEN -180 AND 180)
    ),
    ADD CONSTRAINT ck_opd_radius_presensi CHECK (radius_presensi_meter BETWEEN 10 AND 5000);

CREATE TABLE pegawai_biometrik (
    pegawai_id INTEGER PRIMARY KEY REFERENCES pegawai(id) ON DELETE CASCADE,
    template_terenkripsi BYTEA NOT NULL,
    versi_persetujuan VARCHAR(30) NOT NULL,
    disetujui_pada TIMESTAMPTZ NOT NULL,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
    diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE presensi_tantangan (
    id VARCHAR(32) PRIMARY KEY,
    pegawai_id INTEGER NOT NULL REFERENCES pegawai(id) ON DELETE CASCADE,
    aksi VARCHAR(16) NOT NULL CHECK (aksi IN ('daftar_wajah', 'masuk', 'pulang')),
    urutan TEXT[] NOT NULL,
    kedaluwarsa_pada TIMESTAMPTZ NOT NULL,
    digunakan_pada TIMESTAMPTZ
);
CREATE INDEX idx_presensi_tantangan_pegawai ON presensi_tantangan(pegawai_id, kedaluwarsa_pada);

CREATE TABLE presensi (
    id BIGSERIAL PRIMARY KEY,
    pegawai_id INTEGER NOT NULL REFERENCES pegawai(id) ON DELETE RESTRICT,
    opd_id INTEGER NOT NULL REFERENCES opd(id) ON DELETE RESTRICT,
    tanggal DATE NOT NULL,
    masuk_pada TIMESTAMPTZ,
    masuk_lat DOUBLE PRECISION,
    masuk_lng DOUBLE PRECISION,
    masuk_akurasi_meter DOUBLE PRECISION,
    masuk_jarak_kantor_meter DOUBLE PRECISION,
    masuk_kecocokan_wajah DOUBLE PRECISION,
    pulang_pada TIMESTAMPTZ,
    pulang_lat DOUBLE PRECISION,
    pulang_lng DOUBLE PRECISION,
    pulang_akurasi_meter DOUBLE PRECISION,
    pulang_jarak_kantor_meter DOUBLE PRECISION,
    pulang_kecocokan_wajah DOUBLE PRECISION,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
    diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (pegawai_id, tanggal),
    CHECK ((masuk_pada IS NULL) = (masuk_lat IS NULL)),
    CHECK ((pulang_pada IS NULL) = (pulang_lat IS NULL))
);
CREATE INDEX idx_presensi_opd_tanggal ON presensi(opd_id, tanggal DESC);
