package config

import (
	"encoding/base64"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strconv"
	"strings"
)

// Config menampung seluruh konfigurasi aplikasi dari environment variable.
type Config struct {
	AppPort                string
	DatabaseURL            string
	BlobReadWriteToken     string
	BlobOIDCToken          string
	BlobStoreID            string
	DBHost                 string
	DBPort                 string
	DBUser                 string
	DBPassword             string
	DBName                 string
	DBSSLMode              string
	JWTSecret              string
	BiometricEncryptionKey string
	JWTExpireHours         int
	UploadDir              string
	MaxUploadMB            int64
	PDFCity                string
	AllowedOrigins         []string
}

// Load membaca konfigurasi dari environment dengan nilai default yang aman.
func Load() Config {
	return Config{
		AppPort:                env("APP_PORT", "8080"),
		DatabaseURL:            os.Getenv("DATABASE_URL"),
		BlobReadWriteToken:     os.Getenv("BLOB_READ_WRITE_TOKEN"),
		BlobOIDCToken:          os.Getenv("VERCEL_OIDC_TOKEN"),
		BlobStoreID:            os.Getenv("BLOB_STORE_ID"),
		DBHost:                 env("DB_HOST", "localhost"),
		DBPort:                 env("DB_PORT", "5432"),
		DBUser:                 env("DB_USER", "postgres"),
		DBPassword:             env("DB_PASSWORD", ""),
		DBName:                 env("DB_NAME", "cutiapps"),
		DBSSLMode:              env("DB_SSLMODE", "disable"),
		JWTSecret:              env("JWT_SECRET", ""),
		BiometricEncryptionKey: env("BIOMETRIC_ENCRYPTION_KEY", ""),
		JWTExpireHours:         envInt("JWT_EXPIRE_HOURS", 24),
		UploadDir:              env("UPLOAD_DIR", "./uploads"),
		MaxUploadMB:            int64(envInt("MAX_UPLOAD_MB", 2)),
		PDFCity:                strings.TrimSpace(os.Getenv("PDF_CITY")),
		AllowedOrigins:         splitCSV(os.Getenv("CORS_ALLOWED_ORIGINS")),
	}
}

// Validate memastikan rahasia dan batas operasi minimum telah disediakan.
func (c Config) Validate() error {
	if len(c.JWTSecret) < 32 || c.JWTSecret == "super-secret-key-change-me" {
		return errors.New("JWT_SECRET wajib diisi dengan nilai acak minimal 32 karakter")
	}
	if c.DatabaseURL == "" && (c.DBPassword == "" || c.DBPassword == "postgres") {
		return errors.New("DB_PASSWORD wajib diisi dan tidak boleh memakai nilai bawaan")
	}
	if c.DatabaseURL != "" {
		u, err := url.Parse(c.DatabaseURL)
		if err != nil || u.Scheme != "postgres" && u.Scheme != "postgresql" || u.Host == "" || u.Path == "/" {
			return errors.New("DATABASE_URL harus berupa URL PostgreSQL yang valid")
		}
	}
	if c.JWTExpireHours < 1 || c.JWTExpireHours > 24 {
		return errors.New("JWT_EXPIRE_HOURS harus antara 1 dan 24")
	}
	biometricKey, err := base64.StdEncoding.DecodeString(c.BiometricEncryptionKey)
	if err != nil || len(biometricKey) != 32 {
		return errors.New("BIOMETRIC_ENCRYPTION_KEY wajib berupa base64 dari 32 byte acak")
	}
	if c.MaxUploadMB < 1 || c.MaxUploadMB > 10 {
		return errors.New("MAX_UPLOAD_MB harus antara 1 dan 10")
	}
	if c.DBSSLMode != "disable" && c.DBSSLMode != "require" && c.DBSSLMode != "verify-ca" && c.DBSSLMode != "verify-full" {
		return errors.New("DB_SSLMODE tidak valid")
	}
	return nil
}

// DSN menghasilkan connection string PostgreSQL.
func (c Config) DSN() string {
	if c.DatabaseURL != "" {
		dbURL, err := url.Parse(c.DatabaseURL)
		if err == nil {
			// lib/pq's binary parameter mode avoids separate unnamed-prepare round trips
			// that transaction poolers such as Neon can route to different connections.
			query := dbURL.Query()
			query.Set("binary_parameters", "yes")
			dbURL.RawQuery = query.Encode()
			return dbURL.String()
		}
		return c.DatabaseURL
	}
	return fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=%s",
		c.DBHost, c.DBPort, c.DBUser, c.DBPassword, c.DBName, c.DBSSLMode,
	)
}

func splitCSV(raw string) []string {
	var origins []string
	for _, value := range strings.Split(raw, ",") {
		if value = strings.TrimSpace(value); value != "" {
			origins = append(origins, value)
		}
	}
	return origins
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func envInt(key string, def int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return def
}
