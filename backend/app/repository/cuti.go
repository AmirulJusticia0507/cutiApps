package repository

import (
	"context"
	"database/sql"
	"fmt"
	"strings"

	"github.com/lib/pq"

	"cutiapps/backend/app/model"
	"cutiapps/backend/app/service"
)

type CutiRepo struct{ db *sql.DB }

const cutiApprovalLockNamespace = 112959137

func NewCutiRepo(db *sql.DB) *CutiRepo { return &CutiRepo{db: db} }

func (r *CutiRepo) RingkasanPerJenis(ctx context.Context, opdID, pegawaiID int) ([]model.RingkasanCutiPerJenis, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT jc.id, jc.kode, jc.nama, jc.kuota_tahunan, jc.potong_kuota,
		        COUNT(c.id)::integer,
		        COUNT(c.id) FILTER (WHERE c.status=1)::integer,
		        COUNT(c.id) FILTER (WHERE c.status=2)::integer,
		        COUNT(c.id) FILTER (WHERE c.status=3)::integer,
	        COALESCE(SUM(c.jumlah_hari) FILTER (WHERE c.status=2), 0)::integer
		 FROM jenis_cuti jc
		 LEFT JOIN cuti c ON c.jenis_cuti_id=jc.id AND c.opd_id=$1 AND ($2=0 OR c.pegawai_id=$2)
		 GROUP BY jc.id, jc.kode, jc.nama
		 ORDER BY jc.id`, opdID, pegawaiID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	result := make([]model.RingkasanCutiPerJenis, 0)
	for rows.Next() {
		var item model.RingkasanCutiPerJenis
		if err := rows.Scan(
			&item.JenisCutiID, &item.KodeJenisCuti, &item.NamaJenisCuti,
			&item.KuotaTahunan, &item.PotongKuota,
			&item.TotalPengajuan, &item.MenungguVerifikasi, &item.Disetujui, &item.Ditolak, &item.HariDisetujui,
		); err != nil {
			return nil, err
		}
		result = append(result, item)
	}
	return result, rows.Err()
}

// ResetKuotaCuti memulihkan semua jenis kuota pegawai aktif berakun WhatsApp pada OPD admin.
func (r *CutiRepo) ResetKuotaCuti(ctx context.Context, opdID, actorID, tahun int, requestedIDs []int) (int, error) {
	if len(requestedIDs) == 0 {
		return 0, ErrPegawaiResetKuotaTidakValid
	}
	selectedIDs := make(map[int]bool, len(requestedIDs))
	for _, id := range requestedIDs {
		if id <= 0 || selectedIDs[id] {
			return 0, ErrPegawaiResetKuotaTidakValid
		}
		selectedIDs[id] = true
	}

	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	type jenisKuota struct {
		id, kuota int
		kode      string
	}
	jenisCuti := make([]jenisKuota, 0)
	jenisRows, err := tx.QueryContext(ctx,
		`SELECT id, kode, kuota_tahunan FROM jenis_cuti WHERE potong_kuota=true ORDER BY id`,
	)
	if err != nil {
		return 0, err
	}
	for jenisRows.Next() {
		var jenis jenisKuota
		if err := jenisRows.Scan(&jenis.id, &jenis.kode, &jenis.kuota); err != nil {
			jenisRows.Close()
			return 0, err
		}
		jenisCuti = append(jenisCuti, jenis)
	}
	if err := jenisRows.Err(); err != nil {
		jenisRows.Close()
		return 0, err
	}
	jenisRows.Close()

	rows, err := tx.QueryContext(ctx,
		`SELECT id FROM pegawai WHERE opd_id=$1 AND aktif=true AND nomor_wa IS NOT NULL ORDER BY id`, opdID)
	if err != nil {
		return 0, err
	}
	pegawaiIDs := make([]int, 0)
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return 0, err
		}
		pegawaiIDs = append(pegawaiIDs, id)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return 0, err
	}
	rows.Close()

	selectedPegawaiIDs := make([]int, 0, len(selectedIDs))
	for _, id := range pegawaiIDs {
		if selectedIDs[id] {
			selectedPegawaiIDs = append(selectedPegawaiIDs, id)
			delete(selectedIDs, id)
		}
	}
	if len(selectedIDs) != 0 {
		return 0, ErrPegawaiResetKuotaTidakValid
	}

	deletedTransactions := 0
	for _, pegawaiID := range selectedPegawaiIDs {
		for _, jenis := range jenisCuti {
			var kuotaCutiID, terpakai int
			if err := tx.QueryRowContext(ctx,
				`INSERT INTO kuota_cuti (pegawai_id, jenis_cuti_id, tahun, kuota, terpakai)
				 VALUES ($1,$2,$3,$4,0)
				 ON CONFLICT (pegawai_id, jenis_cuti_id, tahun) DO UPDATE SET kuota=EXCLUDED.kuota
				 RETURNING id, terpakai`, pegawaiID, jenis.id, tahun, jenis.kuota,
			).Scan(&kuotaCutiID, &terpakai); err != nil {
				return 0, err
			}
			result, err := tx.ExecContext(ctx,
				`DELETE FROM transaksi_kuota WHERE kuota_cuti_id=$1`, kuotaCutiID,
			)
			if err != nil {
				return 0, err
			}
			deleted, err := result.RowsAffected()
			if err != nil {
				return 0, err
			}
			deletedTransactions += int(deleted)
			if _, err := tx.ExecContext(ctx,
				`UPDATE kuota_cuti SET kuota=$1, terpakai=0 WHERE id=$2`, jenis.kuota, kuotaCutiID,
			); err != nil {
				return 0, err
			}
		}
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO admin_action_logs (opd_id, actor_id, action, target_pegawai_ids, detail)
		 VALUES ($1, $2, 'reset_kuota', $3, jsonb_build_object('tahun', $4::integer, 'transaksi_dihapus', $5::integer))`,
		opdID, actorID, pq.Array(selectedPegawaiIDs), tahun, deletedTransactions,
	); err != nil {
		return 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return len(selectedPegawaiIDs), nil
}

