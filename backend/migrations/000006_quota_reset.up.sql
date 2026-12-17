ALTER TABLE transaksi_kuota
    DROP CONSTRAINT transaksi_kuota_jenis_transaksi_check,
    DROP CONSTRAINT transaksi_kuota_perubahan_hari_check;

ALTER TABLE transaksi_kuota
    ADD CONSTRAINT transaksi_kuota_jenis_transaksi_check
        CHECK (jenis_transaksi IN ('saldo_awal', 'pemakaian', 'reset')),
    ADD CONSTRAINT transaksi_kuota_perubahan_hari_check
        CHECK (perubahan_hari <> 0);
