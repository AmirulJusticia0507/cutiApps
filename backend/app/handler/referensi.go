package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"cutiapps/backend/app/httpx"
	"cutiapps/backend/app/middleware"
	"cutiapps/backend/app/model"
	"cutiapps/backend/app/repository"
	"cutiapps/backend/app/service"
)

type ReferensiHandler struct{ repo *repository.ReferensiRepo }

func NewReferensiHandler(r *repository.ReferensiRepo) *ReferensiHandler {
	return &ReferensiHandler{repo: r}
}

func (h *ReferensiHandler) ListHariLibur(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	list, err := h.repo.ListHariLibur(c.Request.Context(), claims.OPDID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil kalender hari libur")
		return
	}
	httpx.OK(c, http.StatusOK, list)
}

func (h *ReferensiHandler) SaveHariLibur(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	var item model.HariLibur
	if err := c.ShouldBindJSON(&item); err != nil {
		httpx.Error(c, http.StatusBadRequest, "tanggal, nama, dan jenis hari libur wajib diisi")
		return
	}
	if _, err := service.ParseDate(item.Tanggal); err != nil || strings.TrimSpace(item.Nama) == "" || len([]rune(item.Nama)) > 120 {
		httpx.Error(c, http.StatusBadRequest, "tanggal atau nama hari libur tidak valid")
		return
	}
	item.Nama = strings.TrimSpace(item.Nama)
	if item.Jenis != "Libur nasional" && item.Jenis != "Cuti bersama" {
		httpx.Error(c, http.StatusBadRequest, "jenis harus Libur nasional atau Cuti bersama")
		return
	}
	result, err := h.repo.SaveHariLibur(c.Request.Context(), claims.OPDID, item)
	if err != nil {
		if errors.Is(err, repository.ErrHariLiburDipakai) {
			httpx.Error(c, http.StatusConflict, "tanggal sudah tercakup pengajuan pending atau disetujui dan tidak dapat diubah")
			return
		}
		httpx.Error(c, http.StatusInternalServerError, "gagal menyimpan hari libur")
		return
	}
	httpx.OK(c, http.StatusOK, result)
}

func (h *ReferensiHandler) DeleteHariLibur(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id < 1 {
		httpx.Error(c, http.StatusBadRequest, "id hari libur tidak valid")
		return
	}
	count, err := h.repo.DeleteHariLibur(c.Request.Context(), claims.OPDID, id)
	if err != nil {
		if errors.Is(err, repository.ErrHariLiburDipakai) {
			httpx.Error(c, http.StatusConflict, "tanggal sudah tercakup pengajuan pending atau disetujui dan tidak dapat dihapus")
			return
		}
		httpx.Error(c, http.StatusInternalServerError, "gagal menghapus hari libur")
		return
	}
	if count == 0 {
		httpx.Error(c, http.StatusNotFound, "hari libur tidak ditemukan")
		return
	}
	c.Status(http.StatusNoContent)
}

// ListOPD: GET /api/opd
func (h *ReferensiHandler) ListOPD(c *gin.Context) {
	list, err := h.repo.ListOPD(c.Request.Context())
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data OPD")
		return
	}
	httpx.OK(c, http.StatusOK, list)
}

type opdInput struct {
	Kode string `json:"kode" binding:"required"`
	Nama string `json:"nama" binding:"required"`
}

// CreateOPD: POST /api/opd
func (h *ReferensiHandler) CreateOPD(c *gin.Context) {
	var req opdInput
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "kode dan nama OPD wajib diisi")
		return
	}
	o, err := h.repo.CreateOPD(c.Request.Context(), req.Kode, req.Nama)
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "gagal membuat OPD (mungkin kode sudah dipakai)")
		return
	}
	httpx.OK(c, http.StatusCreated, o)
}

// UpdateNamaOPDSendiri: PUT /api/opd/nama — admin hanya mengubah nama OPD miliknya.
func (h *ReferensiHandler) UpdateNamaOPDSendiri(c *gin.Context) {
	var req struct {
		Nama string `json:"nama" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "nama instansi wajib diisi")
		return
	}
	req.Nama = strings.TrimSpace(req.Nama)
	if len([]rune(req.Nama)) == 0 || len([]rune(req.Nama)) > 150 {
		httpx.Error(c, http.StatusBadRequest, "nama instansi harus 1 sampai 150 karakter")
		return
	}
	claims, _ := middleware.Claims(c)
	opd, err := h.repo.UpdateNamaOPD(c.Request.Context(), claims.OPDID, req.Nama)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal menyimpan nama instansi")
		return
	}
	httpx.OK(c, http.StatusOK, opd)
}

// ListJenisCuti: GET /api/jenis-cuti
func (h *ReferensiHandler) ListJenisCuti(c *gin.Context) {
	list, err := h.repo.ListJenisCuti(c.Request.Context())
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data jenis cuti")
		return
	}
	httpx.OK(c, http.StatusOK, list)
}

// CreateJenisCuti: POST /api/jenis-cuti
func (h *ReferensiHandler) CreateJenisCuti(c *gin.Context) {
	var req model.JenisCuti
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "data jenis cuti tidak valid")
		return
	}
	if req.MetodeHitung != model.HitungHariKerja && req.MetodeHitung != model.HitungHariKalender {
		httpx.Error(c, http.StatusBadRequest, "metode_hitung harus hari_kerja atau hari_kalender")
		return
	}
	j, err := h.repo.CreateJenisCuti(c.Request.Context(), req)
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "gagal membuat jenis cuti (mungkin kode sudah dipakai)")
		return
	}
	httpx.OK(c, http.StatusCreated, j)
}
