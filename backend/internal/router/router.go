package router

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"cutiapps/backend/internal/auth"
	"cutiapps/backend/internal/config"
	"cutiapps/backend/internal/handler"
	"cutiapps/backend/internal/middleware"
	"cutiapps/backend/internal/model"
	"cutiapps/backend/internal/repository"
)

// New menyusun seluruh route API.
func New(cfg config.Config, mgr *auth.Manager, repos Repos) *gin.Engine {
	r := gin.Default()
	_ = r.SetTrustedProxies(nil)
	r.Use(middleware.SecurityHeaders(), middleware.CORS(cfg.AllowedOrigins))

	r.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok", "service": "cutiapps-backend"})
	})
	r.StaticFile("/docs/openapi.yaml", "./docs/openapi.yaml")

	authH := handler.NewAuthHandler(repos.Pegawai, repos.PasswordHistory, mgr, auth.NewCaptchaStore())
	refH := handler.NewReferensiHandler(repos.Referensi)
	pegH := handler.NewPegawaiHandler(repos.Pegawai, repos.PasswordHistory)
	cutiH := handler.NewCutiHandler(repos.Cuti, repos.Pegawai, repos.Referensi, cfg)

	api := r.Group("/api")
	{
		api.GET("/auth/captcha", authH.Captcha)
		api.POST("/auth/login", middleware.LoginRateLimit(5, 15*time.Minute), authH.Login)

		authed := api.Group("")
		authed.Use(middleware.Auth(mgr))
		{
			authed.GET("/auth/me", authH.Me)
			authed.PUT("/auth/password", authH.ChangePassword)
			authed.GET("/auth/password/history", authH.History)

			authed.GET("/opd", refH.ListOPD)
			authed.GET("/jenis-cuti", refH.ListJenisCuti)

			admin := authed.Group("")
			admin.Use(middleware.RequireRole(model.RoleAdmin))
			{
				admin.POST("/opd", refH.CreateOPD)
				admin.POST("/jenis-cuti", refH.CreateJenisCuti)

				admin.GET("/pegawai", pegH.List)
				admin.GET("/pegawai/:id", pegH.Get)
				admin.POST("/pegawai", pegH.Create)
				admin.PUT("/pegawai/:id", pegH.Update)
				admin.DELETE("/pegawai/:id", pegH.Delete)
				admin.POST("/pegawai/:id/reset-password", pegH.ResetPassword)
				admin.GET("/pegawai/:id/password-history", pegH.PasswordHistory)

				admin.DELETE("/cuti/:id", cutiH.Delete)
				admin.PATCH("/cuti/:id/verifikasi", cutiH.Verifikasi)
			}

			// Dapat diakses admin maupun pegawai (dengan pembatasan data di handler).
			authed.GET("/cuti", cutiH.List)
			authed.GET("/kuota/transaksi", cutiH.KuotaTransaksi)
			authed.GET("/cuti/:id", cutiH.Get)
			authed.POST("/cuti", cutiH.Create)
			authed.PUT("/cuti/:id", cutiH.Update)
			authed.GET("/cuti/:id/lampiran", cutiH.Lampiran)
		}
	}

	return r
}

type Repos struct {
	Pegawai         *repository.PegawaiRepo
	Cuti            *repository.CutiRepo
	Referensi       *repository.ReferensiRepo
	PasswordHistory *repository.PasswordHistoryRepo
}
