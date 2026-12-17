UPDATE kuota_cuti kc
SET terpakai = kc.terpakai + reset_totals.hari
FROM (
    SELECT kuota_cuti_id, SUM(perubahan_hari)::INTEGER AS hari
    FROM transaksi_kuota
    WHERE jenis_transaksi = 'reset'
    GROUP BY kuota_cuti_id
) reset_totals
WHERE kc.id = reset_totals.kuota_cuti_id;

DELETE FROM transaksi_kuota WHERE jenis_transaksi = 'reset';

ALTER TABLE transaksi_kuota
    DROP CONSTRAINT transaksi_kuota_jenis_transaksi_check,
    DROP CONSTRAINT transaksi_kuota_perubahan_hari_check;

ALTER TABLE transaksi_kuota
    ADD CONSTRAINT transaksi_kuota_jenis_transaksi_check
        CHECK (jenis_transaksi IN ('saldo_awal', 'pemakaian')),
    ADD CONSTRAINT transaksi_kuota_perubahan_hari_check
        CHECK (perubahan_hari < 0);
