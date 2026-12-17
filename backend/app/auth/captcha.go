package auth

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"strconv"
	"sync"
	"time"
)

const captchaLifetime = 2 * time.Minute

type captchaEntry struct {
	answer    int
	expiresAt time.Time
}

// CaptchaStore menyimpan CAPTCHA sekali pakai di memori proses.
type CaptchaStore struct {
	mu      sync.Mutex
	entries map[string]captchaEntry
	db      *sql.DB
}

type CaptchaChallenge struct {
	Question string `json:"question"`
	Token    string `json:"token"`
}

func NewCaptchaStore(db ...*sql.DB) *CaptchaStore {
	store := &CaptchaStore{entries: make(map[string]captchaEntry)}
	if len(db) > 0 {
		store.db = db[0]
	}
	return store
}

func (s *CaptchaStore) Create() (CaptchaChallenge, error) {
	return s.CreateContext(context.Background())
}

func (s *CaptchaStore) CreateContext(ctx context.Context) (CaptchaChallenge, error) {
	a, err := randomInt(1, 10)
	if err != nil {
		return CaptchaChallenge{}, err
	}
	b, err := randomInt(1, 10)
	if err != nil {
		return CaptchaChallenge{}, err
	}
	question, answer := "", 0
	if a >= b {
		question, answer = format(a, " - ", b), a-b
	} else {
		question, answer = format(a, " + ", b), a+b
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return CaptchaChallenge{}, err
	}
	token := base64.RawURLEncoding.EncodeToString(buf)
	expiresAt := time.Now().Add(captchaLifetime)
	if s.db != nil {
		if _, err := s.db.ExecContext(ctx, `DELETE FROM captcha_challenges WHERE expires_at <= now()`); err != nil {
			return CaptchaChallenge{}, err
		}
		if _, err := s.db.ExecContext(ctx, `INSERT INTO captcha_challenges (token, answer, expires_at) VALUES ($1,$2,$3)`, token, answer, expiresAt); err != nil {
			return CaptchaChallenge{}, err
		}
	} else {
		s.mu.Lock()
		s.removeExpired(time.Now())
		s.entries[token] = captchaEntry{answer: answer, expiresAt: expiresAt}
		s.mu.Unlock()
	}
	return CaptchaChallenge{Question: question, Token: token}, nil
}

// Verify mengonsumsi token baik jawaban benar maupun salah.
func (s *CaptchaStore) Verify(token string, answer int) bool {
	valid, _ := s.VerifyContext(context.Background(), token, answer)
	return valid
}

func (s *CaptchaStore) VerifyContext(ctx context.Context, token string, answer int) (bool, error) {
	if s.db != nil {
		var storedAnswer int
		var expiresAt time.Time
		err := s.db.QueryRowContext(ctx, `DELETE FROM captcha_challenges WHERE token=$1 RETURNING answer, expires_at`, token).Scan(&storedAnswer, &expiresAt)
		if err == sql.ErrNoRows {
			return false, nil
		}
		if err != nil {
			return false, err
		}
		return time.Now().Before(expiresAt) && storedAnswer == answer, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entry, ok := s.entries[token]
	delete(s.entries, token)
	return ok && time.Now().Before(entry.expiresAt) && entry.answer == answer, nil
}

func (s *CaptchaStore) removeExpired(now time.Time) {
	for token, entry := range s.entries {
		if now.After(entry.expiresAt) {
			delete(s.entries, token)
		}
	}
}

func randomInt(min, max int) (int, error) {
	buf := []byte{0}
	if _, err := rand.Read(buf); err != nil {
		return 0, err
	}
	return min + int(buf[0])%(max-min+1), nil
}

func format(a int, op string, b int) string { return strconv.Itoa(a) + op + strconv.Itoa(b) }
