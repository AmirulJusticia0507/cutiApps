package handler

import (
	"database/sql"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"

	"cutiapps/backend/app/auth"
	"cutiapps/backend/app/config"
	"cutiapps/backend/app/database"
	"cutiapps/backend/app/repository"
	"cutiapps/backend/app/router"

	_ "github.com/lib/pq"
)

var (
	initOnce sync.Once
	app      http.Handler
	initErr  error
	db       *sql.DB
)

// Handler exposes the existing Gin API through a Vercel Go Function.
func Handler(w http.ResponseWriter, r *http.Request) {
	if route := r.URL.Query().Get("__route"); route != "" {
		if route == "root" {
			r.URL.Path = "/"
		} else {
			r.URL.Path = "/api/" + strings.TrimLeft(route, "/")
		}
	}

	initOnce.Do(func() {
		cfg := config.Load()
		if err := cfg.Validate(); err != nil {
			initErr = err
			return
		}
		if os.Getenv("BLOB_READ_WRITE_TOKEN") == "" && (os.Getenv("VERCEL_OIDC_TOKEN") == "" || os.Getenv("BLOB_STORE_ID") == "") {
			initErr = http.ErrNotSupported
			return
		}
		db, initErr = database.Connect(cfg)
		if initErr != nil {
			return
		}
		mgr := auth.NewManager(cfg.JWTSecret, cfg.JWTExpireHours)
		repos := router.Repos{
			DB:              db,
			Pegawai:         repository.NewPegawaiRepo(db),
			Cuti:            repository.NewCutiRepo(db),
			Referensi:       repository.NewReferensiRepo(db),
			PasswordHistory: repository.NewPasswordHistoryRepo(db),
			Presensi:        repository.NewPresensiRepo(db),
			Security:        repository.NewSecurityRepo(db),
			Passkey:         repository.NewPasskeyRepo(db),
			Notifications:   repository.NewNotificationRepo(db),
		}
		app = router.New(cfg, mgr, repos)
	})
	if initErr != nil {
		log.Printf("inisialisasi API Vercel gagal: %v", initErr)
		http.Error(w, "API belum siap; periksa environment variables", http.StatusInternalServerError)
		return
	}
	app.ServeHTTP(w, r)
}
