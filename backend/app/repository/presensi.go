package repository

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/lib/pq"

	"cutiapps/backend/app/model"
)

var (
	ErrPresensiChallenge = errors.New("tantangan wajah kedaluwarsa atau tidak valid")
	ErrPresensiSudahAda  = errors.New("presensi untuk hari ini sudah dicatat")
	ErrPresensiMasukDulu = errors.New("catat presensi masuk terlebih dahulu")
)

type PresensiRepo struct{ db *sql.DB }

func NewPresensiRepo(db *sql.DB) *PresensiRepo { return &PresensiRepo{db: db} }

func (r *PresensiRepo) HasBiometrik(ctx context.Context, pegawaiID int) (bool, error) {
	var registered bool
	err := r.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM pegawai_biometrik WHERE pegawai_id=$1)`, pegawaiID).Scan(&registered)
	return registered, err
}

func (r *PresensiRepo) SaveBiometrik(ctx context.Context, pegawaiID int, encrypted []byte, consentVersion string) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO pegawai_biometrik (pegawai_id, template_terenkripsi, versi_persetujuan, disetujui_pada)
		 VALUES ($1,$2,$3,now())
		 ON CONFLICT (pegawai_id) DO UPDATE SET template_terenkripsi=EXCLUDED.template_terenkripsi,
		 versi_persetujuan=EXCLUDED.versi_persetujuan, disetujui_pada=now(), diperbarui_pada=now()`,
		pegawaiID, encrypted, consentVersion,
	)
	return err
}

func (r *PresensiRepo) DeleteBiometrik(ctx context.Context, pegawaiID int) error {
	_, err := r.db.ExecContext(ctx, `DELETE FROM pegawai_biometrik WHERE pegawai_id=$1`, pegawaiID)
	return err
}

func (r *PresensiRepo) BiometrikTemplate(ctx context.Context, pegawaiID int) ([]byte, error) {
	var encrypted []byte
	err := r.db.QueryRowContext(ctx, `SELECT template_terenkripsi FROM pegawai_biometrik WHERE pegawai_id=$1`, pegawaiID).Scan(&encrypted)
	return encrypted, err
}

