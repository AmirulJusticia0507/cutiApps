package middleware

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"cutiapps/backend/internal/auth"
	"cutiapps/backend/internal/httpx"
	"cutiapps/backend/internal/model"
)

const ClaimsKey = "claims"

// Auth memvalidasi header Authorization: Bearer <token>.
func Auth(m *auth.Manager) gin.HandlerFunc {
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
