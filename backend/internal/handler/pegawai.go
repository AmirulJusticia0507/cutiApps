package handler

import (
	"database/sql"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"

	"cutiapps/backend/internal/httpx"
	"cutiapps/backend/internal/middleware"
	"cutiapps/backend/internal/model"
	"cutiapps/backend/internal/repository"
)

type PegawaiHandler struct {
	repo    *repository.PegawaiRepo
	history *repository.PasswordHistoryRepo
}

func NewPegawaiHandler(r *repository.PegawaiRepo, h *repository.PasswordHistoryRepo) *PegawaiHandler {
	return &PegawaiHandler{repo: r, history: h}
}

// List: GET /api/pegawai (pegawai pada OPD admin)
func (h *PegawaiHandler) List(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	list, err := h.repo.List(c.Request.Context(), claims.OPDID, c.Query("q"))
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data pegawai")
		return
	}
	httpx.OK(c, http.StatusOK, list)
}

// Get: GET /api/pegawai/:id
func (h *PegawaiHandler) Get(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "id tidak valid")
		return
	}

	p, err := h.repo.FindByID(c.Request.Context(), id)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "pegawai tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data pegawai")
		return
	}
	if p.OPDID != claims.OPDID {
		httpx.Error(c, http.StatusForbidden, "tidak dapat mengakses pegawai di luar OPD Anda")
		return
	}
	httpx.OK(c, http.StatusOK, p)
}

type pegawaiInput struct {
	NIP      string `json:"nip" binding:"required"`
	Nama     string `json:"nama" binding:"required"`
	Role     int    `json:"role" binding:"required"`
	Password string `json:"password"`
	Aktif    *bool  `json:"aktif"`
}

func validPassword(password string) bool {
	return utf8.RuneCountInString(password) >= 8
}

// defaultPassword: 8 digit pertama NIP (password awal akun baru).
func defaultPassword(nip string) string {
	nip = strings.TrimSpace(nip)
	if len(nip) > 8 {
		nip = nip[:8]
	}
	return nip
}

// Create: POST /api/pegawai
func (h *PegawaiHandler) Create(c *gin.Context) {
	claims, _ := middleware.Claims(c)

	var req pegawaiInput
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "NIP, nama, dan role wajib diisi")
		return
	}
	if req.Role != model.RoleAdmin && req.Role != model.RolePegawai {
		httpx.Error(c, http.StatusBadRequest, "role harus 1 (admin) atau 2 (pegawai)")
		return
	}
	if req.Password == "" {
		req.Password = defaultPassword(req.NIP)
	}
	if !validPassword(req.Password) {
		httpx.Error(c, http.StatusBadRequest, "password minimal 8 karakter")
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memproses password")
		return
	}

	aktif := true
	if req.Aktif != nil {
		aktif = *req.Aktif
	}

	p, err := h.repo.Create(c.Request.Context(), model.Pegawai{
		NIP: req.NIP, Nama: req.Nama, OPDID: claims.OPDID,
		Role: req.Role, PasswordHash: string(hash), Aktif: aktif,
	})
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "gagal menambah pegawai (mungkin NIP sudah terdaftar)")
		return
	}
	_ = h.history.Add(c.Request.Context(), p.ID, &claims.PegawaiID, "dibuat")

	httpx.OK(c, http.StatusCreated, p)
}

