package repository

import (
	"context"
	"database/sql"
	"errors"

	"cutiapps/backend/app/model"
)

type PegawaiRepo struct{ db *sql.DB }

var ErrLastActiveAdmin = errors.New("cannot remove the last active admin from an OPD")

func NewPegawaiRepo(db *sql.DB) *PegawaiRepo { return &PegawaiRepo{db: db} }

// ValidateTokenAccount langsung mencabut sesi saat akun nonaktif atau claim role/OPD sudah berubah.
func (r *PegawaiRepo) ValidateTokenAccount(ctx context.Context, pegawaiID, role, opdID int) (bool, error) {
	var valid bool
	err := r.db.QueryRowContext(ctx,
		`SELECT EXISTS (
			SELECT 1 FROM pegawai WHERE id=$1 AND aktif=true AND role=$2 AND opd_id=$3
		)`, pegawaiID, role, opdID,
	).Scan(&valid)
	return valid, err
}

const pegawaiSelect = `
SELECT p.id, COALESCE(p.nip, ''), COALESCE(p.nomor_wa, ''), p.nama, p.opd_id, p.role, p.password_hash, p.aktif,
       o.id, o.kode, o.nama,
       COALESCE(kc.kuota - kc.terpakai, 0) AS sisa_ct,
       EXISTS (SELECT 1 FROM pegawai_biometrik pb WHERE pb.pegawai_id=p.id) AS biometrik_terdaftar
FROM pegawai p
JOIN opd o ON o.id = p.opd_id
LEFT JOIN jenis_cuti jc ON jc.kode = 'CT'
LEFT JOIN kuota_cuti kc
       ON kc.pegawai_id = p.id
      AND kc.jenis_cuti_id = jc.id
      AND kc.tahun = EXTRACT(YEAR FROM now())::int
`

func scanPegawai(sc interface{ Scan(...any) error }) (model.Pegawai, error) {
	var p model.Pegawai
	var o model.OPD
	err := sc.Scan(
		&p.ID, &p.NIP, &p.NomorWA, &p.Nama, &p.OPDID, &p.Role, &p.PasswordHash, &p.Aktif,
		&o.ID, &o.Kode, &o.Nama, &p.SisaKuotaCT, &p.BiometrikTerdaftar,
	)
	if err != nil {
		return p, err
	}
	p.OPD = &o
	return p, nil
}

