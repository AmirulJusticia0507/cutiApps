package handler

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	pdfapi "github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/phpdave11/gofpdf"

	"cutiapps/backend/app/config"
	"cutiapps/backend/app/httpx"
	"cutiapps/backend/app/middleware"
	"cutiapps/backend/app/model"
	"cutiapps/backend/app/repository"
	"cutiapps/backend/app/service"
	"cutiapps/backend/app/storage"
)

type CutiHandler struct {
	repo      *repository.CutiRepo
	pegawai   *repository.PegawaiRepo
	referensi *repository.ReferensiRepo
	cfg       config.Config
	blob      *storage.VercelBlob
}

func (h *CutiHandler) calculateLeaveDays(ctx context.Context, opdID int, awal, akhir time.Time, method string) (int, error) {
	additionalHolidays, err := h.referensi.ListHariLiburDates(ctx, opdID, awal.Format(service.DateLayout), akhir.Format(service.DateLayout))
	if err != nil {
		return 0, err
	}
	return service.HitungHariDenganLibur(awal, akhir, method, additionalHolidays), nil
}

func NewCutiHandler(c *repository.CutiRepo, p *repository.PegawaiRepo, r *repository.ReferensiRepo, cfg config.Config) *CutiHandler {
	return &CutiHandler{
		repo: c, pegawai: p, referensi: r, cfg: cfg,
		blob: storage.NewVercelBlob(cfg.BlobReadWriteToken, cfg.BlobOIDCToken, cfg.BlobStoreID),
	}
}

// List: GET /api/cuti (laporan + filter)
func (h *CutiHandler) List(c *gin.Context) {
	claims, _ := middleware.Claims(c)

	f := repository.CutiFilter{Page: atoiDefault(c.Query("page"), 1), Limit: atoiDefault(c.Query("limit"), 10)}
	if f.Limit > 100 {
		f.Limit = 100
	}

	// Pembatasan akses: pegawai hanya data sendiri, admin hanya OPD-nya.
	if claims.Role == model.RolePegawai {
		pid := claims.PegawaiID
		f.PegawaiID = &pid
	} else {
		opd := claims.OPDID
		f.OPDID = &opd
		if v := c.Query("pegawai_id"); v != "" {
			if id, err := strconv.Atoi(v); err == nil {
				f.PegawaiID = &id
			}
		}
	}

	if v := c.Query("status"); v != "" {
		if s, err := strconv.Atoi(v); err == nil {
			f.Status = &s
		}
	}
	if v := c.Query("jenis_cuti"); v != "" {
		jc, err := h.referensi.GetJenisCutiByKode(c.Request.Context(), v)
		if err == nil {
			f.JenisCutiID = &jc.ID
		}
	}
	f.TanggalAwal = c.Query("tanggal_awal")
	f.TanggalAkhir = c.Query("tanggal_akhir")

	data, total, err := h.repo.List(c.Request.Context(), f)
	if err != nil {
		log.Printf("gagal mengambil daftar cuti: %v", err)
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data cuti")
		return
	}

	httpx.OK(c, http.StatusOK, gin.H{
		"data":  data,
		"total": total,
		"page":  f.Page,
		"limit": f.Limit,
	})
}

// RingkasanPerJenis mengembalikan jumlah pengajuan tiap jenis cuti dalam cakupan akun.
func (h *CutiHandler) RingkasanPerJenis(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	pegawaiID := 0
	if claims.Role == model.RolePegawai {
		pegawaiID = claims.PegawaiID
	}

	result, err := h.repo.RingkasanPerJenis(c.Request.Context(), claims.OPDID, pegawaiID)
	if err != nil {
		log.Printf("gagal mengambil ringkasan cuti per jenis OPD %d: %v", claims.OPDID, err)
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil ringkasan cuti per jenis")
		return
	}
	httpx.OK(c, http.StatusOK, result)
}

func (h *CutiHandler) Kalender(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	dari, errDari := service.ParseDate(c.Query("dari"))
	sampai, errSampai := service.ParseDate(c.Query("sampai"))
	if errDari != nil || errSampai != nil || !service.ValidRentang(dari, sampai) || sampai.Sub(dari) > 62*24*time.Hour {
		httpx.Error(c, http.StatusBadRequest, "rentang kalender tidak valid atau melebihi 63 hari")
		return
	}
	items, err := h.repo.Kalender(c.Request.Context(), claims.OPDID, dari.Format(service.DateLayout), sampai.Format(service.DateLayout))
	if err != nil {
		log.Printf("gagal mengambil kalender cuti OPD %d: %v", claims.OPDID, err)
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil kalender cuti")
		return
	}
	httpx.OK(c, http.StatusOK, items)
}

