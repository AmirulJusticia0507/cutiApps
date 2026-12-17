package repository

import (
	"context"
	"database/sql"
	"errors"

	"cutiapps/backend/app/model"
	"cutiapps/backend/app/service"
)

type ReferensiRepo struct{ db *sql.DB }

var ErrHariLiburDipakai = errors.New("holiday date is already covered by a pending or approved leave")

func NewReferensiRepo(db *sql.DB) *ReferensiRepo { return &ReferensiRepo{db: db} }

func (r *ReferensiRepo) ListOPD(ctx context.Context) ([]model.OPD, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT id, kode, nama, lokasi_kantor_lat, lokasi_kantor_lng, radius_presensi_meter FROM opd ORDER BY kode`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []model.OPD
	for rows.Next() {
		var o model.OPD
		if err := rows.Scan(&o.ID, &o.Kode, &o.Nama, &o.LokasiKantorLat, &o.LokasiKantorLng, &o.RadiusPresensiMeter); err != nil {
			return nil, err
		}
		out = append(out, o)
	}
	return out, rows.Err()
}

func (r *ReferensiRepo) GetOPD(ctx context.Context, id int) (model.OPD, error) {
	var o model.OPD
	err := r.db.QueryRowContext(ctx,
		`SELECT id, kode, nama, lokasi_kantor_lat, lokasi_kantor_lng, radius_presensi_meter FROM opd WHERE id=$1`, id,
	).Scan(&o.ID, &o.Kode, &o.Nama, &o.LokasiKantorLat, &o.LokasiKantorLng, &o.RadiusPresensiMeter)
	return o, err
}

func (r *ReferensiRepo) UpdateNamaOPD(ctx context.Context, id int, nama string) (model.OPD, error) {
	var opd model.OPD
	err := r.db.QueryRowContext(ctx,
		`UPDATE opd SET nama=$1 WHERE id=$2
		 RETURNING id, kode, nama, lokasi_kantor_lat, lokasi_kantor_lng, radius_presensi_meter`,
		nama, id,
	).Scan(&opd.ID, &opd.Kode, &opd.Nama, &opd.LokasiKantorLat, &opd.LokasiKantorLng, &opd.RadiusPresensiMeter)
	return opd, err
}

func (r *ReferensiRepo) UpdateLokasiOPD(ctx context.Context, id int, lat, lng float64, radius int) error {
	_, err := r.db.ExecContext(ctx,
		`UPDATE opd SET lokasi_kantor_lat=$1, lokasi_kantor_lng=$2, radius_presensi_meter=$3 WHERE id=$4`,
		lat, lng, radius, id,
	)
	return err
}

func (r *ReferensiRepo) ListHariLibur(ctx context.Context, opdID int) ([]model.HariLibur, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT id, tanggal::text, nama, jenis FROM hari_libur WHERE opd_id=$1 ORDER BY tanggal`, opdID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]model.HariLibur, 0)
	for rows.Next() {
		var item model.HariLibur
		if err := rows.Scan(&item.ID, &item.Tanggal, &item.Nama, &item.Jenis); err != nil {
			return nil, err
		}
		result = append(result, item)
	}
	return result, rows.Err()
}

func (r *ReferensiRepo) ListHariLiburDates(ctx context.Context, opdID int, awal, akhir string) (map[string]struct{}, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT tanggal::text FROM hari_libur WHERE opd_id=$1 AND tanggal BETWEEN $2::date AND $3::date`, opdID, awal, akhir)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make(map[string]struct{})
	for rows.Next() {
		var date string
		if err := rows.Scan(&date); err != nil {
			return nil, err
		}
		result[date] = struct{}{}
	}
	return result, rows.Err()
}

func (r *ReferensiRepo) SaveHariLibur(ctx context.Context, opdID int, item model.HariLibur) (model.HariLibur, error) {
	var digunakan bool
	if err := r.db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM cuti WHERE opd_id=$1 AND status IN (1,2)
		 AND tanggal_awal <= $2::date AND tanggal_akhir >= $2::date)`, opdID, item.Tanggal,
	).Scan(&digunakan); err != nil {
		return model.HariLibur{}, err
	}
	if digunakan {
		return model.HariLibur{}, ErrHariLiburDipakai
	}
	err := r.db.QueryRowContext(ctx,
		`INSERT INTO hari_libur (opd_id, tanggal, nama, jenis) VALUES ($1,$2,$3,$4)
		 ON CONFLICT (opd_id, tanggal) DO UPDATE SET nama=EXCLUDED.nama, jenis=EXCLUDED.jenis
		 RETURNING id, tanggal::text, nama, jenis`, opdID, item.Tanggal, item.Nama, item.Jenis,
	).Scan(&item.ID, &item.Tanggal, &item.Nama, &item.Jenis)
	return item, err
}