func (r *PegawaiRepo) FindByNIP(ctx context.Context, nip string) (*model.Pegawai, error) {
	row := r.db.QueryRowContext(ctx, pegawaiSelect+` WHERE p.nip = $1`, nip)
	p, err := scanPegawai(row)
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (r *PegawaiRepo) FindByNomorWA(ctx context.Context, nomorWA string) (*model.Pegawai, error) {
	row := r.db.QueryRowContext(ctx, pegawaiSelect+` WHERE p.nomor_wa = $1`, nomorWA)
	p, err := scanPegawai(row)
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (r *PegawaiRepo) FindByID(ctx context.Context, id int) (*model.Pegawai, error) {
	row := r.db.QueryRowContext(ctx, pegawaiSelect+` WHERE p.id = $1`, id)
	p, err := scanPegawai(row)
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (r *PegawaiRepo) List(ctx context.Context, opdID int, q string) ([]model.Pegawai, error) {
	query := pegawaiSelect + ` WHERE p.opd_id = $1 AND p.nomor_wa IS NOT NULL`
	args := []any{opdID}
	if q != "" {
		query += ` AND (p.nama ILIKE $2 OR COALESCE(p.nomor_wa, p.nip, '') ILIKE $2)`
		args = append(args, "%"+q+"%")
	}
	query += ` ORDER BY p.nama`

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []model.Pegawai{}
	for rows.Next() {
		p, err := scanPegawai(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *PegawaiRepo) Create(ctx context.Context, p model.Pegawai) (model.Pegawai, error) {
	var id int
	err := r.db.QueryRowContext(ctx,
		`INSERT INTO pegawai (nomor_wa, nama, opd_id, role, password_hash, aktif)
		 VALUES (NULLIF($1,''), $2,$3,$4,$5,$6) RETURNING id`,
		p.NomorWA, p.Nama, p.OPDID, p.Role, p.PasswordHash, p.Aktif,
	).Scan(&id)
	if err != nil {
		return model.Pegawai{}, err
	}

	// Berikan kuota default untuk jenis cuti yang memotong kuota.
	if _, err := r.db.ExecContext(ctx,
		`INSERT INTO kuota_cuti (pegawai_id, jenis_cuti_id, tahun, kuota, terpakai)
		 SELECT $1, jc.id, EXTRACT(YEAR FROM now())::int, jc.kuota_tahunan, 0
		 FROM jenis_cuti jc WHERE jc.potong_kuota = true
		 ON CONFLICT (pegawai_id, jenis_cuti_id, tahun) DO NOTHING`, id,
	); err != nil {
		return model.Pegawai{}, err
	}

	return *mustFind(ctx, r, id), nil
}

// CreateMany menyimpan satu batch pegawai dan kuota awal secara atomik.
func (r *PegawaiRepo) CreateMany(ctx context.Context, employees []model.Pegawai) ([]model.Pegawai, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	ids := make([]int, 0, len(employees))
	for _, p := range employees {
		var id int
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO pegawai (nomor_wa, nama, opd_id, role, password_hash, aktif)
			 VALUES (NULLIF($1,''), $2,$3,$4,$5,$6) RETURNING id`,
			p.NomorWA, p.Nama, p.OPDID, p.Role, p.PasswordHash, p.Aktif,
		).Scan(&id); err != nil {
			return nil, err
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO kuota_cuti (pegawai_id, jenis_cuti_id, tahun, kuota, terpakai)
			 SELECT $1, jc.id, EXTRACT(YEAR FROM now())::int, jc.kuota_tahunan, 0
			 FROM jenis_cuti jc WHERE jc.potong_kuota=true
			 ON CONFLICT (pegawai_id, jenis_cuti_id, tahun) DO NOTHING`, id,
		); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	created := make([]model.Pegawai, 0, len(ids))
	for _, id := range ids {
		created = append(created, *mustFind(ctx, r, id))
	}
	return created, nil
}

func (r *PegawaiRepo) Update(ctx context.Context, id int, p model.Pegawai) (model.Pegawai, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return model.Pegawai{}, err
	}
	defer tx.Rollback()
	if err := lockAdminRoster(ctx, tx, p.OPDID); err != nil {
		return model.Pegawai{}, err
	}
	var wasActiveAdmin bool
	if err := tx.QueryRowContext(ctx, `SELECT aktif AND role=$2 FROM pegawai WHERE id=$1 AND opd_id=$3 FOR UPDATE`, id, model.RoleAdmin, p.OPDID).Scan(&wasActiveAdmin); err != nil {
		return model.Pegawai{}, err
	}
	if wasActiveAdmin && (!p.Aktif || p.Role != model.RoleAdmin) {
		var count int
		if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM pegawai WHERE opd_id=$1 AND aktif=true AND role=$2`, p.OPDID, model.RoleAdmin).Scan(&count); err != nil {
			return model.Pegawai{}, err
		}
		if count <= 1 {
			return model.Pegawai{}, ErrLastActiveAdmin
		}
	}
	_, err = tx.ExecContext(ctx,
		`UPDATE pegawai SET nomor_wa=NULLIF($1,''), nama=$2, role=$3, aktif=$4, updated_at=now()
		 WHERE id=$5 AND opd_id=$6`,
		p.NomorWA, p.Nama, p.Role, p.Aktif, id, p.OPDID,
	)
	if err != nil {
		return model.Pegawai{}, err
	}
	if err := tx.Commit(); err != nil {
		return model.Pegawai{}, err
	}
	return *mustFind(ctx, r, id), nil
}

func (r *PegawaiRepo) UpdatePassword(ctx context.Context, id int, hash string) error {
	_, err := r.db.ExecContext(ctx,
		`UPDATE pegawai SET password_hash=$1, updated_at=now() WHERE id=$2`, hash, id)
	return err
}

func (r *PegawaiRepo) Delete(ctx context.Context, id, opdID int) (int64, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	if err := lockAdminRoster(ctx, tx, opdID); err != nil {
		return 0, err
	}
	var isActiveAdmin bool
	err = tx.QueryRowContext(ctx, `SELECT aktif AND role=$2 FROM pegawai WHERE id=$1 AND opd_id=$3 FOR UPDATE`, id, model.RoleAdmin, opdID).Scan(&isActiveAdmin)
	if err == sql.ErrNoRows {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	if isActiveAdmin {
		var count int
		if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM pegawai WHERE opd_id=$1 AND aktif=true AND role=$2`, opdID, model.RoleAdmin).Scan(&count); err != nil {
			return 0, err
		}
		if count <= 1 {
			return 0, ErrLastActiveAdmin
		}
	}
	res, err := tx.ExecContext(ctx, `DELETE FROM pegawai WHERE id=$1 AND opd_id=$2`, id, opdID)
	if err != nil {
		return 0, err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return n, nil
}

func lockAdminRoster(ctx context.Context, tx *sql.Tx, opdID int) error {
	_, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(112959138, $1)`, opdID)
	return err
}

func mustFind(ctx context.Context, r *PegawaiRepo, id int) *model.Pegawai {
	p, err := r.FindByID(ctx, id)
	if err != nil {
		return &model.Pegawai{ID: id}
	}
	return p
}
