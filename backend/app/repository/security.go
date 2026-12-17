package repository

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"time"

	"database/sql"
)

type SecurityRepo struct{ db *sql.DB }

func NewSecurityRepo(db *sql.DB) *SecurityRepo { return &SecurityRepo{db: db} }

func (r *SecurityRepo) IncrementLoginAttempts(ctx context.Context, ip string, window time.Duration) (int, time.Time, error) {
	keyBytes := sha256.Sum256([]byte(ip))
	key := hex.EncodeToString(keyBytes[:])
	seconds := int(window.Seconds())
	var attempts int
	var resetAt time.Time
	err := r.db.QueryRowContext(ctx,
		`INSERT INTO login_attempt_limits (ip_key, attempts, window_started_at)
		 VALUES ($1, 1, now())
		 ON CONFLICT (ip_key) DO UPDATE SET
		 attempts = CASE WHEN login_attempt_limits.window_started_at + ($2 * interval '1 second') <= now() THEN 1 ELSE login_attempt_limits.attempts + 1 END,
		 window_started_at = CASE WHEN login_attempt_limits.window_started_at + ($2 * interval '1 second') <= now() THEN now() ELSE login_attempt_limits.window_started_at END
		 RETURNING attempts, window_started_at + ($2 * interval '1 second')`,
		key, seconds,
	).Scan(&attempts, &resetAt)
	return attempts, resetAt, err
}

func (r *SecurityRepo) ResetLoginAttempts(ctx context.Context, ip string) error {
	keyBytes := sha256.Sum256([]byte(ip))
	_, err := r.db.ExecContext(ctx, `DELETE FROM login_attempt_limits WHERE ip_key=$1`, hex.EncodeToString(keyBytes[:]))
	return err
}
