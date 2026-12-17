package handler

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"

	"cutiapps/backend/app/httpx"
	"cutiapps/backend/app/middleware"
	"cutiapps/backend/app/model"
	"cutiapps/backend/app/repository"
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
	NomorWA  string `json:"nomor_wa" binding:"required"`
	Nama     string `json:"nama" binding:"required"`
	Role     int    `json:"role" binding:"required"`
	Password string `json:"password"`
	Aktif    *bool  `json:"aktif"`
}

func validPassword(password string) bool {
	return utf8.RuneCountInString(password) >= 8
}

// resetPasswordValue: 8 digit terakhir nomor WA untuk reset oleh admin.
func resetPasswordValue(nomorWA string) string {
	var digits strings.Builder
	for _, r := range nomorWA {
		if r >= '0' && r <= '9' {
			digits.WriteRune(r)
		}
	}
	value := digits.String()
	if len(value) > 8 {
		value = value[len(value)-8:]
	}
	return value
}

// Create: POST /api/pegawai
func (h *PegawaiHandler) Create(c *gin.Context) {
	claims, _ := middleware.Claims(c)

	var req pegawaiInput
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "nomor WA, nama, dan role wajib diisi")
		return
	}
	req.NomorWA = normalizeWhatsApp(req.NomorWA)
	if len(req.NomorWA) < 11 || len(req.NomorWA) > 16 {
		httpx.Error(c, http.StatusBadRequest, "format nomor WA tidak valid")
		return
	}
	if req.Role != model.RoleAdmin && req.Role != model.RolePegawai {
		httpx.Error(c, http.StatusBadRequest, "role harus 1 (admin) atau 2 (pegawai)")
		return
	}
	if !validPassword(req.Password) {
		httpx.Error(c, http.StatusBadRequest, "password awal wajib diisi dan minimal 8 karakter")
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
		NomorWA: req.NomorWA, Nama: req.Nama, OPDID: claims.OPDID,
		Role: req.Role, PasswordHash: string(hash), Aktif: aktif,
	})
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "gagal menambah pegawai (mungkin nomor WA sudah terdaftar)")
		return
	}
	_ = h.history.Add(c.Request.Context(), p.ID, &claims.PegawaiID, "dibuat")

	httpx.OK(c, http.StatusCreated, p)
}

// Import creates a validated CSV batch supplied as normalized JSON rows.
func (h *PegawaiHandler) Import(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	var request struct {
		Password string `json:"password" binding:"required"`
		Pegawai  []struct {
			NomorWA string `json:"nomor_wa"`
			Nama    string `json:"nama"`
			Role    int    `json:"role"`
		} `json:"pegawai"`
	}
	if err := c.ShouldBindJSON(&request); err != nil || len(request.Pegawai) == 0 || len(request.Pegawai) > 500 {
		httpx.Error(c, http.StatusBadRequest, "unggah 1 sampai 500 pegawai dan tentukan password sementara")
		return
	}
	if !validPassword(request.Password) {
		httpx.Error(c, http.StatusBadRequest, "password sementara minimal 8 karakter")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(request.Password), bcrypt.DefaultCost)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memproses password")
		return
	}
	seen := make(map[string]struct{}, len(request.Pegawai))
	employees := make([]model.Pegawai, 0, len(request.Pegawai))
	for index, input := range request.Pegawai {
		phone := normalizeWhatsApp(input.NomorWA)
		if len(phone) < 11 || len(phone) > 16 {
			httpx.Error(c, http.StatusBadRequest, "nomor WhatsApp tidak valid pada baris "+strconv.Itoa(index+2))
			return
		}
		if strings.TrimSpace(input.Nama) == "" || (input.Role != model.RoleAdmin && input.Role != model.RolePegawai) {
			httpx.Error(c, http.StatusBadRequest, "nama atau role tidak valid pada baris "+strconv.Itoa(index+2))
			return
		}
		if _, exists := seen[phone]; exists {
			httpx.Error(c, http.StatusBadRequest, "nomor WhatsApp duplikat pada file: "+phone)
			return
		}
		seen[phone] = struct{}{}
		employees = append(employees, model.Pegawai{
			NomorWA: phone, Nama: strings.TrimSpace(input.Nama), Role: input.Role,
			PasswordHash: string(hash), Aktif: true, OPDID: claims.OPDID,
		})
	}
	created, err := h.repo.CreateMany(c.Request.Context(), employees)
	if err != nil {
		httpx.Error(c, http.StatusConflict, "impor dibatalkan; pastikan semua nomor WA belum terdaftar dan data pegawai valid")
		return
	}
	for _, employee := range created {
		_ = h.history.Add(c.Request.Context(), employee.ID, &claims.PegawaiID, "dibuat_impor")
	}
	httpx.OK(c, http.StatusCreated, gin.H{"jumlah": len(created)})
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
		httpx.Error(c, http.StatusBadRequest, "nomor WA, nama, dan role wajib diisi")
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
	if id == claims.PegawaiID && (!aktif || req.Role != model.RoleAdmin) {
		httpx.Error(c, http.StatusBadRequest, "admin tidak dapat menonaktifkan atau menurunkan role akun sendiri")
		return
	}

	req.NomorWA = normalizeWhatsApp(req.NomorWA)
	if len(req.NomorWA) < 11 || len(req.NomorWA) > 16 {
		httpx.Error(c, http.StatusBadRequest, "format nomor WA tidak valid")
		return
	}
	updated, err := h.repo.Update(c.Request.Context(), id, model.Pegawai{
		NomorWA: req.NomorWA, Nama: req.Nama, Role: req.Role, Aktif: aktif, OPDID: claims.OPDID,
	})
	if err != nil {
		if errors.Is(err, repository.ErrLastActiveAdmin) {
			httpx.Error(c, http.StatusConflict, "OPD harus memiliki minimal satu admin aktif")
			return
		}
		httpx.Error(c, http.StatusBadRequest, "gagal mengubah pegawai (mungkin nomor WA sudah dipakai)")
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
// Mengembalikan password pegawai ke 8 digit terakhir nomor WA (khusus admin).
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

	temporary := resetPasswordValue(p.NomorWA)
	if !validPassword(temporary) {
		httpx.Error(c, http.StatusBadRequest, "nomor WA terlalu pendek untuk membuat password default")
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
		"message":            "password berhasil direset ke 8 digit terakhir nomor WA",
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
		if errors.Is(err, repository.ErrLastActiveAdmin) {
			httpx.Error(c, http.StatusConflict, "OPD harus memiliki minimal satu admin aktif")
			return
		}
		httpx.Error(c, http.StatusBadRequest, "gagal menghapus pegawai (mungkin memiliki data cuti)")
		return
	}
	if n == 0 {
		httpx.Error(c, http.StatusNotFound, "pegawai tidak ditemukan")
		return
	}
	c.Status(http.StatusNoContent)
}
