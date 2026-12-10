package handler

import (
	"database/sql"
	"net/http"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"

	"cutiapps/backend/internal/auth"
	"cutiapps/backend/internal/httpx"
	"cutiapps/backend/internal/middleware"
	"cutiapps/backend/internal/repository"
)

type AuthHandler struct {
	pegawai *repository.PegawaiRepo
	history *repository.PasswordHistoryRepo
	jwt     *auth.Manager
	captcha *auth.CaptchaStore
}

func NewAuthHandler(p *repository.PegawaiRepo, h *repository.PasswordHistoryRepo, j *auth.Manager, captcha *auth.CaptchaStore) *AuthHandler {
	return &AuthHandler{pegawai: p, history: h, jwt: j, captcha: captcha}
}

type loginRequest struct {
	NIP           string `json:"nip" binding:"required"`
	Password      string `json:"password" binding:"required"`
	CaptchaToken  string `json:"captcha_token" binding:"required"`
	CaptchaAnswer *int   `json:"captcha_answer" binding:"required"`
}

// Captcha: GET /api/auth/captcha
func (h *AuthHandler) Captcha(c *gin.Context) {
	challenge, err := h.captcha.Create()
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal membuat CAPTCHA")
		return
	}
	httpx.OK(c, http.StatusOK, challenge)
}

// Login: POST /api/auth/login
func (h *AuthHandler) Login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "NIP, password, dan CAPTCHA wajib diisi")
		return
	}
	if !h.captcha.Verify(req.CaptchaToken, *req.CaptchaAnswer) {
		httpx.Error(c, http.StatusBadRequest, "jawaban CAPTCHA salah atau sudah kedaluwarsa")
		return
	}

	p, err := h.pegawai.FindByNIP(c.Request.Context(), req.NIP)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusUnauthorized, "NIP atau password salah")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memproses login")
		return
	}

	if !p.Aktif {
		httpx.Error(c, http.StatusForbidden, "akun tidak aktif")
		return
	}

	if bcrypt.CompareHashAndPassword([]byte(p.PasswordHash), []byte(req.Password)) != nil {
		httpx.Error(c, http.StatusUnauthorized, "NIP atau password salah")
		return
	}

	token, err := h.jwt.Generate(p.ID, p.Role, p.OPDID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal membuat token")
		return
	}

	httpx.OK(c, http.StatusOK, gin.H{"token": token, "user": p})
}

// Me: GET /api/auth/me
func (h *AuthHandler) Me(c *gin.Context) {
	claims, ok := middleware.Claims(c)
	if !ok {
		httpx.Error(c, http.StatusUnauthorized, "tidak terautentikasi")
		return
	}

	p, err := h.pegawai.FindByID(c.Request.Context(), claims.PegawaiID)
	if err != nil {
		httpx.Error(c, http.StatusUnauthorized, "pengguna tidak ditemukan")
		return
	}

	httpx.OK(c, http.StatusOK, p)
}

type changePasswordRequest struct {
	PasswordLama string `json:"password_lama" binding:"required"`
	PasswordBaru string `json:"password_baru" binding:"required"`
}

// ChangePassword: PUT /api/auth/password
// Mengubah password akun yang sedang login (semua role).
func (h *AuthHandler) ChangePassword(c *gin.Context) {
	claims, ok := middleware.Claims(c)
	if !ok {
		httpx.Error(c, http.StatusUnauthorized, "tidak terautentikasi")
		return
	}

	var req changePasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "password lama dan password baru wajib diisi")
		return
	}
	if len(req.PasswordBaru) < 8 {
		httpx.Error(c, http.StatusBadRequest, "password baru minimal 8 karakter")
		return
	}
	if req.PasswordBaru == req.PasswordLama {
		httpx.Error(c, http.StatusBadRequest, "password baru harus berbeda dari password lama")
		return
	}

	p, err := h.pegawai.FindByID(c.Request.Context(), claims.PegawaiID)
	if err != nil {
		httpx.Error(c, http.StatusUnauthorized, "pengguna tidak ditemukan")
		return
	}

	if bcrypt.CompareHashAndPassword([]byte(p.PasswordHash), []byte(req.PasswordLama)) != nil {
		httpx.Error(c, http.StatusUnauthorized, "password lama salah")
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.PasswordBaru), bcrypt.DefaultCost)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memproses password")
		return
	}

	if err := h.pegawai.UpdatePassword(c.Request.Context(), p.ID, string(hash)); err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengubah password")
		return
	}

	// Catat riwayat; kegagalan pencatatan tidak menggagalkan perubahan password.
	_ = h.history.Add(c.Request.Context(), p.ID, &claims.PegawaiID, "ubah_sendiri")

	httpx.OK(c, http.StatusOK, gin.H{"message": "password berhasil diubah", "user": p})
}

// History: GET /api/auth/password/history
// Riwayat perubahan password akun yang sedang login.
func (h *AuthHandler) History(c *gin.Context) {
	claims, ok := middleware.Claims(c)
	if !ok {
		httpx.Error(c, http.StatusUnauthorized, "tidak terautentikasi")
		return
	}

	list, err := h.history.ListByPegawai(c.Request.Context(), claims.PegawaiID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil riwayat password")
		return
	}
	httpx.OK(c, http.StatusOK, list)
}