// Update: PUT /api/pegawai/:id
func (h *PegawaiHandler) Update(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "id tidak valid")
		return
	}

	existing, err := h.repo.FindByID(c.Request.Context(), id)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "pegawai tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data pegawai")
		return
	}
	if existing.OPDID != claims.OPDID {
		httpx.Error(c, http.StatusForbidden, "tidak dapat mengubah pegawai di luar OPD Anda")
		return
	}

	var req pegawaiInput
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "NIP, nama, dan role wajib diisi")
		return
	}
	if req.Role != model.RoleAdmin && req.Role != model.RolePegawai {
		httpx.Error(c, http.StatusBadRequest, "role harus 1 (admin) atau 2 (pegawai)")
		return
	}

	aktif := existing.Aktif
	if req.Aktif != nil {
		aktif = *req.Aktif
	}

	updated, err := h.repo.Update(c.Request.Context(), id, model.Pegawai{
		NIP: req.NIP, Nama: req.Nama, Role: req.Role, Aktif: aktif, OPDID: claims.OPDID,
	})
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "gagal mengubah pegawai (mungkin NIP sudah dipakai)")
		return
	}

	// Ganti password jika diisi.
	if req.Password != "" {
		if !validPassword(req.Password) {
			httpx.Error(c, http.StatusBadRequest, "password minimal 8 karakter")
			return
		}
		hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
		if err != nil {
			httpx.Error(c, http.StatusInternalServerError, "gagal memproses password")
			return
		}
		if err := h.repo.UpdatePassword(c.Request.Context(), id, string(hash)); err != nil {
			httpx.Error(c, http.StatusInternalServerError, "gagal mengubah password")
			return
		}
		_ = h.history.Add(c.Request.Context(), id, &claims.PegawaiID, "ubah_admin")
	}

	httpx.OK(c, http.StatusOK, updated)
}

// ResetPassword: POST /api/pegawai/:id/reset-password
// Mengembalikan password pegawai ke 8 digit pertama NIP (khusus admin).
func (h *PegawaiHandler) ResetPassword(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "id tidak valid")
		return
	}

	p, err := h.repo.FindByID(c.Request.Context(), id)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "pegawai tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data pegawai")
		return
	}
	if p.OPDID != claims.OPDID {
		httpx.Error(c, http.StatusForbidden, "tidak dapat mereset pegawai di luar OPD Anda")
		return
	}
	if !p.Aktif {
		httpx.Error(c, http.StatusBadRequest, "akun pegawai tidak aktif")
		return
	}

	temporary := defaultPassword(p.NIP)
	if !validPassword(temporary) {
		httpx.Error(c, http.StatusBadRequest, "NIP terlalu pendek untuk membuat password default")
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(temporary), bcrypt.DefaultCost)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memproses password")
		return
	}
	if err := h.repo.UpdatePassword(c.Request.Context(), id, string(hash)); err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mereset password")
		return
	}
	_ = h.history.Add(c.Request.Context(), id, &claims.PegawaiID, "reset_admin")

	httpx.OK(c, http.StatusOK, gin.H{
		"message":            "password berhasil direset ke 8 digit pertama NIP",
		"password_sementara": temporary,
		"pegawai":            p,
	})
}

// PasswordHistory: GET /api/pegawai/:id/password-history
// Riwayat perubahan password pegawai (khusus admin).
func (h *PegawaiHandler) PasswordHistory(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "id tidak valid")
		return
	}

	p, err := h.repo.FindByID(c.Request.Context(), id)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "pegawai tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil data pegawai")
		return
	}
	if p.OPDID != claims.OPDID {
		httpx.Error(c, http.StatusForbidden, "tidak dapat mengakses pegawai di luar OPD Anda")
		return
	}

	list, err := h.history.ListByPegawai(c.Request.Context(), id)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil riwayat password")
		return
	}
	httpx.OK(c, http.StatusOK, list)
}

// Delete: DELETE /api/pegawai/:id
func (h *PegawaiHandler) Delete(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "id tidak valid")
		return
	}
	if id == claims.PegawaiID {
		httpx.Error(c, http.StatusBadRequest, "tidak dapat menghapus akun sendiri")
		return
	}

	n, err := h.repo.Delete(c.Request.Context(), id, claims.OPDID)
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "gagal menghapus pegawai (mungkin memiliki data cuti)")
		return
	}
	if n == 0 {
		httpx.Error(c, http.StatusNotFound, "pegawai tidak ditemukan")
		return
	}
	c.Status(http.StatusNoContent)
}