// KuotaTransaksi: GET /api/kuota/transaksi
func (h *CutiHandler) KuotaTransaksi(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	pegawaiID := claims.PegawaiID
	if claims.Role == model.RoleAdmin {
		id, err := strconv.Atoi(c.Query("pegawai_id"))
		if err != nil || id <= 0 {
			httpx.Error(c, http.StatusBadRequest, "pegawai_id wajib diisi")
			return
		}
		pegawaiID = id
		pegawai, err := h.pegawai.FindByID(c.Request.Context(), pegawaiID)
		if err == sql.ErrNoRows {
			httpx.Error(c, http.StatusNotFound, "pegawai tidak ditemukan")
			return
		}
		if err != nil {
			httpx.Error(c, http.StatusInternalServerError, "gagal memeriksa data pegawai")
			return
		}
		if pegawai.OPDID != claims.OPDID {
			httpx.Error(c, http.StatusForbidden, "tidak dapat melihat kuota pegawai di luar OPD Anda")
			return
		}
	}

	kodeJenis := c.DefaultQuery("jenis_cuti", "CT")
	tahun := time.Now().Year()
	if value := c.Query("tahun"); value != "" {
		parsed, err := strconv.Atoi(value)
		if err != nil || parsed < 1900 || parsed > 9999 {
			httpx.Error(c, http.StatusBadRequest, "tahun tidak valid")
			return
		}
		tahun = parsed
	}

	ringkasan, err := h.repo.RingkasanTransaksiKuota(c.Request.Context(), pegawaiID, kodeJenis, tahun)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "jenis cuti tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil transaksi kuota")
		return
	}
	httpx.OK(c, http.StatusOK, ringkasan)
}

// ResetKuota: POST /api/kuota/reset — reset semua kuota pegawai aktif berakun WhatsApp pada OPD admin.
func (h *CutiHandler) ResetKuota(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	var request struct {
		Tahun      int   `json:"tahun"`
		PegawaiIDs []int `json:"pegawai_ids"`
	}
	if err := c.ShouldBindJSON(&request); err != nil || request.Tahun < 1900 || request.Tahun > 9999 || len(request.PegawaiIDs) == 0 {
		httpx.Error(c, http.StatusBadRequest, "tahun dan pegawai yang dipilih wajib valid")
		return
	}

	jumlah, err := h.repo.ResetKuotaCuti(c.Request.Context(), claims.OPDID, claims.PegawaiID, request.Tahun, request.PegawaiIDs)
	if err != nil {
		if errors.Is(err, repository.ErrPegawaiResetKuotaTidakValid) {
			httpx.Error(c, http.StatusBadRequest, "pilihan pegawai tidak valid atau di luar OPD Anda")
			return
		}
		log.Printf("gagal reset kuota cuti tahun %d OPD %d: %v", request.Tahun, claims.OPDID, err)
		httpx.Error(c, http.StatusInternalServerError, "gagal mereset kuota cuti")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{"tahun": request.Tahun, "pegawai_diproses": jumlah})
}

// Get: GET /api/cuti/:id
func (h *CutiHandler) Get(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id := pathID(c)
	if id == 0 {
		httpx.Error(c, http.StatusBadRequest, "id tidak valid")
		return
	}

	cuti, err := h.repo.FindByID(c.Request.Context(), id)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "data cuti tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data cuti")
		return
	}

	if !canAccess(claims.Role, claims.PegawaiID, claims.OPDID, cuti) {
		httpx.Error(c, http.StatusForbidden, "tidak memiliki akses ke data ini")
		return
	}
	httpx.OK(c, http.StatusOK, cuti)
}

