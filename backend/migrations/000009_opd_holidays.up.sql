CREATE TABLE hari_libur (
    id BIGSERIAL PRIMARY KEY,
    opd_id INTEGER NOT NULL REFERENCES opd(id) ON DELETE CASCADE,
    tanggal DATE NOT NULL,
    nama VARCHAR(120) NOT NULL,
    jenis VARCHAR(30) NOT NULL CHECK (jenis IN ('Libur nasional', 'Cuti bersama')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (opd_id, tanggal)
);

CREATE INDEX hari_libur_opd_tanggal_idx ON hari_libur (opd_id, tanggal);
