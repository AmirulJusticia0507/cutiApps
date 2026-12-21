package router

import (
	"database/sql"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"cutiapps/backend/app/auth"
	"cutiapps/backend/app/config"
	"cutiapps/backend/app/handler"
	"cutiapps/backend/app/middleware"
	"cutiapps/backend/app/model"
	"cutiapps/backend/app/repository"
)

// New menyusun seluruh route API.
func New(cfg config.Config, mgr *auth.Manager, repos Repos) *gin.Engine {
	r := gin.Default()
	_ = r.SetTrustedProxies(nil)
	r.Use(middleware.SecurityHeaders(), middleware.CORS(cfg.AllowedOrigins))

	r.GET("/", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status":  "ok",
			"service": "cutiapps-backend",
			"api":     "/api",
			"health":  "/api/health",
		})
	})
	r.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok", "service": "cutiapps-backend"})
	})
	r.StaticFile("/docs/openapi.yaml", "./docs/openapi.yaml")

	authH := handler.NewAuthHandler(repos.Pegawai, repos.PasswordHistory, mgr, auth.NewCaptchaStore(repos.DB))
	passkeyH := handler.NewPasskeyHandler(repos.Pegawai, repos.Passkey, mgr, cfg)
	refH := handler.NewReferensiHandler(repos.Referensi)
	pegH := handler.NewPegawaiHandler(repos.Pegawai, repos.PasswordHistory)
	cutiH := handler.NewCutiHandler(repos.Cuti, repos.Pegawai, repos.Referensi, cfg)
	notificationH := handler.NewNotificationHandler(repos.Notifications)
	presensiH := handler.NewPresensiHandler(repos.Presensi, repos.Pegawai, repos.Referensi, cfg)

	api := r.Group("/api")
	{
		api.GET("/health", func(c *gin.Context) {
			c.JSON(http.StatusOK, gin.H{"status": "ok", "service": "cutiapps-backend"})
		})
		api.GET("/auth/captcha", authH.Captcha)
		api.POST("/auth/login", middleware.LoginRateLimitShared(5, 15*time.Minute, repos.Security), authH.Login)
		api.POST("/auth/passkey/login/options", passkeyH.LoginOptions)
		api.POST("/auth/passkey/login/verify", middleware.LoginRateLimitShared(5, 15*time.Minute, repos.Security), passkeyH.FinishLogin)

		authed := api.Group("")
		authed.Use(middleware.Auth(mgr, repos.Pegawai))
		{
			authed.GET("/auth/me", authH.Me)
			authed.GET("/notifications", notificationH.List)
			authed.PATCH("/notifications/:id/read", notificationH.MarkRead)
			authed.POST("/notifications/read-all", notificationH.MarkAllRead)
			authed.GET("/auth/passkeys", passkeyH.Passkeys)
			authed.POST("/auth/passkeys/registration/options", passkeyH.RegistrationOptions)
			authed.POST("/auth/passkeys/registration/verify", passkeyH.FinishRegistration)
			authed.DELETE("/auth/passkeys/:id", passkeyH.DeletePasskey)
			authed.PUT("/auth/password", authH.ChangePassword)
			authed.GET("/auth/password/history", authH.History)
			authed.GET("/attendance/status", presensiH.Status)
			authed.GET("/attendance/settings", presensiH.OfficeSettings)
			authed.POST("/attendance/challenge", presensiH.CreateChallenge)
			authed.POST("/attendance/biometric", presensiH.EnrollBiometric)
			authed.DELETE("/attendance/biometric", presensiH.DeleteOwnBiometric)
			authed.POST("/attendance/check-in", presensiH.CheckIn)
			authed.POST("/attendance/check-out", presensiH.CheckOut)

			authed.GET("/opd", refH.ListOPD)
			authed.GET("/jenis-cuti", refH.ListJenisCuti)
			authed.GET("/hari-libur", refH.ListHariLibur)

			admin := authed.Group("")
			admin.Use(middleware.RequireRole(model.RoleAdmin))
			{
				admin.POST("/opd", refH.CreateOPD)
				admin.PUT("/opd/nama", refH.UpdateNamaOPDSendiri)
				admin.POST("/jenis-cuti", refH.CreateJenisCuti)
				admin.POST("/hari-libur", refH.SaveHariLibur)
				admin.DELETE("/hari-libur/:id", refH.DeleteHariLibur)

				admin.GET("/pegawai", pegH.List)
				admin.GET("/pegawai/:id", pegH.Get)
				admin.POST("/pegawai", pegH.Create)
				admin.POST("/pegawai/import", pegH.Import)
				admin.PUT("/pegawai/:id", pegH.Update)
				admin.DELETE("/pegawai/:id", pegH.Delete)
				admin.POST("/pegawai/:id/reset-password", pegH.ResetPassword)
				admin.GET("/pegawai/:id/password-history", pegH.PasswordHistory)
				admin.DELETE("/pegawai/:id/biometrik", presensiH.ResetBiometric)
				admin.PUT("/attendance/settings", presensiH.UpdateOfficeSettings)
				admin.GET("/attendance", presensiH.List)

				admin.DELETE("/cuti/:id", cutiH.Delete)
				admin.POST("/kuota/reset", cutiH.ResetKuota)
				admin.DELETE("/cuti/:id/lampiran", cutiH.DeleteLampiran)
				admin.PATCH("/cuti/:id/verifikasi", cutiH.Verifikasi)
			}

			// Dapat diakses admin maupun pegawai (dengan pembatasan data di handler).
			authed.GET("/cuti", cutiH.List)
			authed.GET("/dashboard/ringkasan-cuti", cutiH.RingkasanPerJenis)
			authed.GET("/calendar/cuti", cutiH.Kalender)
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
	DB              *sql.DB
	Pegawai         *repository.PegawaiRepo
	Cuti            *repository.CutiRepo
	Referensi       *repository.ReferensiRepo
	PasswordHistory *repository.PasswordHistoryRepo
	Presensi        *repository.PresensiRepo
	Security        *repository.SecurityRepo
	Passkey         *repository.PasskeyRepo
	Notifications   *repository.NotificationRepo
}