// Create: POST /api/cuti (multipart/form-data)
func (h *CutiHandler) Create(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	h.limitRequestBody(c)

	jenisID, err := strconv.Atoi(c.PostForm("jenis_cuti_id"))
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "jenis cuti wajib dipilih")
		return
	}

	// Tentukan pegawai target.
	var targetPegawaiID int
	if claims.Role == model.RolePegawai {
		targetPegawaiID = claims.PegawaiID
	} else {
		targetPegawaiID, err = strconv.Atoi(c.PostForm("pegawai_id"))
		if err != nil {
			httpx.Error(c, http.StatusBadRequest, "pegawai wajib dipilih")
			return
		}
		peg, err := h.pegawai.FindByID(c.Request.Context(), targetPegawaiID)
		if err != nil || peg.OPDID != claims.OPDID {
			httpx.Error(c, http.StatusBadRequest, "pegawai tidak valid untuk OPD Anda")
			return
		}
	}

	jenis, err := h.referensi.GetJenisCutiByID(c.Request.Context(), jenisID)
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "jenis cuti tidak ditemukan")
		return
	}

	awalStr := c.PostForm("tanggal_awal")
	akhirStr := c.PostForm("tanggal_akhir")
	awal, err1 := service.ParseDate(awalStr)
	akhir, err2 := service.ParseDate(akhirStr)
	if err1 != nil || err2 != nil {
		httpx.Error(c, http.StatusBadRequest, "format tanggal harus YYYY-MM-DD")
		return
	}
	if !service.ValidRentang(awal, akhir) {
		httpx.Error(c, http.StatusBadRequest, "tanggal akhir tidak boleh sebelum tanggal awal")
		return
	}

	jumlah, err := h.calculateLeaveDays(c.Request.Context(), claims.OPDID, awal, akhir, jenis.MetodeHitung)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memeriksa kalender hari libur")
		return
	}
	if jumlah <= 0 {
		httpx.Error(c, http.StatusBadRequest, "rentang tanggal tidak menghasilkan hari cuti")
		return
	}

	// Validasi & simpan lampiran PDF.
	var lampiranPath string
	file, ferr := c.FormFile("lampiran")
	if file != nil || jenis.WajibLampiran {
		if file == nil {
			httpx.Error(c, http.StatusBadRequest, fmt.Sprintf("lampiran PDF wajib untuk %s", jenis.Nama))
			return
		}
		if ferr != nil {
			httpx.Error(c, http.StatusBadRequest, "lampiran tidak valid")
			return
		}
		path, verr := h.saveLampiran(file)
		if verr != nil {
			httpx.Error(c, http.StatusBadRequest, verr.Error())
			return
		}
		lampiranPath = path
	}

	// Validasi bentrok dengan pengajuan lain pada tanggal yang sama.
	bentrok, err := h.repo.CekBentrok(c.Request.Context(), targetPegawaiID, awalStr, akhirStr, 0)
	if err != nil {
		h.removeLampiran(lampiranPath)
		httpx.Error(c, http.StatusInternalServerError, "gagal memeriksa jadwal cuti")
		return
	}
	if bentrok {
		h.removeLampiran(lampiranPath)
		httpx.Error(c, http.StatusConflict,
			"pegawai sudah memiliki pengajuan cuti pada rentang tanggal tersebut")
		return
	}

	// Validasi kuota (untuk jenis yang memotong kuota).
	if jenis.PotongKuota {
		sisa, err := h.referensi.SisaKuota(c.Request.Context(), targetPegawaiID, jenis.ID, awal.Year())
		if err != nil {
			h.removeLampiran(lampiranPath)
			httpx.Error(c, http.StatusInternalServerError, "gagal memeriksa kuota")
			return
		}
		if !service.KuotaCukup(sisa, jumlah) {
			h.removeLampiran(lampiranPath)
			httpx.Error(c, http.StatusBadRequest,
				fmt.Sprintf("sisa kuota %s tidak mencukupi (%d dari %d hari)", jenis.Nama, sisa, jumlah))
			return
		}
	}

	opdID := claims.OPDID
	if claims.Role == model.RolePegawai {
		opdID = claims.OPDID
	}

	id, err := h.repo.Create(c.Request.Context(), repository.CutiCreate{
		PegawaiID:    targetPegawaiID,
		OPDID:        opdID,
		SubmittedBy:  claims.PegawaiID,
		JenisCutiID:  jenis.ID,
		TanggalAwal:  awalStr,
		TanggalAkhir: akhirStr,
		JumlahHari:   jumlah,
		Alasan:       c.PostForm("alasan"),
		LampiranPath: lampiranPath,
	})
	if err != nil {
		h.removeLampiran(lampiranPath)
		httpx.Error(c, http.StatusInternalServerError, "gagal menyimpan pengajuan cuti")
		return
	}

	cuti, _ := h.repo.FindByID(c.Request.Context(), id)
	httpx.OK(c, http.StatusCreated, cuti)
}