func (r *PresensiRepo) CreateChallenge(ctx context.Context, id string, pegawaiID int, action string, sequence []string, expires time.Time) error {
	if _, err := r.db.ExecContext(ctx, `DELETE FROM presensi_tantangan WHERE pegawai_id=$1 AND kedaluwarsa_pada<=now()`, pegawaiID); err != nil {
		return err
	}
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO presensi_tantangan (id, pegawai_id, aksi, urutan, kedaluwarsa_pada) VALUES ($1,$2,$3,$4,$5)`,
		id, pegawaiID, action, pq.Array(sequence), expires,
	)
	return err
}

func (r *PresensiRepo) ConsumeChallenge(ctx context.Context, id string, pegawaiID int, action string, sequence []string) error {
	var consumed string
	err := r.db.QueryRowContext(ctx,
		`UPDATE presensi_tantangan SET digunakan_pada=now()
		 WHERE id=$1 AND pegawai_id=$2 AND aksi=$3 AND urutan=$4 AND kedaluwarsa_pada>now() AND digunakan_pada IS NULL
		 RETURNING id`, id, pegawaiID, action, pq.Array(sequence),
	).Scan(&consumed)
	if err == sql.ErrNoRows {
		return ErrPresensiChallenge
	}
	return err
}

func (r *PresensiRepo) Today(ctx context.Context, pegawaiID int) (*model.Presensi, error) {
	row := r.db.QueryRowContext(ctx, `SELECT id, pegawai_id, tanggal::text,
		masuk_pada::text, masuk_lat, masuk_lng, masuk_jarak_kantor_meter,
		pulang_pada::text, pulang_lat, pulang_lng, pulang_jarak_kantor_meter
		FROM presensi WHERE pegawai_id=$1 AND tanggal=timezone('Asia/Jakarta', now())::date`, pegawaiID)
	p, err := scanPresensi(row)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (r *PresensiRepo) Record(ctx context.Context, action string, pegawaiID, opdID int, lat, lng, accuracy, distance, faceDistance float64) error {
	var result sql.Result
	var err error
	switch action {
	case "masuk":
		result, err = r.db.ExecContext(ctx,
			`INSERT INTO presensi (pegawai_id, opd_id, tanggal, masuk_pada, masuk_lat, masuk_lng,
			 masuk_akurasi_meter, masuk_jarak_kantor_meter, masuk_kecocokan_wajah)
			 VALUES ($1,$2,timezone('Asia/Jakarta', now())::date,now(),$3,$4,$5,$6,$7)
			 ON CONFLICT (pegawai_id,tanggal) DO UPDATE SET masuk_pada=now(), masuk_lat=EXCLUDED.masuk_lat,
			 masuk_lng=EXCLUDED.masuk_lng, masuk_akurasi_meter=EXCLUDED.masuk_akurasi_meter,
			 masuk_jarak_kantor_meter=EXCLUDED.masuk_jarak_kantor_meter,
			 masuk_kecocokan_wajah=EXCLUDED.masuk_kecocokan_wajah, diperbarui_pada=now()
			 WHERE presensi.masuk_pada IS NULL`,
			pegawaiID, opdID, lat, lng, accuracy, distance, faceDistance,
		)
	case "pulang":
		result, err = r.db.ExecContext(ctx,
			`UPDATE presensi SET pulang_pada=now(), pulang_lat=$1, pulang_lng=$2,
			 pulang_akurasi_meter=$3, pulang_jarak_kantor_meter=$4, pulang_kecocokan_wajah=$5, diperbarui_pada=now()
			 WHERE pegawai_id=$6 AND tanggal=timezone('Asia/Jakarta', now())::date
			 AND masuk_pada IS NOT NULL AND pulang_pada IS NULL`,
			lat, lng, accuracy, distance, faceDistance, pegawaiID,
		)
	default:
		return errors.New("aksi presensi tidak valid")
	}
	if err != nil {
		return err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if count == 0 {
		if action == "pulang" {
			var exists bool
			if err := r.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM presensi WHERE pegawai_id=$1 AND tanggal=timezone('Asia/Jakarta', now())::date AND masuk_pada IS NOT NULL)`, pegawaiID).Scan(&exists); err != nil {
				return err
			}
			if !exists {
				return ErrPresensiMasukDulu
			}
		}
		return ErrPresensiSudahAda
	}
	return nil
}

func (r *PresensiRepo) ListByDate(ctx context.Context, opdID int, date string) ([]model.Presensi, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT a.id, a.pegawai_id, p.nama, a.tanggal::text,
		a.masuk_pada::text, a.masuk_lat, a.masuk_lng, a.masuk_jarak_kantor_meter,
		a.pulang_pada::text, a.pulang_lat, a.pulang_lng, a.pulang_jarak_kantor_meter
		FROM presensi a JOIN pegawai p ON p.id=a.pegawai_id
		WHERE a.opd_id=$1 AND a.tanggal=$2 ORDER BY p.nama`, opdID, date)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.Presensi
	for rows.Next() {
		p, err := scanPresensiWithName(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func scanPresensi(sc interface{ Scan(...any) error }) (model.Presensi, error) {
	var p model.Presensi
	err := sc.Scan(&p.ID, &p.PegawaiID, &p.Tanggal, &p.MasukPada, &p.MasukLat, &p.MasukLng, &p.MasukJarakMeter,
		&p.PulangPada, &p.PulangLat, &p.PulangLng, &p.PulangJarakMeter)
	return p, err
}

func scanPresensiWithName(sc interface{ Scan(...any) error }) (model.Presensi, error) {
	var p model.Presensi
	err := sc.Scan(&p.ID, &p.PegawaiID, &p.NamaPegawai, &p.Tanggal, &p.MasukPada, &p.MasukLat, &p.MasukLng, &p.MasukJarakMeter,
		&p.PulangPada, &p.PulangLat, &p.PulangLng, &p.PulangJarakMeter)
	return p, err
}
