package database

import (
	"database/sql"
	"time"

	_ "github.com/lib/pq"

	"cutiapps/backend/app/config"
)

// Connect membuka koneksi PostgreSQL dan memastikan koneksi sehat.
func Connect(cfg config.Config) (*sql.DB, error) {
	db, err := sql.Open("postgres", cfg.DSN())
	if err != nil {
		return nil, err
	}

	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(10)
	db.SetConnMaxLifetime(30 * time.Minute)

	if err := db.Ping(); err != nil {
		return nil, err
	}

	// Notification storage is safe to provision at startup across Neon and local deployments.
	// DDL is idempotent; concurrent instances can all execute it during cold start.
	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS notifications (
			id BIGSERIAL PRIMARY KEY,
			recipient_pegawai_id INTEGER NOT NULL REFERENCES pegawai(id) ON DELETE CASCADE,
			cuti_id INTEGER REFERENCES cuti(id) ON DELETE SET NULL,
			kind VARCHAR(40) NOT NULL,
			title VARCHAR(160) NOT NULL,
			message TEXT NOT NULL,
			read_at TIMESTAMPTZ,
			created_at TIMESTAMPTZ NOT NULL DEFAULT now()
		);
		CREATE INDEX IF NOT EXISTS notifications_recipient_created_idx
			ON notifications (recipient_pegawai_id, created_at DESC);
		CREATE INDEX IF NOT EXISTS notifications_unread_idx
			ON notifications (recipient_pegawai_id, created_at DESC)
			WHERE read_at IS NULL;
	`); err != nil {
		_ = db.Close()
		return nil, err
	}

	return db, nil
}
