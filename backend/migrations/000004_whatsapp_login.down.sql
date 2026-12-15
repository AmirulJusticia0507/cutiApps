DROP INDEX IF EXISTS uq_pegawai_nomor_wa;

UPDATE pegawai SET nip = nomor_wa WHERE nip IS NULL AND nomor_wa IS NOT NULL;

ALTER TABLE pegawai
    DROP COLUMN IF EXISTS nomor_wa;