const cutiSelect = `
SELECT c.id, c.pegawai_id, COALESCE(p.nip, ''), COALESCE(p.nomor_wa, ''), p.nama, c.opd_id,
       o.id, o.kode, o.nama,
       jc.id, jc.kode, jc.nama, jc.kuota_tahunan, jc.potong_kuota, jc.metode_hitung, jc.wajib_lampiran,
       to_char(c.tanggal_awal,'YYYY-MM-DD'), to_char(c.tanggal_akhir,'YYYY-MM-DD'),
       c.jumlah_hari, COALESCE(c.alasan,''), c.status, COALESCE(c.lampiran_path,''),
       COALESCE(c.catatan_verifikasi,''), c.verified_by,
       to_char(c.verified_at,'YYYY-MM-DD"T"HH24:MI:SSOF'),
       to_char(c.created_at,'YYYY-MM-DD"T"HH24:MI:SSOF'),
       COALESCE(pv.nama,'')
FROM cuti c
JOIN pegawai p    ON p.id = c.pegawai_id
JOIN opd o        ON o.id = c.opd_id
JOIN jenis_cuti jc ON jc.id = c.jenis_cuti_id
LEFT JOIN pegawai pv ON pv.id = c.verified_by
`

func scanCuti(sc interface{ Scan(...any) error }) (model.Cuti, error) {
	var c model.Cuti
	var o model.OPD
	var j model.JenisCuti
	var verifiedAt, createdAt sql.NullString
	var verifiedByNama string
	var verifiedBy sql.NullInt64
	var lampiran string

	err := sc.Scan(
		&c.ID, &c.PegawaiID, &c.NIP, &c.NomorWA, &c.NamaPegawai, &c.OPDID,
		&o.ID, &o.Kode, &o.Nama,
		&j.ID, &j.Kode, &j.Nama, &j.KuotaTahunan, &j.PotongKuota, &j.MetodeHitung, &j.WajibLampiran,
		&c.TanggalAwal, &c.TanggalAkhir,
		&c.JumlahHari, &c.Alasan, &c.Status, &lampiran,
		&c.CatatanVerifikasi, &verifiedBy,
		&verifiedAt, &createdAt, &verifiedByNama,
	)
	if err != nil {
		return c, err
	}

	c.OPD = &o
	c.JenisCutiID = j.ID
	c.JenisCuti = &j
	c.LampiranPath = lampiran
	if lampiran != "" {
		url := fmt.Sprintf("/api/cuti/%d/lampiran", c.ID)
		c.LampiranURL = &url
	}
	if verifiedBy.Valid {
		v := int(verifiedBy.Int64)
		c.VerifiedBy = &v
	}
	c.VerifiedByNama = verifiedByNama
	if verifiedAt.Valid {
		c.VerifiedAt = &verifiedAt.String
	}
	c.CreatedAt = createdAt.String
	return c, nil
}