// Update: PUT /api/cuti/:id (hanya status 1)
func (h *CutiHandler) Update(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	h.limitRequestBody(c)
	id := pathID(c)
	if id == 0 {
		httpx.Error(c, http.StatusBadRequest, "id tidak valid")
		return
	}

	cuti, err := h.repo.FindByID(c.Request.Context(), id)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "data cuti tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data cuti")
		return
	}
	if !canAccess(claims.Role, claims.PegawaiID, claims.OPDID, cuti) {
		httpx.Error(c, http.StatusForbidden, "tidak memiliki akses ke data ini")
		return
	}
	if cuti.Status != model.StatusPengajuan {
		httpx.Error(c, http.StatusBadRequest, "hanya pengajuan berstatus 1 yang dapat diedit")
		return
	}

	jenisID, err := strconv.Atoi(c.PostForm("jenis_cuti_id"))
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "jenis cuti wajib dipilih")
		return
	}
	jenis, err := h.referensi.GetJenisCutiByID(c.Request.Context(), jenisID)
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "jenis cuti tidak ditemukan")
		return
	}

	awalStr := c.PostForm("tanggal_awal")
	akhirStr := c.PostForm("tanggal_akhir")
	awal, err1 := service.ParseDate(awalStr)
	akhir, err2 := service.ParseDate(akhirStr)
	if err1 != nil || err2 != nil {
		httpx.Error(c, http.StatusBadRequest, "format tanggal harus YYYY-MM-DD")
		return
	}
	if !service.ValidRentang(awal, akhir) {
		httpx.Error(c, http.StatusBadRequest, "tanggal akhir tidak boleh sebelum tanggal awal")
		return
	}

	jumlah, err := h.calculateLeaveDays(c.Request.Context(), cuti.OPDID, awal, akhir, jenis.MetodeHitung)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memeriksa kalender hari libur")
		return
	}
	if jumlah <= 0 {
		httpx.Error(c, http.StatusBadRequest, "rentang tanggal tidak menghasilkan hari cuti")
		return
	}

	var lampiranPath string
	file, _ := c.FormFile("lampiran")
	if file != nil {
		path, verr := h.saveLampiran(file)
		if verr != nil {
			httpx.Error(c, http.StatusBadRequest, verr.Error())
			return
		}
		lampiranPath = path
	} else if jenis.WajibLampiran && cuti.LampiranPath == "" {
		httpx.Error(c, http.StatusBadRequest, fmt.Sprintf("lampiran PDF wajib untuk %s", jenis.Nama))
		return
	}

	// Validasi bentrok, mengecualikan pengajuan yang sedang diedit.
	bentrok, err := h.repo.CekBentrok(c.Request.Context(), cuti.PegawaiID, awalStr, akhirStr, id)
	if err != nil {
		h.removeLampiran(lampiranPath)
		httpx.Error(c, http.StatusInternalServerError, "gagal memeriksa jadwal cuti")
		return
	}
	if bentrok {
		h.removeLampiran(lampiranPath)
		httpx.Error(c, http.StatusConflict,
			"pegawai sudah memiliki pengajuan cuti pada rentang tanggal tersebut")
		return
	}

	if jenis.PotongKuota {
		sisa, err := h.referensi.SisaKuota(c.Request.Context(), cuti.PegawaiID, jenis.ID, awal.Year())
		if err != nil {
			h.removeLampiran(lampiranPath)
			httpx.Error(c, http.StatusInternalServerError, "gagal memeriksa kuota")
			return
		}
		// Saat edit, kuota milik pengajuan ini belum terpakai sehingga dihitung penuh.
		if !service.KuotaCukup(sisa, jumlah) {
			h.removeLampiran(lampiranPath)
			httpx.Error(c, http.StatusBadRequest,
				fmt.Sprintf("sisa kuota %s tidak mencukupi (%d dari %d hari)", jenis.Nama, sisa, jumlah))
			return
		}
	}

	if err := h.repo.Update(c.Request.Context(), id, repository.CutiUpdate{
		JenisCutiID:  jenis.ID,
		TanggalAwal:  awalStr,
		TanggalAkhir: akhirStr,
		JumlahHari:   jumlah,
		Alasan:       c.PostForm("alasan"),
		LampiranPath: lampiranPath,
	}); err != nil {
		if lampiranPath != "" {
			h.removeLampiran(lampiranPath)
		}
		httpx.Error(c, http.StatusInternalServerError, "gagal mengubah pengajuan cuti")
		return
	}
	// Lampiran lama diganti dengan yang baru: bersihkan berkas lama.
	if lampiranPath != "" && cuti.LampiranPath != "" && cuti.LampiranPath != lampiranPath {
		h.removeLampiran(cuti.LampiranPath)
	}

	updated, _ := h.repo.FindByID(c.Request.Context(), id)
	httpx.OK(c, http.StatusOK, updated)
}

