-- ─────────────────────────────────────────────────────────────
-- 000002_password_history.up.sql
-- Riwayat perubahan password akun pegawai
-- ─────────────────────────────────────────────────────────────

CREATE TABLE password_history (
    id          SERIAL PRIMARY KEY,
    pegawai_id  INTEGER NOT NULL REFERENCES pegawai(id) ON DELETE CASCADE,
    changed_by  INTEGER REFERENCES pegawai(id) ON DELETE SET NULL,
    aksi        VARCHAR(20) NOT NULL
                CHECK (aksi IN ('dibuat', 'ubah_sendiri', 'ubah_admin', 'reset_admin')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_password_history_pegawai
    ON password_history (pegawai_id, created_at DESC);
