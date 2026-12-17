package auth

import (
	"regexp"
	"strconv"
	"testing"
)

var captchaQuestion = regexp.MustCompile(`^(\d+)\s*([+-])\s*(\d+)$`)

func answerFor(t *testing.T, question string) int {
	t.Helper()
	m := captchaQuestion.FindStringSubmatch(question)
	if m == nil {
		t.Fatalf("soal CAPTCHA tidak valid: %q", question)
	}
	a, _ := strconv.Atoi(m[1])
	b, _ := strconv.Atoi(m[3])
	if m[2] == "-" {
		return a - b
	}
	return a + b
}

func TestCaptchaVerifyOnce(t *testing.T) {
	store := NewCaptchaStore()

	challenge, err := store.Create()
	if err != nil {
		t.Fatalf("Create() error: %v", err)
	}
	if challenge.Token == "" || challenge.Question == "" {
		t.Fatalf("challenge kosong: %+v", challenge)
	}

	answer := answerFor(t, challenge.Question)
	if !store.Verify(challenge.Token, answer) {
		t.Fatal("jawaban benar harus diterima")
	}
	if store.Verify(challenge.Token, answer) {
		t.Fatal("token tidak boleh bisa dipakai dua kali")
	}
}

func TestCaptchaRejectsWrongAnswer(t *testing.T) {
	store := NewCaptchaStore()

	challenge, err := store.Create()
	if err != nil {
		t.Fatalf("Create() error: %v", err)
	}

	answer := answerFor(t, challenge.Question)
	if store.Verify(challenge.Token, answer+1) {
		t.Fatal("jawaban salah harus ditolak")
	}
	// Token tetap dianggap terpakai meskipun jawabannya salah.
	if store.Verify(challenge.Token, answer) {
		t.Fatal("token harus hangus setelah percobaan pertama")
	}
}

func TestCaptchaRejectsUnknownToken(t *testing.T) {
	store := NewCaptchaStore()
	if store.Verify("tidak-ada", 1) {
		t.Fatal("token tak dikenal harus ditolak")
	}
}

func TestCaptchaQuestionAlwaysNonNegative(t *testing.T) {
	store := NewCaptchaStore()
	for i := 0; i < 200; i++ {
		challenge, err := store.Create()
		if err != nil {
			t.Fatalf("Create() error: %v", err)
		}
		if answer := answerFor(t, challenge.Question); answer < 0 {
			t.Fatalf("jawaban CAPTCHA negatif: %q = %d", challenge.Question, answer)
		}
	}
}
