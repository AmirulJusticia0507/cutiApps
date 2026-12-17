package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func newRateLimitedEngine(maxAttempts int) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/login", LoginRateLimit(maxAttempts, time.Minute), func(c *gin.Context) {
		if c.Query("ok") == "1" {
			c.Status(http.StatusOK)
			return
		}
		c.Status(http.StatusUnauthorized)
	})
	return r
}

func doLogin(r *gin.Engine, remoteAddr, path string) int {
	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.RemoteAddr = remoteAddr
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w.Code
}

func TestLoginRateLimitBlocksAfterFailures(t *testing.T) {
	r := newRateLimitedEngine(2)
	addr := "203.0.113.10:4000"

	if code := doLogin(r, addr, "/login"); code != http.StatusUnauthorized {
		t.Fatalf("percobaan 1 = %d, ingin 401", code)
	}
	if code := doLogin(r, addr, "/login"); code != http.StatusUnauthorized {
		t.Fatalf("percobaan 2 = %d, ingin 401", code)
	}
	if code := doLogin(r, addr, "/login"); code != http.StatusTooManyRequests {
		t.Fatalf("percobaan 3 = %d, ingin 429", code)
	}
}

func TestLoginRateLimitResetsAfterSuccess(t *testing.T) {
	r := newRateLimitedEngine(2)
	addr := "203.0.113.11:4000"

	doLogin(r, addr, "/login")
	doLogin(r, addr, "/login")
	if code := doLogin(r, addr, "/login?ok=1"); code != http.StatusTooManyRequests {
		t.Fatalf("perlu 429 sebelum reset, dapat %d", code)
	}

	// IP lain tetap boleh mencoba; kegagalan tidak bocor antar-IP.
	if code := doLogin(r, "203.0.113.12:4000", "/login"); code != http.StatusUnauthorized {
		t.Fatalf("IP lain = %d, ingin 401", code)
	}
}

func TestLoginRateLimitSuccessResetsCounter(t *testing.T) {
	r := newRateLimitedEngine(2)
	addr := "203.0.113.13:4000"

	if code := doLogin(r, addr, "/login"); code != http.StatusUnauthorized {
		t.Fatalf("gagal 1 = %d", code)
	}
	if code := doLogin(r, addr, "/login?ok=1"); code != http.StatusOK {
		t.Fatalf("login sukses = %d", code)
	}
	// Hitungan sudah direset, jadi dua kegagalan berikutnya belum diblokir.
	if code := doLogin(r, addr, "/login"); code != http.StatusUnauthorized {
		t.Fatalf("gagal lagi = %d", code)
	}
	if code := doLogin(r, addr, "/login"); code != http.StatusUnauthorized {
		t.Fatalf("gagal kedua = %d", code)
	}
	if code := doLogin(r, addr, "/login"); code != http.StatusTooManyRequests {
		t.Fatalf("harus 429 setelah dua kegagalan baru, dapat %d", code)
	}
}
