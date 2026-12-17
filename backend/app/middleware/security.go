package middleware

import (
	"net/http"
	"path"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"cutiapps/backend/app/httpx"
)

func SecurityHeaders() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("X-Frame-Options", "DENY")
		c.Header("Referrer-Policy", "no-referrer")
		c.Header("Cache-Control", "no-store")
		c.Next()
	}
}

func CORS(allowedOrigins []string) gin.HandlerFunc {
	allowed := make(map[string]struct{}, len(allowedOrigins))
	for _, origin := range allowedOrigins {
		allowed[origin] = struct{}{}
	}
	return func(c *gin.Context) {
		origin := c.GetHeader("Origin")
		_, ok := allowed[origin]
		if !ok {
			for pattern := range allowed {
				if strings.Contains(pattern, "*") {
					if matched, _ := path.Match(pattern, origin); matched {
						ok = true
						break
					}
				}
			}
		}
		if ok {
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Vary", "Origin")
			c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			c.Header("Access-Control-Allow-Headers", "Content-Type, Authorization")
			c.Header("Access-Control-Max-Age", "600")
		}
		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}

type loginAttempt struct {
	count   int
	resetAt time.Time
}

// LoginRateLimit membatasi percobaan login gagal per IP pada satu instance API.
// Login yang berhasil tidak dihitung dan mereset hitungan.
func LoginRateLimit(maxAttempts int, window time.Duration) gin.HandlerFunc {
	var mu sync.Mutex
	attempts := make(map[string]loginAttempt)
	return func(c *gin.Context) {
		now := time.Now()
		ip := c.ClientIP()

		mu.Lock()
		attempt := attempts[ip]
		if attempt.resetAt.Before(now) {
			attempt = loginAttempt{resetAt: now.Add(window)}
		}
		if attempt.count >= maxAttempts {
			mu.Unlock()
			c.Header("Retry-After", "900")
			httpx.Error(c, http.StatusTooManyRequests, "terlalu banyak percobaan login, coba lagi nanti")
			return
		}
		mu.Unlock()

		c.Next()

		status := c.Writer.Status()
		mu.Lock()
		attempt = attempts[ip]
		if attempt.resetAt.Before(now) {
			attempt = loginAttempt{resetAt: now.Add(window)}
		}
		switch {
		case status == http.StatusOK:
			attempt.count = 0
		case status == http.StatusUnauthorized || status == http.StatusBadRequest:
			attempt.count++
		}
		attempts[ip] = attempt
		mu.Unlock()
	}
}