// Filter laporan cuti.
type CutiFilter struct {
	OPDID        *int // pembatas OPD (admin); nil = tanpa batas
	PegawaiID    *int // filter/atau pembatas pegawai
	JenisCutiID  *int
	Status       *int
	TanggalAwal  string
	TanggalAkhir string
	Page, Limit  int
}

func (r *CutiRepo) List(ctx context.Context, f CutiFilter) ([]model.Cuti, int, error) {
	var where []string
	var args []any
	add := func(cond string, val any) {
		args = append(args, val)
		where = append(where, strings.ReplaceAll(cond, "?", fmt.Sprintf("$%d", len(args))))
	}

	if f.OPDID != nil {
		add("c.opd_id = ?", *f.OPDID)
	}
	if f.PegawaiID != nil {
		add("c.pegawai_id = ?", *f.PegawaiID)
	}
	if f.JenisCutiID != nil {
		add("c.jenis_cuti_id = ?", *f.JenisCutiID)
	}
	if f.Status != nil {
		add("c.status = ?", *f.Status)
	}
	if f.TanggalAwal != "" {
		add("c.tanggal_akhir >= ?", f.TanggalAwal)
	}
	if f.TanggalAkhir != "" {
		add("c.tanggal_awal <= ?", f.TanggalAkhir)
	}

	whereSQL := ""
	if len(where) > 0 {
		whereSQL = " WHERE " + strings.Join(where, " AND ")
	}

	var total int
	if err := r.db.QueryRowContext(ctx,
		`SELECT count(*) FROM cuti c`+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	if f.Limit <= 0 {
		f.Limit = 10
	}
	if f.Page <= 0 {
		f.Page = 1
	}
	offset := (f.Page - 1) * f.Limit

	args = append(args, f.Limit, offset)
	query := cutiSelect + whereSQL +
		fmt.Sprintf(" ORDER BY c.created_at DESC LIMIT $%d OFFSET $%d", len(args)-1, len(args))

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	out := []model.Cuti{}
	for rows.Next() {
		c, err := scanCuti(rows)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, c)
	}
	return out, total, rows.Err()
}

func (r *CutiRepo) FindByID(ctx context.Context, id int) (*model.Cuti, error) {
	row := r.db.QueryRowContext(ctx, cutiSelect+` WHERE c.id = $1`, id)
	c, err := scanCuti(row)
	if err != nil {
		return nil, err
	}
	return &c, nil
}

type CutiCreate struct {
	PegawaiID    int
	OPDID        int
	SubmittedBy  int
	JenisCutiID  int
	TanggalAwal  string
	TanggalAkhir string
	JumlahHari   int
	Alasan       string
	LampiranPath string
}

