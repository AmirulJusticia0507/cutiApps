package repository

import (
	"context"
	"database/sql"
	"time"
)

type PasskeyRepo struct{ db *sql.DB }

type PasskeyCredentialRecord struct {
	ID               []byte
	CredentialCipher []byte
	CreatedAt        time.Time
}

type PasskeySessionRecord struct {
	PegawaiID int
	Data      []byte
	Origin    string
	RPID      string
}

func NewPasskeyRepo(db *sql.DB) *PasskeyRepo { return &PasskeyRepo{db: db} }

func (r *PasskeyRepo) UserHandle(ctx context.Context, pegawaiID int, proposed []byte) ([]byte, error) {
	if _, err := r.db.ExecContext(ctx, `INSERT INTO passkey_users (pegawai_id, user_handle) VALUES ($1,$2) ON CONFLICT (pegawai_id) DO NOTHING`, pegawaiID, proposed); err != nil {
		return nil, err
	}
	var handle []byte
	err := r.db.QueryRowContext(ctx, `SELECT user_handle FROM passkey_users WHERE pegawai_id=$1`, pegawaiID).Scan(&handle)
	return handle, err
}

func (r *PasskeyRepo) Credentials(ctx context.Context, pegawaiID int) ([]PasskeyCredentialRecord, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT credential_id, credential_encrypted, created_at FROM passkey_credentials WHERE pegawai_id=$1 ORDER BY created_at`, pegawaiID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]PasskeyCredentialRecord, 0)
	for rows.Next() {
		var item PasskeyCredentialRecord
		if err := rows.Scan(&item.ID, &item.CredentialCipher, &item.CreatedAt); err != nil {
			return nil, err
		}
		result = append(result, item)
	}
	return result, rows.Err()
}

func (r *PasskeyRepo) AddCredential(ctx context.Context, pegawaiID int, id, encrypted []byte) error {
	_, err := r.db.ExecContext(ctx, `INSERT INTO passkey_credentials (credential_id, pegawai_id, credential_encrypted) VALUES ($1,$2,$3)`, id, pegawaiID, encrypted)
	return err
}

func (r *PasskeyRepo) UpdateCredential(ctx context.Context, pegawaiID int, id, encrypted []byte) error {
	_, err := r.db.ExecContext(ctx, `UPDATE passkey_credentials SET credential_encrypted=$1, last_used_at=now() WHERE pegawai_id=$2 AND credential_id=$3`, encrypted, pegawaiID, id)
	return err
}

func (r *PasskeyRepo) DeleteCredential(ctx context.Context, pegawaiID int, id []byte) (int64, error) {
	result, err := r.db.ExecContext(ctx, `DELETE FROM passkey_credentials WHERE pegawai_id=$1 AND credential_id=$2`, pegawaiID, id)
	if err != nil {
		return 0, err
	}
	return result.RowsAffected()
}

func (r *PasskeyRepo) CreateSession(ctx context.Context, id string, pegawaiID int, purpose string, data []byte, origin, rpID string) error {
	if _, err := r.db.ExecContext(ctx, `DELETE FROM passkey_sessions WHERE expires_at<=now()`); err != nil {
		return err
	}
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO passkey_sessions (id, pegawai_id, purpose, session_data, origin, rp_id, expires_at)
		 VALUES ($1,$2,$3,$4,$5,$6,now()+interval '3 minutes')`, id, pegawaiID, purpose, string(data), origin, rpID,
	)
	return err
}

func (r *PasskeyRepo) ConsumeSession(ctx context.Context, id, purpose string) (PasskeySessionRecord, error) {
	var result PasskeySessionRecord
	err := r.db.QueryRowContext(ctx,
		`DELETE FROM passkey_sessions WHERE id=$1 AND purpose=$2 AND expires_at>now()
		 RETURNING pegawai_id, session_data, origin, rp_id`, id, purpose,
	).Scan(&result.PegawaiID, &result.Data, &result.Origin, &result.RPID)
	return result, err
}
