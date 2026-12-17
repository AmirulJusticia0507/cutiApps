package handler

import (
	"database/sql"
	"net/http"
	"strings"
	"unicode"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"

	"cutiapps/backend/app/auth"
	"cutiapps/backend/app/httpx"
	"cutiapps/backend/app/middleware"
	"cutiapps/backend/app/repository"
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
	NomorWA       string `json:"nomor_wa" binding:"required"`
	Password      string `json:"password" binding:"required"`
	CaptchaToken  string `json:"captcha_token" binding:"required"`
	CaptchaAnswer *int   `json:"captcha_answer" binding:"required"`
}

// Captcha: GET /api/auth/captcha
func (h *AuthHandler) Captcha(c *gin.Context) {
	challenge, err := h.captcha.CreateContext(c.Request.Context())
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
		httpx.Error(c, http.StatusBadRequest, "nomor WA, password, dan CAPTCHA wajib diisi")
		return
	}
	validCaptcha, err := h.captcha.VerifyContext(c.Request.Context(), req.CaptchaToken, *req.CaptchaAnswer)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memvalidasi CAPTCHA")
		return
	}
	if !validCaptcha {
		httpx.Error(c, http.StatusBadRequest, "jawaban CAPTCHA salah atau sudah kedaluwarsa")
		return
	}

	nomorWA := normalizeWhatsApp(req.NomorWA)
	if len(nomorWA) < 11 || len(nomorWA) > 16 {
		httpx.Error(c, http.StatusBadRequest, "format nomor WA tidak valid")
		return
	}
	p, err := h.pegawai.FindByNomorWA(c.Request.Context(), nomorWA)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusUnauthorized, "nomor WA atau password salah")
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
		httpx.Error(c, http.StatusUnauthorized, "nomor WA atau password salah")
		return
	}

	token, err := h.jwt.Generate(p.ID, p.Role, p.OPDID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal membuat token")
		return
	}

	httpx.OK(c, http.StatusOK, gin.H{"token": token, "user": p})
}

func normalizeWhatsApp(raw string) string {
	var digits strings.Builder
	for _, r := range strings.TrimSpace(raw) {
		if unicode.IsDigit(r) {
			digits.WriteRune(r)
		}
	}
	value := digits.String()
	value = strings.TrimPrefix(value, "00")
	if strings.HasPrefix(value, "0") {
		value = "62" + strings.TrimLeft(value, "0")
	} else if !strings.HasPrefix(value, "62") {
		value = "62" + value
	}
	return "+" + value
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
	if strings.TrimSpace(req.PasswordBaru) == "" {
		httpx.Error(c, http.StatusBadRequest, "password baru wajib diisi")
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
