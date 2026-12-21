package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"cutiapps/backend/app/httpx"
	"cutiapps/backend/app/middleware"
	"cutiapps/backend/app/repository"
)

type NotificationHandler struct{ repo *repository.NotificationRepo }

func NewNotificationHandler(repo *repository.NotificationRepo) *NotificationHandler {
	return &NotificationHandler{repo: repo}
}

func (h *NotificationHandler) List(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	items, unread, err := h.repo.List(c.Request.Context(), claims.PegawaiID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil notifikasi")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{"items": items, "belum_dibaca": unread})
}

func (h *NotificationHandler) MarkRead(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.Error(c, http.StatusBadRequest, "id notifikasi tidak valid")
		return
	}
	updated, err := h.repo.MarkRead(c.Request.Context(), claims.PegawaiID, id)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memperbarui notifikasi")
		return
	}
	if !updated {
		httpx.Error(c, http.StatusNotFound, "notifikasi tidak ditemukan")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{"dibaca": true})
}

func (h *NotificationHandler) MarkAllRead(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	count, err := h.repo.MarkAllRead(c.Request.Context(), claims.PegawaiID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memperbarui notifikasi")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{"diperbarui": count})
}
