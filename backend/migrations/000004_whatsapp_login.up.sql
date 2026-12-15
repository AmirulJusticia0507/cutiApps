ALTER TABLE pegawai
    ALTER COLUMN nip DROP NOT NULL,
    ADD COLUMN nomor_wa VARCHAR(20);

CREATE UNIQUE INDEX uq_pegawai_nomor_wa
    ON pegawai (nomor_wa)
    WHERE nomor_wa IS NOT NULL;
