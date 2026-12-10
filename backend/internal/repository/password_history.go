package repository

import (
	"context"
	"database/sql"

	"cutiapps/backend/internal/model"
)

type PasswordHistoryRepo struct{ db *sql.DB }

func NewPasswordHistoryRepo(db *sql.DB) *PasswordHistoryRepo { return &PasswordHistoryRepo{db: db} }

// Add mencatat satu peristiwa perubahan password.
// Aksi: 'dibuat' | 'ubah_sendiri' | 'ubah_admin' | 'reset_admin'.
func (r *PasswordHistoryRepo) Add(ctx context.Context, pegawaiID int, changedBy *int, aksi string) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO password_history (pegawai_id, changed_by, aksi) VALUES ($1,$2,$3)`,
		pegawaiID, changedBy, aksi,
	)
	return err
}

// ListByPegawai mengambil riwayat perubahan password terbaru milik satu pegawai.
func (r *PasswordHistoryRepo) ListByPegawai(ctx context.Context, pegawaiID int) ([]model.PasswordHistory, error) {
	rows, err := r.db.QueryContext(ctx, `
SELECT ph.id, ph.pegawai_id, ph.changed_by, COALESCE(p.nama, ''), ph.aksi,
       to_char(ph.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
FROM password_history ph
LEFT JOIN pegawai p ON p.id = ph.changed_by
WHERE ph.pegawai_id = $1
ORDER BY ph.created_at DESC, ph.id DESC`, pegawaiID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []model.PasswordHistory{}
	for rows.Next() {
		var h model.PasswordHistory
		if err := rows.Scan(&h.ID, &h.PegawaiID, &h.ChangedBy, &h.ChangedByNama, &h.Aksi, &h.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}
