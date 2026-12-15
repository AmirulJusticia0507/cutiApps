-- Initial WhatsApp login accounts for the Informatics Department (OPD 145).
-- Provide the shared initial password in the INITIAL_PASSWORD environment variable.
\getenv initial_password INITIAL_PASSWORD
BEGIN;

-- Legacy seeded accounts have no WhatsApp login, so preserve their history but disable sign-in.
UPDATE pegawai SET aktif = false, updated_at = now() WHERE nomor_wa IS NULL;

INSERT INTO pegawai (nomor_wa, nama, opd_id, role, password_hash, aktif)
SELECT v.nomor_wa, v.nama, o.id, v.role,
       crypt(:'initial_password', gen_salt('bf')), true
FROM (VALUES
    ('+6282134402383', 'Amirul Putra Justicia', 1),
    ('+6281328665984', 'Amri Dwi Hudaya', 1),
    ('+6281277652477', 'Aditya Gusti Mandala Putra', 2),
    ('+6282238406517', 'Alif Dewantoro', 2),
    ('+6282213247456', 'Arief Budi Prasetyo', 2),
    ('+6285155012387', 'Sipatanjana', 2),
    ('+628122640175', 'Berlian Rezki Wijayanti', 2),
    ('+62895380607760', 'Binta Wahyu Wicaksono', 2),
    ('+6282247776646', 'Muhammad Ilham Pradanto', 2),
    ('+6281327023563', 'Muhammad Farhan Juna', 2),
    ('+6285172342403', 'Anggin Megantara', 2),
    ('+6281903874977', 'Dzikri Noval Saputra', 2),
    ('+6287871882002', 'Felda Putri Widya Rachmawati', 2),
    ('+6289674555439', 'Yuda Nur Fadillah', 2),
    ('+6282233229091', 'Ahilla Haffat Kammala', 2),
    ('+6285177116077', 'Lussy Ilka Sukmawati', 2),
    ('+6282132588958', 'Al Hazir Akbar', 2),
    ('+6282220945823', 'Dian Ghazy Alfuadi', 2)
) AS v(nomor_wa, nama, role)
JOIN opd o ON o.kode = '145'
ON CONFLICT (nomor_wa) WHERE nomor_wa IS NOT NULL DO UPDATE SET
    nama = EXCLUDED.nama,
    opd_id = EXCLUDED.opd_id,
    role = EXCLUDED.role,
    password_hash = EXCLUDED.password_hash,
    aktif = true,
    updated_at = now();

INSERT INTO kuota_cuti (pegawai_id, jenis_cuti_id, tahun, kuota, terpakai)
SELECT p.id, jc.id, EXTRACT(YEAR FROM now())::int, jc.kuota_tahunan, 0
FROM pegawai p
CROSS JOIN jenis_cuti jc
WHERE p.nomor_wa IN (
    '+6282134402383', '+6281328665984', '+6281277652477', '+6282238406517',
    '+6282213247456', '+6285155012387', '+628122640175', '+62895380607760',
    '+6282247776646', '+6281327023563', '+6285172342403', '+6281903874977',
    '+6287871882002', '+6289674555439', '+6282233229091', '+6285177116077',
    '+6282132588958', '+6282220945823'
)
AND jc.potong_kuota = true
ON CONFLICT (pegawai_id, jenis_cuti_id, tahun) DO NOTHING;

INSERT INTO password_history (pegawai_id, changed_by, aksi)
SELECT p.id, NULL, 'dibuat'
FROM pegawai p
WHERE p.nomor_wa IN (
    '+6282134402383', '+6281328665984', '+6281277652477', '+6282238406517',
    '+6282213247456', '+6285155012387', '+628122640175', '+62895380607760',
    '+6282247776646', '+6281327023563', '+6285172342403', '+6281903874977',
    '+6287871882002', '+6289674555439', '+6282233229091', '+6285177116077',
    '+6282132588958', '+6282220945823'
)
AND NOT EXISTS (
    SELECT 1 FROM password_history ph
    WHERE ph.pegawai_id = p.id AND ph.aksi = 'dibuat'
);

COMMIT;