func (r *ReferensiRepo) DeleteHariLibur(ctx context.Context, opdID, id int) (int64, error) {
	var digunakan bool
	if err := r.db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM cuti c JOIN hari_libur h ON h.tanggal BETWEEN c.tanggal_awal AND c.tanggal_akhir
		 WHERE c.opd_id=$1 AND h.id=$2 AND c.status IN (1,2))`, opdID, id,
	).Scan(&digunakan); err != nil {
		return 0, err
	}
	if digunakan {
		return 0, ErrHariLiburDipakai
	}
	result, err := r.db.ExecContext(ctx, `DELETE FROM hari_libur WHERE opd_id=$1 AND id=$2`, opdID, id)
	if err != nil {
		return 0, err
	}
	return result.RowsAffected()
}

func (r *ReferensiRepo) CreateOPD(ctx context.Context, kode, nama string) (model.OPD, error) {
	var o model.OPD
	err := r.db.QueryRowContext(ctx,
		`INSERT INTO opd (kode, nama) VALUES ($1,$2) RETURNING id, kode, nama`,
		kode, nama,
	).Scan(&o.ID, &o.Kode, &o.Nama)
	return o, err
}

func (r *ReferensiRepo) ListJenisCuti(ctx context.Context) ([]model.JenisCuti, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, kode, nama, kuota_tahunan, potong_kuota, metode_hitung, wajib_lampiran
		 FROM jenis_cuti ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []model.JenisCuti
	for rows.Next() {
		var j model.JenisCuti
		if err := rows.Scan(&j.ID, &j.Kode, &j.Nama, &j.KuotaTahunan, &j.PotongKuota, &j.MetodeHitung, &j.WajibLampiran); err != nil {
			return nil, err
		}
		out = append(out, j)
	}
	return out, rows.Err()
}

func (r *ReferensiRepo) CreateJenisCuti(ctx context.Context, j model.JenisCuti) (model.JenisCuti, error) {
	err := r.db.QueryRowContext(ctx,
		`INSERT INTO jenis_cuti (kode, nama, kuota_tahunan, potong_kuota, metode_hitung, wajib_lampiran)
		 VALUES ($1,$2,$3,$4,$5,$6)
		 RETURNING id, kode, nama, kuota_tahunan, potong_kuota, metode_hitung, wajib_lampiran`,
		j.Kode, j.Nama, j.KuotaTahunan, j.PotongKuota, j.MetodeHitung, j.WajibLampiran,
	).Scan(&j.ID, &j.Kode, &j.Nama, &j.KuotaTahunan, &j.PotongKuota, &j.MetodeHitung, &j.WajibLampiran)
	return j, err
}

func (r *ReferensiRepo) GetJenisCutiByID(ctx context.Context, id int) (*model.JenisCuti, error) {
	var j model.JenisCuti
	err := r.db.QueryRowContext(ctx,
		`SELECT id, kode, nama, kuota_tahunan, potong_kuota, metode_hitung, wajib_lampiran
		 FROM jenis_cuti WHERE id = $1`, id,
	).Scan(&j.ID, &j.Kode, &j.Nama, &j.KuotaTahunan, &j.PotongKuota, &j.MetodeHitung, &j.WajibLampiran)
	if err != nil {
		return nil, err
	}
	return &j, nil
}

func (r *ReferensiRepo) GetJenisCutiByKode(ctx context.Context, kode string) (*model.JenisCuti, error) {
	var j model.JenisCuti
	err := r.db.QueryRowContext(ctx,
		`SELECT id, kode, nama, kuota_tahunan, potong_kuota, metode_hitung, wajib_lampiran
		 FROM jenis_cuti WHERE upper(kode) = upper($1)`, kode,
	).Scan(&j.ID, &j.Kode, &j.Nama, &j.KuotaTahunan, &j.PotongKuota, &j.MetodeHitung, &j.WajibLampiran)
	if err != nil {
		return nil, err
	}
	return &j, nil
}

// SisaKuota menghitung sisa kuota (kuota - terpakai) untuk pegawai/jenis/tahun.
// Jenis yang tidak memotong kuota dianggap tak terbatas (dikembalikan -1).
func (r *ReferensiRepo) SisaKuota(ctx context.Context, pegawaiID, jenisCutiID, tahun int) (int, error) {
	var potong bool
	if err := r.db.QueryRowContext(ctx, `SELECT potong_kuota FROM jenis_cuti WHERE id=$1`, jenisCutiID).Scan(&potong); err != nil {
		return 0, err
	}
	if !potong {
		return -1, nil
	}

	var kuota, terpakai int
	err := r.db.QueryRowContext(ctx,
		`SELECT kuota, terpakai FROM kuota_cuti
		 WHERE pegawai_id=$1 AND jenis_cuti_id=$2 AND tahun=$3`,
		pegawaiID, jenisCutiID, tahun,
	).Scan(&kuota, &terpakai)
	if err == sql.ErrNoRows {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	return service.SisaKuota(kuota, terpakai), nil
}
