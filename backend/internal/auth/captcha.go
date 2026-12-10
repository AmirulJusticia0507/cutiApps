package auth

import (
	"crypto/rand"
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
}

type CaptchaChallenge struct {
	Question string `json:"question"`
	Token    string `json:"token"`
}

func NewCaptchaStore() *CaptchaStore {
	return &CaptchaStore{entries: make(map[string]captchaEntry)}
}

func (s *CaptchaStore) Create() (CaptchaChallenge, error) {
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
	s.mu.Lock()
	s.removeExpired(time.Now())
	s.entries[token] = captchaEntry{answer: answer, expiresAt: time.Now().Add(captchaLifetime)}
	s.mu.Unlock()
	return CaptchaChallenge{Question: question, Token: token}, nil
}

// Verify mengonsumsi token baik jawaban benar maupun salah.
func (s *CaptchaStore) Verify(token string, answer int) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	entry, ok := s.entries[token]
	delete(s.entries, token)
	return ok && time.Now().Before(entry.expiresAt) && entry.answer == answer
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
