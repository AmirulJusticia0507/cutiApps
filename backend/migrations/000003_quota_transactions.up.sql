-- Buku transaksi untuk menelusuri perubahan pemakaian kuota cuti.
CREATE TABLE transaksi_kuota (
    id              BIGSERIAL PRIMARY KEY,
    kuota_cuti_id   INTEGER NOT NULL REFERENCES kuota_cuti(id) ON DELETE CASCADE,
    pegawai_id      INTEGER NOT NULL REFERENCES pegawai(id) ON DELETE CASCADE,
    jenis_cuti_id   INTEGER NOT NULL REFERENCES jenis_cuti(id) ON DELETE RESTRICT,
    tahun           INTEGER NOT NULL,
    cuti_id         INTEGER REFERENCES cuti(id) ON DELETE SET NULL,
    jenis_transaksi VARCHAR(20) NOT NULL
                    CHECK (jenis_transaksi IN ('saldo_awal', 'pemakaian')),
    perubahan_hari  INTEGER NOT NULL CHECK (perubahan_hari < 0),
    keterangan      TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_transaksi_kuota_saldo_awal
    ON transaksi_kuota (kuota_cuti_id)
    WHERE jenis_transaksi = 'saldo_awal';

CREATE UNIQUE INDEX uq_transaksi_kuota_cuti_tahun
    ON transaksi_kuota (cuti_id, tahun)
    WHERE cuti_id IS NOT NULL;

CREATE INDEX idx_transaksi_kuota_pegawai_tahun
    ON transaksi_kuota (pegawai_id, jenis_cuti_id, tahun, created_at DESC);

-- Saldo yang sudah terpakai sebelum buku transaksi tersedia tidak memiliki
-- riwayat pengajuan yang dapat dipercaya; catat sebagai saldo awal, bukan transaksi cuti.
INSERT INTO transaksi_kuota (
    kuota_cuti_id, pegawai_id, jenis_cuti_id, tahun,
    jenis_transaksi, perubahan_hari, keterangan
)
SELECT id, pegawai_id, jenis_cuti_id, tahun,
       'saldo_awal', -terpakai, 'Saldo pemakaian saat buku transaksi diaktifkan'
FROM kuota_cuti
WHERE terpakai > 0;
