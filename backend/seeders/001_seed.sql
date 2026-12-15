-- ─────────────────────────────────────────────────────────────
-- 001_seed.sql
-- Data awal: OPD, jenis cuti, pegawai, dan kuota cuti
--
-- Login  : Username = NIP, password awal = 8 digit pertama NIP.
-- Hash   : bcrypt via pgcrypto
-- ─────────────────────────────────────────────────────────────

BEGIN;

-- ── OPD ──────────────────────────────────────────────────────
INSERT INTO opd (kode, nama) VALUES
    ('145', 'Dinas Komunikasi Informatika dan Persandian'),
    ('147', 'Dinas Kesehatan'),
    ('164', 'Dinas Pendidikan Pemuda dan Olahraga'),
    ('159', 'Dinas Pemadam Kebakaran dan Penyelamatan')
ON CONFLICT (kode) DO UPDATE SET nama = EXCLUDED.nama;

-- ── Jenis Cuti ───────────────────────────────────────────────
INSERT INTO jenis_cuti (kode, nama, kuota_tahunan, potong_kuota, metode_hitung, wajib_lampiran) VALUES
    ('CT',  'Cuti Tahunan',        12, true,  'hari_kerja',    false),
    ('CS',  'Cuti Sakit',           0, false, 'hari_kalender', true),
    ('CAP', 'Cuti Alasan Penting',  0, false, 'hari_kerja',    false),
    ('CB',  'Cuti Besar',          40, true,  'hari_kerja',    false),
    ('CM',  'Cuti Melahirkan',     90, true,  'hari_kalender', false)
ON CONFLICT (kode) DO NOTHING;

-- ── Pegawai (Login: NIP / Password: 8 digit pertama NIP) ─────
INSERT INTO pegawai (nip, nama, opd_id, role, password_hash)
SELECT v.nip, v.nama, o.id, v.role, crypt(left(v.nip, 8), gen_salt('bf'))
FROM (VALUES
    ('199401302019021001', 'JOKO ANWAR',    '145', 1),
    ('199110312019021003', 'ROBY DARWIS',   '145', 2),
    ('199309062011011001', 'ROCKY PUTIRAY', '145', 2),
    ('199011192019021002', 'SAMSUL BAHRI',  '145', 2),
    ('199704122015032001', 'TIKA PUTRI',    '145', 2),
    ('199201182016041006', 'DINA LARASATI', '145', 2),
    ('199405212019021005', 'BRAHIM RABAJ',  '145', 2),
    ('199410282010011003', 'SUTIKNO',       '147', 1),
    ('199710042019021001', 'CANDRA AJI',    '147', 2),
    ('199905272019032011', 'SITI ROHANA',   '164', 1),
    ('199202062020122017', 'MAHMUD',        '164', 2),
    ('199508172020121001', 'AGUS SANTOSO',  '159', 1),
    ('199603122021012002', 'RINA WIJAYA',   '159', 2)
) AS v(nip, nama, kode_opd, role)
JOIN opd o ON o.kode = v.kode_opd
ON CONFLICT (nip) DO UPDATE SET
    nama = EXCLUDED.nama,
    opd_id = EXCLUDED.opd_id,
    role = EXCLUDED.role,
    password_hash = EXCLUDED.password_hash,
    aktif = true,
    updated_at = now();

-- ── Kuota CT (Cuti Tahunan) tahun berjalan ───────────────────
-- kuota 12, terpakai sesuai data awal.
INSERT INTO kuota_cuti (pegawai_id, jenis_cuti_id, tahun, kuota, terpakai)
SELECT p.id, jc.id, EXTRACT(YEAR FROM now())::int, jc.kuota_tahunan, v.terpakai
FROM (VALUES
    ('199401302019021001',  5),
    ('199110312019021003',  0),
    ('199309062011011001',  2),
    ('199011192019021002', 10),
    ('199704122015032001',  8),
    ('199201182016041006',  5),
    ('199405212019021005',  1),
    ('199410282010011003',  1),
    ('199710042019021001',  5),
    ('199905272019032011',  8),
    ('199202062020122017', 12),
    ('199508172020121001',  3),
    ('199603122021012002',  0)
) AS v(nip, terpakai)
JOIN pegawai p ON p.nip = v.nip
JOIN jenis_cuti jc ON jc.kode = 'CT'
ON CONFLICT (pegawai_id, jenis_cuti_id, tahun) DO UPDATE SET
    kuota = EXCLUDED.kuota,
    terpakai = EXCLUDED.terpakai;

-- Catat saldo pemakaian awal agar dapat ditelusuri pada buku transaksi.
INSERT INTO transaksi_kuota (
    kuota_cuti_id, pegawai_id, jenis_cuti_id, tahun,
    jenis_transaksi, perubahan_hari, keterangan
)
SELECT kc.id, kc.pegawai_id, kc.jenis_cuti_id, kc.tahun,
       'saldo_awal', -kc.terpakai, 'Saldo pemakaian awal dari data seeder'
FROM kuota_cuti kc
WHERE kc.terpakai > 0
ON CONFLICT (kuota_cuti_id) WHERE jenis_transaksi = 'saldo_awal'
DO UPDATE SET
    pegawai_id = EXCLUDED.pegawai_id,
    jenis_cuti_id = EXCLUDED.jenis_cuti_id,
    tahun = EXCLUDED.tahun,
    perubahan_hari = EXCLUDED.perubahan_hari,
    keterangan = EXCLUDED.keterangan;

DELETE FROM transaksi_kuota tk
USING kuota_cuti kc, jenis_cuti jc
WHERE tk.kuota_cuti_id = kc.id
  AND kc.jenis_cuti_id = jc.id
  AND jc.kode = 'CT'
  AND kc.tahun = EXTRACT(YEAR FROM now())::int
  AND kc.terpakai = 0
  AND tk.jenis_transaksi = 'saldo_awal';

-- ── Kuota CB & CM tahun berjalan (terpakai 0) ────────────────
INSERT INTO kuota_cuti (pegawai_id, jenis_cuti_id, tahun, kuota, terpakai)
SELECT p.id, jc.id, EXTRACT(YEAR FROM now())::int, jc.kuota_tahunan, 0
FROM pegawai p
CROSS JOIN jenis_cuti jc
WHERE jc.kode IN ('CB', 'CM')
ON CONFLICT (pegawai_id, jenis_cuti_id, tahun) DO NOTHING;

COMMIT;
