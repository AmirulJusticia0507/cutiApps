package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"cutiapps/backend/app/auth"
	"cutiapps/backend/app/httpx"
	"cutiapps/backend/app/model"
)

const ClaimsKey = "claims"

type TokenAccountVerifier interface {
	ValidateTokenAccount(ctx context.Context, pegawaiID, role, opdID int) (bool, error)
}

// Auth memvalidasi header Authorization: Bearer <token>.
func Auth(m *auth.Manager, accounts TokenAccountVerifier) gin.HandlerFunc {
	return func(c *gin.Context) {
		header := c.GetHeader("Authorization")
		if !strings.HasPrefix(header, "Bearer ") {
			httpx.Error(c, http.StatusUnauthorized, "token tidak ditemukan")
			return
		}

		claims, err := m.Parse(strings.TrimSpace(strings.TrimPrefix(header, "Bearer ")))
		if err != nil {
			httpx.Error(c, http.StatusUnauthorized, "token tidak valid atau kedaluwarsa")
			return
		}
		if accounts != nil {
			valid, err := accounts.ValidateTokenAccount(c.Request.Context(), claims.PegawaiID, claims.Role, claims.OPDID)
			if err != nil {
				httpx.Error(c, http.StatusInternalServerError, "gagal memvalidasi status akun")
				return
			}
			if !valid {
				httpx.Error(c, http.StatusUnauthorized, "akun dinonaktifkan atau hak akses berubah; silakan login kembali")
				return
			}
		}

		c.Set(ClaimsKey, claims)
		c.Next()
	}
}

// RequireRole membatasi endpoint pada role tertentu.
func RequireRole(roles ...int) gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, ok := Claims(c)
		if !ok {
			httpx.Error(c, http.StatusUnauthorized, "tidak terautentikasi")
			return
		}
		for _, r := range roles {
			if claims.Role == r {
				c.Next()
				return
			}
		}
		httpx.Error(c, http.StatusForbidden, "tidak memiliki hak akses")
	}
}

// Claims mengambil claims dari konteks.
func Claims(c *gin.Context) (*auth.Claims, bool) {
	v, ok := c.Get(ClaimsKey)
	if !ok {
		return nil, false
	}
	claims, ok := v.(*auth.Claims)
	return claims, ok
}

// IsAdmin mengecek apakah pengguna adalah admin kepegawaian.
func IsAdmin(c *gin.Context) bool {
	claims, ok := Claims(c)
	return ok && claims.Role == model.RoleAdmin
}
