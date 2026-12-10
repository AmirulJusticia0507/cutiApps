package database

import (
	"database/sql"
	"time"

	_ "github.com/lib/pq"

	"cutiapps/backend/internal/config"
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

	return db, nil
}
