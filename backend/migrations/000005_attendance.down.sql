DROP TABLE IF EXISTS presensi;
DROP TABLE IF EXISTS presensi_tantangan;
DROP TABLE IF EXISTS pegawai_biometrik;
ALTER TABLE opd
    DROP CONSTRAINT IF EXISTS ck_opd_radius_presensi,
    DROP CONSTRAINT IF EXISTS ck_opd_lokasi_kantor,
    DROP COLUMN IF EXISTS radius_presensi_meter,
    DROP COLUMN IF EXISTS lokasi_kantor_lng,
    DROP COLUMN IF EXISTS lokasi_kantor_lat;