// Delete: DELETE /api/cuti/:id (khusus admin, status 2 final tidak bisa dihapus)
func (h *CutiHandler) Delete(c *gin.Context) {
	id := pathID(c)
	if id == 0 {
		httpx.Error(c, http.StatusBadRequest, "id tidak valid")
		return
	}

	cuti, err := h.repo.FindByID(c.Request.Context(), id)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "data cuti tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data cuti")
		return
	}

	claims, _ := middleware.Claims(c)
	if cuti.OPDID != claims.OPDID {
		httpx.Error(c, http.StatusForbidden, "tidak dapat menghapus data di luar OPD Anda")
		return
	}
	if cuti.Status == model.StatusDisetujui {
		httpx.Error(c, http.StatusBadRequest, "pengajuan yang sudah disetujui bersifat final")
		return
	}

	n, err := h.repo.Delete(c.Request.Context(), id)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal menghapus data cuti")
		return
	}
	if n == 0 {
		httpx.Error(c, http.StatusNotFound, "data cuti tidak ditemukan")
		return
	}
	h.removeLampiran(cuti.LampiranPath)
	c.Status(http.StatusNoContent)
}

// DeleteLampiran menghapus lampiran tanpa menghapus data pengajuan.
func (h *CutiHandler) DeleteLampiran(c *gin.Context) {
	id := pathID(c)
	if id == 0 {
		httpx.Error(c, http.StatusBadRequest, "id tidak valid")
		return
	}

	cuti, err := h.repo.FindByID(c.Request.Context(), id)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "data cuti tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data cuti")
		return
	}

	claims, _ := middleware.Claims(c)
	if cuti.OPDID != claims.OPDID {
		httpx.Error(c, http.StatusForbidden, "tidak dapat menghapus lampiran di luar OPD Anda")
		return
	}
	if cuti.Status == model.StatusDisetujui {
		httpx.Error(c, http.StatusBadRequest, "lampiran pengajuan yang sudah disetujui bersifat final")
		return
	}
	if cuti.LampiranPath == "" {
		httpx.Error(c, http.StatusNotFound, "lampiran tidak tersedia")
		return
	}

	rows, err := h.repo.ClearLampiran(c.Request.Context(), id, cuti.LampiranPath)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal menghapus lampiran")
		return
	}
	if rows == 0 {
		httpx.Error(c, http.StatusConflict, "lampiran sudah berubah; muat ulang data cuti")
		return
	}
	h.removeLampiran(cuti.LampiranPath)
	c.Status(http.StatusNoContent)
}

// Lampiran: GET /api/cuti/:id/lampiran
func (h *CutiHandler) Lampiran(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id := pathID(c)
	if id == 0 {
		httpx.Error(c, http.StatusBadRequest, "id tidak valid")
		return
	}

	cuti, err := h.repo.FindByID(c.Request.Context(), id)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "data cuti tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data cuti")
		return
	}
	if !canAccess(claims.Role, claims.PegawaiID, claims.OPDID, cuti) {
		httpx.Error(c, http.StatusForbidden, "tidak memiliki akses ke lampiran ini")
		return
	}
	if cuti.LampiranPath == "" {
		httpx.Error(c, http.StatusNotFound, "lampiran tidak tersedia")
		return
	}

	path := filepath.Join(h.cfg.UploadDir, filepath.Base(cuti.LampiranPath))
	cleanup := func() {}
	if h.blob != nil && strings.HasPrefix(cuti.LampiranPath, "https://") {
		remote, err := h.blob.Get(c.Request.Context(), cuti.LampiranPath)
		if err != nil {
			httpx.Error(c, http.StatusNotFound, "berkas lampiran tidak ditemukan")
			return
		}
		tmp, err := os.CreateTemp("", "cutiapps-lampiran-*.pdf")
		if err != nil {
			remote.Close()
			httpx.Error(c, http.StatusInternalServerError, "gagal menyiapkan lampiran PDF")
			return
		}
		path = tmp.Name()
		_, copyErr := io.Copy(tmp, remote)
		remote.Close()
		if closeErr := tmp.Close(); copyErr == nil {
			copyErr = closeErr
		}
		if copyErr != nil {
			os.Remove(path)
			httpx.Error(c, http.StatusInternalServerError, "gagal menyiapkan lampiran PDF")
			return
		}
		cleanup = func() { _ = os.Remove(path) }
	} else if _, err := os.Stat(path); err != nil {
		httpx.Error(c, http.StatusNotFound, "berkas lampiran tidak ditemukan")
		return
	}
	defer cleanup()

	merged, err := h.buildLampiranPDF(cuti, path)
	if err != nil {
		log.Printf("gagal membuat lampiran berheader: %v", err)
		httpx.Error(c, http.StatusInternalServerError, "gagal menyiapkan lampiran PDF")
		return
	}
	defer os.RemoveAll(filepath.Dir(merged))

	c.Header("Content-Disposition", fmt.Sprintf("inline; filename=\"lampiran-cuti-%d.pdf\"", cuti.ID))
	c.Header("Cache-Control", "private, no-store")
	c.File(merged)
}