func (r *CutiRepo) Create(ctx context.Context, c CutiCreate) (int, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	var id int
	err = tx.QueryRowContext(ctx,
		`INSERT INTO cuti (pegawai_id, opd_id, jenis_cuti_id, tanggal_awal, tanggal_akhir,
		                   jumlah_hari, alasan, lampiran_path, status)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
		c.PegawaiID, c.OPDID, c.JenisCutiID, c.TanggalAwal, c.TanggalAkhir,
		c.JumlahHari, c.Alasan, nullIfEmpty(c.LampiranPath), model.StatusPengajuan,
	).Scan(&id)
	if err != nil {
		return 0, err
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO notifications (recipient_pegawai_id, cuti_id, kind, title, message)
		 SELECT p.id, $1, 'cuti_baru', 'Pengajuan cuti baru', $2
		 FROM pegawai p
		 WHERE p.opd_id=$3 AND p.role=$4 AND p.aktif=true AND p.id<>$5`,
		id, fmt.Sprintf("Pengajuan cuti #%d menunggu verifikasi.", id), c.OPDID, model.RoleAdmin, c.SubmittedBy,
	); err != nil {
		return 0, err
	}
	return id, tx.Commit()
}

type CutiUpdate struct {
	JenisCutiID  int
	TanggalAwal  string
	TanggalAkhir string
	JumlahHari   int
	Alasan       string
	LampiranPath string // kosong = tidak ubah lampiran
}

func (r *CutiRepo) Update(ctx context.Context, id int, u CutiUpdate) error {
	_, err := r.db.ExecContext(ctx,
		`UPDATE cuti SET jenis_cuti_id=$1, tanggal_awal=$2, tanggal_akhir=$3,
		        jumlah_hari=$4, alasan=$5,
		        lampiran_path=COALESCE(NULLIF($6,''), lampiran_path),
		        updated_at=now()
		 WHERE id=$7 AND status=$8`,
		u.JenisCutiID, u.TanggalAwal, u.TanggalAkhir, u.JumlahHari, u.Alasan,
		u.LampiranPath, id, model.StatusPengajuan,
	)
	return err
}

