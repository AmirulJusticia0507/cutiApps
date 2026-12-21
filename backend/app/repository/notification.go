package repository

import (
	"context"
	"database/sql"
	"time"

	"cutiapps/backend/app/model"
)

type NotificationRepo struct{ db *sql.DB }

func NewNotificationRepo(db *sql.DB) *NotificationRepo { return &NotificationRepo{db: db} }

func (r *NotificationRepo) List(ctx context.Context, pegawaiID int) ([]model.Notifikasi, int, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, cuti_id, kind, title, message,
		        to_char(read_at,'YYYY-MM-DD"T"HH24:MI:SSOF'),
		        to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SSOF')
		 FROM notifications WHERE recipient_pegawai_id=$1
		 ORDER BY created_at DESC, id DESC LIMIT 30`, pegawaiID,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	items := make([]model.Notifikasi, 0)
	for rows.Next() {
		var item model.Notifikasi
		var cutiID sql.NullInt64
		var readAt sql.NullString
		if err := rows.Scan(&item.ID, &cutiID, &item.Jenis, &item.Judul, &item.Pesan, &readAt, &item.DibuatAt); err != nil {
			return nil, 0, err
		}
		if cutiID.Valid {
			value := int(cutiID.Int64)
			item.CutiID = &value
		}
		if readAt.Valid {
			item.DibacaAt = &readAt.String
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}

	var unread int
	if err := r.db.QueryRowContext(ctx,
		`SELECT count(*) FROM notifications WHERE recipient_pegawai_id=$1 AND read_at IS NULL`, pegawaiID,
	).Scan(&unread); err != nil {
		return nil, 0, err
	}
	return items, unread, nil
}

func (r *NotificationRepo) MarkRead(ctx context.Context, pegawaiID int, notificationID int64) (bool, error) {
	var updated int64
	err := r.db.QueryRowContext(ctx,
		`UPDATE notifications SET read_at=COALESCE(read_at,$1)
		 WHERE id=$2 AND recipient_pegawai_id=$3 RETURNING id`, time.Now(), notificationID, pegawaiID,
	).Scan(&updated)
	if err == sql.ErrNoRows {
		return false, nil
	}
	return err == nil, err
}

func (r *NotificationRepo) MarkAllRead(ctx context.Context, pegawaiID int) (int64, error) {
	result, err := r.db.ExecContext(ctx,
		`UPDATE notifications SET read_at=now() WHERE recipient_pegawai_id=$1 AND read_at IS NULL`, pegawaiID,
	)
	if err != nil {
		return 0, err
	}
	return result.RowsAffected()
}