// Verifikasi: PATCH /api/cuti/:id/verifikasi
func (h *CutiHandler) Verifikasi(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id := pathID(c)
	if id == 0 {
		httpx.Error(c, http.StatusBadRequest, "id tidak valid")
		return
	}

	var req struct {
		Status  int    `json:"status" binding:"required"`
		Catatan string `json:"catatan"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "status verifikasi wajib diisi")
		return
	}
	if req.Status != model.StatusDisetujui && req.Status != model.StatusDitolak {
		httpx.Error(c, http.StatusBadRequest, "status verifikasi harus 2 (disetujui) atau 3 (ditolak)")
		return
	}

	cuti, err := h.repo.FindByID(c.Request.Context(), id)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "data cuti tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data cuti")
		return
	}
	if cuti.OPDID != claims.OPDID {
		httpx.Error(c, http.StatusForbidden, "tidak dapat memverifikasi data di luar OPD Anda")
		return
	}
	if cuti.Status != model.StatusPengajuan {
		httpx.Error(c, http.StatusBadRequest, "hanya pengajuan berstatus 1 yang dapat diverifikasi")
		return
	}

	if err := h.repo.Verifikasi(c.Request.Context(), id, claims.PegawaiID, req.Status, req.Catatan); err != nil {
		if err == repository.ErrKuotaTidakCukup {
			httpx.Error(c, http.StatusBadRequest, "sisa kuota tidak mencukupi untuk menyetujui pengajuan")
			return
		}
		if err == repository.ErrCutiBentrok {
			httpx.Error(c, http.StatusConflict,
				"tidak dapat disetujui karena tanggal cuti bentrok dengan cuti lain yang sudah disetujui")
			return
		}
		if err == repository.ErrNotFound {
			httpx.Error(c, http.StatusConflict, "pengajuan sudah diproses")
			return
		}
		httpx.Error(c, http.StatusInternalServerError, "gagal memproses verifikasi")
		return
	}

	updated, _ := h.repo.FindByID(c.Request.Context(), id)
	httpx.OK(c, http.StatusOK, updated)
}

// ── helpers ──────────────────────────────────────────────────

func (h *CutiHandler) buildLampiranPDF(cuti *model.Cuti, originalPath string) (string, error) {
	dir, err := os.MkdirTemp("", "cutiapps-lampiran-*")
	if err != nil {
		return "", err
	}
	coverPath := filepath.Join(dir, "header.pdf")
	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(16, 14, 16)
	pdf.SetTitle(fmt.Sprintf("Lampiran Cuti %d", cuti.ID), false)
	pdf.SetAuthor(cuti.OPD.Nama, false)
	pdf.AddPage()

	pdf.SetFont("Helvetica", "B", 13)
	pdf.CellFormat(178, 8, cuti.OPD.Nama, "", 1, "C", false, 0, "")
	pdf.SetFont("Helvetica", "B", 15)
	pdf.CellFormat(178, 8, "LAMPIRAN SURAT PERMOHONAN CUTI", "", 1, "C", false, 0, "")
	pdf.SetFont("Helvetica", "", 9)
	pdf.CellFormat(178, 5, fmt.Sprintf("Nomor Pengajuan: CUTI/%06d", cuti.ID), "", 1, "C", false, 0, "")
	pdf.Ln(9)

	pdf.SetFont("Helvetica", "B", 11)
	pdf.CellFormat(178, 7, "IDENTITAS PEGAWAI", "1", 1, "", false, 0, "")
	pdf.SetFont("Helvetica", "", 10)
	pdf.CellFormat(38, 7, "Nama", "L", 0, "", false, 0, "")
	pdf.CellFormat(140, 7, ": "+cuti.NamaPegawai, "R", 1, "", false, 0, "")
	pdf.CellFormat(38, 7, "Nomor WA", "LB", 0, "", false, 0, "")
	pdf.CellFormat(140, 7, ": "+cuti.NomorWA, "RB", 1, "", false, 0, "")

	pdf.Ln(5)
	pdf.SetFont("Helvetica", "B", 11)
	pdf.CellFormat(178, 7, "DETAIL CUTI", "1", 1, "", false, 0, "")
	pdf.SetFont("Helvetica", "", 10)
	pdf.CellFormat(38, 7, "Jenis Cuti", "LB", 0, "", false, 0, "")
	pdf.CellFormat(140, 7, ": "+cuti.JenisCuti.Nama, "RB", 1, "", false, 0, "")
	pdf.CellFormat(38, 7, "Tanggal", "LB", 0, "", false, 0, "")
	pdf.CellFormat(140, 7, fmt.Sprintf(": %s s.d. %s", formatPDFDate(cuti.TanggalAwal), formatPDFDate(cuti.TanggalAkhir)), "RB", 1, "", false, 0, "")
	pdf.CellFormat(38, 7, "Durasi", "LB", 0, "", false, 0, "")
	pdf.CellFormat(140, 7, fmt.Sprintf(": %d hari", cuti.JumlahHari), "RB", 1, "", false, 0, "")
	pdf.CellFormat(38, 7, "Alasan", "LB", 0, "", false, 0, "")
	pdf.MultiCell(140, 7, ": "+cuti.Alasan, "RB", "", false)

	pdf.Ln(5)
	status := "Menunggu verifikasi"
	switch cuti.Status {
	case model.StatusDisetujui:
		status = "DISETUJUI"
	case model.StatusDitolak:
		status = "DITOLAK"
	}
	pdf.SetFont("Helvetica", "B", 11)
	pdf.CellFormat(178, 7, "STATUS & VERIFIKASI", "1", 1, "", false, 0, "")
	pdf.SetFont("Helvetica", "B", 10)
	pdf.CellFormat(38, 7, "Status", "LB", 0, "", false, 0, "")
	pdf.CellFormat(140, 7, ": "+status, "RB", 1, "", false, 0, "")
	pdf.SetFont("Helvetica", "", 10)
	pdf.CellFormat(38, 7, "Catatan", "LB", 0, "", false, 0, "")
	pdf.MultiCell(140, 7, ": "+cuti.CatatanVerifikasi, "RB", "", false)
	pdf.CellFormat(38, 7, "Tanggal Proses", "LB", 0, "", false, 0, "")
	verifiedAt := "-"
	if cuti.VerifiedAt != nil {
		verifiedAt = formatPDFDateTime(*cuti.VerifiedAt)
	}
	pdf.CellFormat(140, 7, ": "+verifiedAt, "RB", 1, "", false, 0, "")

	pdf.Ln(9)
	pdf.SetFont("Helvetica", "", 10)
	pdf.CellFormat(89, 7, "", "", 0, "C", false, 0, "")
	lokasiSurat := ""
	if h.cfg.PDFCity != "" {
		lokasiSurat = h.cfg.PDFCity + ", "
	}
	pdf.CellFormat(89, 7, lokasiSurat+formatPDFDate(time.Now().Format("2006-01-02")), "", 1, "C", false, 0, "")
	pdf.CellFormat(89, 7, "Pejabat yang berwenang", "", 0, "C", false, 0, "")
	pdf.CellFormat(89, 7, "Pemohon,", "", 1, "C", false, 0, "")
	pdf.Ln(14)
	pdf.SetFont("Helvetica", "BU", 10)
	pdf.CellFormat(89, 6, cuti.VerifiedByNama, "", 0, "C", false, 0, "")
	pdf.CellFormat(89, 6, cuti.NamaPegawai, "", 1, "C", false, 0, "")
	pdf.SetFont("Helvetica", "", 9)
	pdf.CellFormat(89, 5, "", "", 0, "C", false, 0, "")
	pdf.CellFormat(89, 5, "WA: "+cuti.NomorWA, "", 1, "C", false, 0, "")

	if err := pdf.OutputFileAndClose(coverPath); err != nil {
		return "", err
	}

	mergedPath := filepath.Join(dir, "lampiran.pdf")
	if err := pdfapi.MergeCreateFile([]string{coverPath, originalPath}, mergedPath, false, nil); err != nil {
		return "", err
	}
	return mergedPath, nil
}

func formatPDFDate(value string) string {
	t, err := time.Parse("2006-01-02", value)
	if err == nil {
		return fmt.Sprintf("%02d %s %04d", t.Day(), []string{"", "Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"}[int(t.Month())], t.Year())
	}
	return value
}

func formatPDFDateTime(value string) string {
	t, err := time.Parse(time.RFC3339, value)
	if err == nil {
		return fmt.Sprintf("%02d %s %04d %02d:%02d", t.Day(), []string{"", "Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"}[int(t.Month())], t.Year(), t.Hour(), t.Minute())
	}
	return value
}

// removeLampiran menghapus berkas lampiran dari disk bila ada.
func (h *CutiHandler) removeLampiran(name string) {
	if name == "" {
		return
	}
	if h.blob != nil && strings.HasPrefix(name, "https://") {
		if err := h.blob.Delete(context.Background(), name); err != nil {
			log.Printf("gagal menghapus lampiran cloud: %v", err)
		}
		return
	}
	path := filepath.Join(h.cfg.UploadDir, filepath.Base(name))
	if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
		log.Printf("gagal menghapus lampiran %s: %v", path, err)
	}
}

func (h *CutiHandler) saveLampiran(fh *multipart.FileHeader) (string, error) {
	maxBytes := h.cfg.MaxUploadMB * 1024 * 1024
	if fh.Size > maxBytes {
		return "", fmt.Errorf("ukuran lampiran maksimal %d MB", h.cfg.MaxUploadMB)
	}

	if !strings.EqualFold(filepath.Ext(fh.Filename), ".pdf") {
		return "", fmt.Errorf("lampiran harus berformat PDF")
	}

	src, err := fh.Open()
	if err != nil {
		return "", fmt.Errorf("gagal membaca lampiran")
	}
	defer src.Close()

	head := make([]byte, 5)
	if _, err := io.ReadFull(src, head); err != nil || string(head) != "%PDF-" {
		return "", fmt.Errorf("berkas bukan PDF yang valid")
	}

	if err := os.MkdirAll(h.cfg.UploadDir, 0o755); err != nil {
		if h.blob == nil {
			return "", fmt.Errorf("gagal menyiapkan penyimpanan lampiran")
		}
	}

	buf := make([]byte, 8)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("gagal membuat nama berkas")
	}
	name := fmt.Sprintf("%d_%s.pdf", timeNowUnix(), hex.EncodeToString(buf))
	if h.blob != nil {
		src2, err := fh.Open()
		if err != nil {
			return "", fmt.Errorf("gagal membaca lampiran")
		}
		defer src2.Close()
		return h.blob.Put(context.Background(), name, src2, fh.Size)
	}
	dst := filepath.Join(h.cfg.UploadDir, name)

	// Buka ulang file dan salin utuh.
	src2, err := fh.Open()
	if err != nil {
		return "", fmt.Errorf("gagal membaca lampiran")
	}
	defer src2.Close()

	out, err := os.Create(dst)
	if err != nil {
		return "", fmt.Errorf("gagal menyimpan lampiran")
	}
	defer out.Close()

	if _, err := io.Copy(out, src2); err != nil {
		return "", fmt.Errorf("gagal menyimpan lampiran")
	}
	return name, nil
}

// limitRequestBody menolak body besar sebelum parser multipart membuat file sementara.
func (h *CutiHandler) limitRequestBody(c *gin.Context) {
	// Tambahkan 1 MiB untuk field multipart dan boundary di luar file lampiran.
	maxBytes := h.cfg.MaxUploadMB*1024*1024 + 1024*1024
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBytes)
}

func canAccess(role, pegawaiID, opdID int, cuti *model.Cuti) bool {
	if role == model.RoleAdmin {
		return cuti.OPDID == opdID
	}
	return cuti.PegawaiID == pegawaiID
}

func pathID(c *gin.Context) int {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		return 0
	}
	return id
}

func atoiDefault(s string, def int) int {
	if s == "" {
		return def
	}
	if v, err := strconv.Atoi(s); err == nil {
		return v
	}
	return def
}