func (r *CutiRepo) Delete(ctx context.Context, id int) (int64, error) {
	res, err := r.db.ExecContext(ctx, `DELETE FROM cuti WHERE id=$1 AND status<>$2`, id, model.StatusDisetujui)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

func (r *CutiRepo) ClearLampiran(ctx context.Context, id int, expectedPath string) (int64, error) {
	res, err := r.db.ExecContext(ctx,
		`UPDATE cuti SET lampiran_path=NULL, updated_at=now()
		 WHERE id=$1 AND lampiran_path=$2 AND status<>$3`,
		id, expectedPath, model.StatusDisetujui,
	)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

// CekBentrok memastikan pegawai tidak memiliki pengajuan cuti lain
// (status pengajuan/disetujui) yang tanggalnya beririsan dengan rentang
// [awal, akhir]. excludeID diisi saat edit agar data yang sedang diubah
// tidak dihitung sebagai bentrok.
func (r *CutiRepo) CekBentrok(ctx context.Context, pegawaiID int, awal, akhir string, excludeID int) (bool, error) {
	var bentrok bool
	err := r.db.QueryRowContext(ctx,
		`SELECT EXISTS (
		   SELECT 1 FROM cuti
		   WHERE pegawai_id = $1
		     AND status IN ($2, $3)
		     AND ($4 = 0 OR id <> $4)
		     AND tanggal_awal <= $6::date
		     AND tanggal_akhir >= $5::date
		 )`,
		pegawaiID, model.StatusPengajuan, model.StatusDisetujui, excludeID, awal, akhir,
	).Scan(&bentrok)
	return bentrok, err
}

// Verifikasi menyetujui/menolak pengajuan dan mengurangi kuota secara final
// ketika disetujui (status 2), dalam satu transaksi database.
//
// Seluruh langkah dilakukan di dalam transaksi: mengunci baris cuti,
// memastikan tidak bentrok dengan cuti lain yang telah disetujui, memotong
// kuota per tahun, lalu memperbarui status. Bila salah satu langkah gagal,
// seluruh perubahan dibatalkan (rollback).
func (r *CutiRepo) Verifikasi(ctx context.Context, id, verifierID, status int, catatan string) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var pegawaiID, jenisID, jumlah int
	var awalStr, akhirStr, metodeHitung, jenisNama string
	var potongKuota bool
	err = tx.QueryRowContext(ctx,
		`SELECT c.pegawai_id, c.jenis_cuti_id, c.jumlah_hari,
		        to_char(c.tanggal_awal,'YYYY-MM-DD'), to_char(c.tanggal_akhir,'YYYY-MM-DD'),
		        jc.metode_hitung, jc.potong_kuota, jc.nama
		 FROM cuti c
		 JOIN jenis_cuti jc ON jc.id = c.jenis_cuti_id
		 WHERE c.id=$1 AND c.status=$2
		 FOR UPDATE OF c`,
		id, model.StatusPengajuan,
	).Scan(&pegawaiID, &jenisID, &jumlah, &awalStr, &akhirStr, &metodeHitung, &potongKuota, &jenisNama)
	if err == sql.ErrNoRows {
		return ErrNotFound
	}
	if err != nil {
		return err
	}

	if status == model.StatusDisetujui {
		// Serialisasi persetujuan per pegawai. Tanpa lock ini, dua transaksi
		// untuk pengajuan berbeda dapat sama-sama lolos pemeriksaan bentrok.
		var lockAcquired bool
		if err := tx.QueryRowContext(ctx,
			`SELECT pg_advisory_xact_lock($1, $2) IS NULL`, cutiApprovalLockNamespace, pegawaiID,
		).Scan(&lockAcquired); err != nil {
			return err
		}

		// Cegah dua cuti disetujui yang tanggalnya saling beririsan.
		var bentrok bool
		if err := tx.QueryRowContext(ctx,
			`SELECT EXISTS (
			   SELECT 1 FROM cuti
			   WHERE pegawai_id = $1
			     AND status = $2
			     AND id <> $3
			     AND tanggal_awal <= $5::date
			     AND tanggal_akhir >= $4::date
			 )`,
			pegawaiID, model.StatusDisetujui, id, awalStr, akhirStr,
		).Scan(&bentrok); err != nil {
			return err
		}
		if bentrok {
			return ErrCutiBentrok
		}

		if potongKuota {
			awal, err := service.ParseDate(awalStr)
			if err != nil {
				return err
			}
			akhir, err := service.ParseDate(akhirStr)
			if err != nil {
				return err
			}

			// Hari libur tambahan OPD ikut mengurangi hari kerja dan kuota.
			holidayRows, err := tx.QueryContext(ctx,
				`SELECT tanggal::text FROM hari_libur WHERE opd_id=(SELECT opd_id FROM cuti WHERE id=$1)
				 AND tanggal BETWEEN $2::date AND $3::date`, id, awalStr, akhirStr,
			)
			if err != nil {
				return err
			}
			additionalHolidays := make(map[string]struct{})
			for holidayRows.Next() {
				var holiday string
				if err := holidayRows.Scan(&holiday); err != nil {
					holidayRows.Close()
					return err
				}
				additionalHolidays[holiday] = struct{}{}
			}
			if err := holidayRows.Err(); err != nil {
				holidayRows.Close()
				return err
			}
			holidayRows.Close()

			// Potong kuota pada tiap tahun kalender yang dilalui rentang cuti.
			for tahun, hari := range service.SebaranHariDenganLibur(awal, akhir, metodeHitung, additionalHolidays) {
				// Pastikan baris kuota tahun tersebut ada (mis. cuti lintas tahun),
				// memakai kuota tahunan bawaan jenis cuti.
				if _, err := tx.ExecContext(ctx,
					`INSERT INTO kuota_cuti (pegawai_id, jenis_cuti_id, tahun, kuota, terpakai)
					 SELECT $1, $2, $3, jc.kuota_tahunan, 0
					 FROM jenis_cuti jc WHERE jc.id = $2
					 ON CONFLICT (pegawai_id, jenis_cuti_id, tahun) DO NOTHING`,
					pegawaiID, jenisID, tahun,
				); err != nil {
					return err
				}

				var kuotaCutiID int
				err := tx.QueryRowContext(ctx,
					`UPDATE kuota_cuti SET terpakai = terpakai + $1
					 WHERE pegawai_id=$2 AND jenis_cuti_id=$3 AND tahun=$4
					   AND (kuota - terpakai) >= $1
					 RETURNING id`,
					hari, pegawaiID, jenisID, tahun,
				).Scan(&kuotaCutiID)
				if err == sql.ErrNoRows {
					return ErrKuotaTidakCukup
				}
				if err != nil {
					return err
				}

				if _, err := tx.ExecContext(ctx,
					`INSERT INTO transaksi_kuota (
					   kuota_cuti_id, pegawai_id, jenis_cuti_id, tahun, cuti_id,
					   jenis_transaksi, perubahan_hari, keterangan
					 ) VALUES ($1,$2,$3,$4,$5,'pemakaian',$6,$7)`,
					kuotaCutiID, pegawaiID, jenisID, tahun, id, -hari,
					fmt.Sprintf("Pemakaian cuti #%d yang disetujui", id),
				); err != nil {
					return err
				}
			}
		}
	}

	res, err := tx.ExecContext(ctx,
		`UPDATE cuti SET status=$1, catatan_verifikasi=$2, verified_by=$3, verified_at=now(), updated_at=now()
		 WHERE id=$4 AND status=$5`,
		status, catatan, verifierID, id, model.StatusPengajuan,
	)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	judul := "Pengajuan cuti disetujui"
	kind := "cuti_disetujui"
	if status == model.StatusDitolak {
		judul = "Pengajuan cuti ditolak"
		kind = "cuti_ditolak"
	}
	pesan := fmt.Sprintf("%s tanggal %s sampai %s.", jenisNama, awalStr, akhirStr)
	if status == model.StatusDitolak && strings.TrimSpace(catatan) != "" {
		pesan += " Catatan: " + strings.TrimSpace(catatan)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO notifications (recipient_pegawai_id, cuti_id, kind, title, message)
		 VALUES ($1,$2,$3,$4,$5)`, pegawaiID, id, kind, judul, pesan,
	); err != nil {
		return err
	}

	return tx.Commit()
}

func (r *CutiRepo) Kalender(ctx context.Context, opdID int, dari, sampai string) ([]model.KalenderCuti, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT c.id, c.pegawai_id, p.nama, jc.kode, jc.nama,
		        c.tanggal_awal::text, c.tanggal_akhir::text, c.jumlah_hari, c.status
		 FROM cuti c
		 JOIN pegawai p ON p.id=c.pegawai_id
		 JOIN jenis_cuti jc ON jc.id=c.jenis_cuti_id
		 WHERE c.opd_id=$1 AND c.status IN ($2,$3)
		   AND c.tanggal_awal <= $5::date AND c.tanggal_akhir >= $4::date
		 ORDER BY c.tanggal_awal, p.nama
		 LIMIT 2000`, opdID, model.StatusPengajuan, model.StatusDisetujui, dari, sampai,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]model.KalenderCuti, 0)
	for rows.Next() {
		var item model.KalenderCuti
		if err := rows.Scan(&item.ID, &item.PegawaiID, &item.NamaPegawai, &item.KodeJenis, &item.NamaJenis, &item.TanggalAwal, &item.TanggalAkhir, &item.JumlahHari, &item.Status); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (r *CutiRepo) RingkasanTransaksiKuota(ctx context.Context, pegawaiID int, kodeJenis string, tahun int) (model.RingkasanKuota, error) {
	var ringkasan model.RingkasanKuota
	ringkasan.Tahun = tahun
	err := r.db.QueryRowContext(ctx,
		`SELECT COALESCE(kc.kuota, jc.kuota_tahunan),
		        COALESCE(kc.terpakai, 0)
		 FROM jenis_cuti jc
		 LEFT JOIN kuota_cuti kc
		   ON kc.jenis_cuti_id = jc.id
		  AND kc.pegawai_id = $1
		  AND kc.tahun = $2
		 WHERE jc.kode = $3`,
		pegawaiID, tahun, kodeJenis,
	).Scan(&ringkasan.Kuota, &ringkasan.Terpakai)
	if err != nil {
		return ringkasan, err
	}
	ringkasan.Sisa = service.SisaKuota(ringkasan.Kuota, ringkasan.Terpakai)

	rows, err := r.db.QueryContext(ctx,
		`SELECT tk.id, tk.pegawai_id, COALESCE(p.nip, ''), COALESCE(p.nomor_wa, ''), p.nama,
		        tk.jenis_cuti_id, jc.kode, jc.nama,
		        tk.tahun, tk.jenis_transaksi, tk.perubahan_hari, tk.keterangan,
		        tk.cuti_id,
		        to_char(c.tanggal_awal, 'YYYY-MM-DD'),
		        to_char(c.tanggal_akhir, 'YYYY-MM-DD'),
		        c.jumlah_hari,
		        COALESCE(c.alasan, ''),
		        to_char(tk.created_at, 'YYYY-MM-DD"T"HH24:MI:SSOF')
		 FROM transaksi_kuota tk
		 JOIN pegawai p ON p.id = tk.pegawai_id
		 JOIN jenis_cuti jc ON jc.id = tk.jenis_cuti_id
		 LEFT JOIN cuti c ON c.id = tk.cuti_id
		 WHERE tk.pegawai_id=$1 AND tk.jenis_cuti_id=(
		   SELECT id FROM jenis_cuti WHERE kode=$2
		 ) AND tk.tahun=$3
		 ORDER BY tk.created_at, tk.id`,
		pegawaiID, kodeJenis, tahun,
	)
	if err != nil {
		return ringkasan, err
	}
	defer rows.Close()

	ringkasan.Transaksi = []model.TransaksiKuota{}
	for rows.Next() {
		var transaksi model.TransaksiKuota
		var cutiID sql.NullInt64
		var tanggalAwal, tanggalAkhir, createdAt sql.NullString
		var jumlahHari sql.NullInt64
		if err := rows.Scan(
			&transaksi.ID, &transaksi.PegawaiID, &transaksi.NIP, &transaksi.NomorWA, &transaksi.NamaPegawai,
			&transaksi.JenisCutiID, &transaksi.KodeJenisCuti, &transaksi.NamaJenisCuti,
			&transaksi.Tahun, &transaksi.JenisTransaksi, &transaksi.PerubahanHari, &transaksi.Keterangan,
			&cutiID, &tanggalAwal, &tanggalAkhir, &jumlahHari, &transaksi.AlasanCuti, &createdAt,
		); err != nil {
			return ringkasan, err
		}
		if cutiID.Valid {
			id := int(cutiID.Int64)
			transaksi.CutiID = &id
		}
		if tanggalAwal.Valid {
			transaksi.TanggalAwal = &tanggalAwal.String
		}
		if tanggalAkhir.Valid {
			transaksi.TanggalAkhir = &tanggalAkhir.String
		}
		if jumlahHari.Valid {
			hari := int(jumlahHari.Int64)
			transaksi.JumlahHariCuti = &hari
		}
		transaksi.CreatedAt = createdAt.String
		ringkasan.Transaksi = append(ringkasan.Transaksi, transaksi)
	}
	if err := rows.Err(); err != nil {
		return ringkasan, err
	}
	return ringkasan, nil
}

func nullIfEmpty(s string) any {
	if s == "" {
		return nil
	}
	return s
}
