package main

import (
	"log"
	"os"

	"cutiapps/backend/internal/auth"
	"cutiapps/backend/internal/config"
	"cutiapps/backend/internal/database"
	"cutiapps/backend/internal/repository"
	"cutiapps/backend/internal/router"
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

	if err := os.MkdirAll(cfg.UploadDir, 0o755); err != nil {
		log.Fatalf("gagal menyiapkan folder upload: %v", err)
	}

	mgr := auth.NewManager(cfg.JWTSecret, cfg.JWTExpireHours)

	repos := router.Repos{
		Pegawai:         repository.NewPegawaiRepo(db),
		Cuti:            repository.NewCutiRepo(db),
		Referensi:       repository.NewReferensiRepo(db),
		PasswordHistory: repository.NewPasswordHistoryRepo(db),
	}

	r := router.New(cfg, mgr, repos)

	log.Printf("server berjalan di :%s", cfg.AppPort)
	if err := r.Run(":" + cfg.AppPort); err != nil {
		log.Fatalf("server berhenti: %v", err)
	}
}
