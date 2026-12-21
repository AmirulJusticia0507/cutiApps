package main

import (
	"log"
	"os"

	"cutiapps/backend/app/auth"
	"cutiapps/backend/app/config"
	"cutiapps/backend/app/database"
	"cutiapps/backend/app/repository"
	"cutiapps/backend/app/router"
)

func main() {
	cfg := config.Load()
	if err := cfg.Validate(); err != nil {
		log.Fatalf("konfigurasi tidak aman: %v", err)
	}

	db, err := database.Connect(cfg)
	if err != nil {
		log.Fatalf("gagal terhubung ke database: %v", err)
	}
	defer db.Close()

	if cfg.BlobReadWriteToken == "" && cfg.BlobOIDCToken == "" {
		if err := os.MkdirAll(cfg.UploadDir, 0o755); err != nil {
			log.Fatalf("gagal menyiapkan folder upload: %v", err)
		}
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

	r := router.New(cfg, mgr, repos)

	log.Printf("server berjalan di :%s", cfg.AppPort)
	if err := r.Run(":" + cfg.AppPort); err != nil {
		log.Fatalf("server berhenti: %v", err)
	}
}
