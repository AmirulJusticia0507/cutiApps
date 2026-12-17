package handler

import (
	"crypto/rand"
	"database/sql"
	"encoding/binary"
	"encoding/hex"
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"cutiapps/backend/app/config"
	"cutiapps/backend/app/httpx"
	"cutiapps/backend/app/middleware"
	"cutiapps/backend/app/repository"
	"cutiapps/backend/app/service"
)

const consentVersion = "presensi-wajah-v1"
const maximumFaceDistance = 0.60

type PresensiHandler struct {
	repo      *repository.PresensiRepo
	pegawai   *repository.PegawaiRepo
	referensi *repository.ReferensiRepo
	cfg       config.Config
	key       []byte
}

func NewPresensiHandler(repo *repository.PresensiRepo, pegawai *repository.PegawaiRepo, referensi *repository.ReferensiRepo, cfg config.Config) *PresensiHandler {
	key, _ := service.ParseBiometricKey(cfg.BiometricEncryptionKey)
	return &PresensiHandler{repo: repo, pegawai: pegawai, referensi: referensi, cfg: cfg, key: key}
}

func (h *PresensiHandler) Status(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	registered, err := h.repo.HasBiometrik(c.Request.Context(), claims.PegawaiID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memeriksa status biometrik")
		return
	}
	today, err := h.repo.Today(c.Request.Context(), claims.PegawaiID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil presensi hari ini")
		return
	}
	opd, err := h.referensi.GetOPD(c.Request.Context(), claims.OPDID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil pengaturan lokasi kantor")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{
		"biometrik_terdaftar":   registered,
		"presensi_hari_ini":     today,
		"lokasi_terkonfigurasi": opd.LokasiKantorLat != nil && opd.LokasiKantorLng != nil,
		"radius_presensi_meter": opd.RadiusPresensiMeter,
	})
}

func (h *PresensiHandler) OfficeSettings(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	opd, err := h.referensi.GetOPD(c.Request.Context(), claims.OPDID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil pengaturan lokasi kantor")
		return
	}
	httpx.OK(c, http.StatusOK, opd)
}

func (h *PresensiHandler) UpdateOfficeSettings(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	var req struct {
		Latitude  float64 `json:"latitude" binding:"required"`
		Longitude float64 `json:"longitude" binding:"required"`
		Radius    int     `json:"radius_meter" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || !validCoordinate(req.Latitude, req.Longitude) || req.Radius < 10 || req.Radius > 5000 {
		httpx.Error(c, http.StatusBadRequest, "koordinat kantor atau radius tidak valid")
		return
	}
	if err := h.referensi.UpdateLokasiOPD(c.Request.Context(), claims.OPDID, req.Latitude, req.Longitude, req.Radius); err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal menyimpan lokasi kantor")
		return
	}
	opd, err := h.referensi.GetOPD(c.Request.Context(), claims.OPDID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "lokasi tersimpan, tetapi gagal membaca ulang pengaturan")
		return
	}
	httpx.OK(c, http.StatusOK, opd)
}

func (h *PresensiHandler) CreateChallenge(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	var req struct {
		Action string `json:"aksi" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.Action != "daftar_wajah" && req.Action != "masuk" && req.Action != "pulang" {
		httpx.Error(c, http.StatusBadRequest, "aksi tantangan tidak valid")
		return
	}
	sequence, err := randomFaceSequence()
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal membuat tantangan wajah")
		return
	}
	id, err := randomID()
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal membuat tantangan wajah")
		return
	}
	expires := time.Now().Add(120 * time.Second)
	if err := h.repo.CreateChallenge(c.Request.Context(), id, claims.PegawaiID, req.Action, sequence, expires); err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal menyimpan tantangan wajah")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{"id": id, "aksi": req.Action, "urutan": sequence, "berlaku_detik": 120})
}

func (h *PresensiHandler) EnrollBiometric(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	var req faceSubmission
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "data pendaftaran wajah tidak valid")
		return
	}
	if !req.Consent {
		httpx.Error(c, http.StatusBadRequest, "persetujuan pemrosesan data biometrik wajib diberikan")
		return
	}
	if err := service.ValidateFaceDescriptor(req.Descriptor); err != nil {
		httpx.Error(c, http.StatusBadRequest, err.Error())
		return
	}
	if err := h.repo.ConsumeChallenge(c.Request.Context(), req.ChallengeID, claims.PegawaiID, "daftar_wajah", req.CompletedSteps); err != nil {
		httpx.Error(c, http.StatusBadRequest, err.Error())
		return
	}
	plain, err := service.MarshalFaceDescriptor(req.Descriptor)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memproses data wajah")
		return
	}
	encrypted, err := service.EncryptFaceDescriptor(h.key, plain)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal melindungi data biometrik")
		return
	}
	if err := h.repo.SaveBiometrik(c.Request.Context(), claims.PegawaiID, encrypted, consentVersion); err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal menyimpan pendaftaran wajah")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{"terdaftar": true})
}

func (h *PresensiHandler) DeleteOwnBiometric(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	if err := h.repo.DeleteBiometrik(c.Request.Context(), claims.PegawaiID); err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal menghapus data biometrik")
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *PresensiHandler) ResetBiometric(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id < 1 {
		httpx.Error(c, http.StatusBadRequest, "id pegawai tidak valid")
		return
	}
	pegawai, err := h.pegawai.FindByID(c.Request.Context(), id)
	if err == sql.ErrNoRows {
		httpx.Error(c, http.StatusNotFound, "pegawai tidak ditemukan")
		return
	}
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil pegawai")
		return
	}
	if pegawai.OPDID != claims.OPDID {
		httpx.Error(c, http.StatusForbidden, "pegawai berada di luar OPD Anda")
		return
	}
	if err := h.repo.DeleteBiometrik(c.Request.Context(), id); err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal menghapus pendaftaran wajah")
		return
	}
	c.Status(http.StatusNoContent)
}

type faceSubmission struct {
	ChallengeID    string    `json:"challenge_id" binding:"required"`
	CompletedSteps []string  `json:"completed_steps" binding:"required"`
	Descriptor     []float64 `json:"descriptor" binding:"required"`
	Consent        bool      `json:"consent"`
}

type attendanceSubmission struct {
	faceSubmission
	Latitude  float64 `json:"latitude" binding:"required"`
	Longitude float64 `json:"longitude" binding:"required"`
	Accuracy  float64 `json:"accuracy_meter" binding:"required"`
}

func (h *PresensiHandler) CheckIn(c *gin.Context)  { h.record(c, "masuk") }
func (h *PresensiHandler) CheckOut(c *gin.Context) { h.record(c, "pulang") }

func (h *PresensiHandler) record(c *gin.Context, action string) {
	claims, _ := middleware.Claims(c)
	var req attendanceSubmission
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "data lokasi atau wajah tidak valid")
		return
	}
	if !validCoordinate(req.Latitude, req.Longitude) || math.IsNaN(req.Accuracy) || math.IsInf(req.Accuracy, 0) || req.Accuracy < 0 || req.Accuracy > 100 {
		httpx.Error(c, http.StatusBadRequest, "lokasi GPS tidak akurat; coba di area terbuka")
		return
	}
	if err := h.repo.ConsumeChallenge(c.Request.Context(), req.ChallengeID, claims.PegawaiID, action, req.CompletedSteps); err != nil {
		httpx.Error(c, http.StatusBadRequest, err.Error())
		return
	}
	if err := service.ValidateFaceDescriptor(req.Descriptor); err != nil {
		httpx.Error(c, http.StatusBadRequest, err.Error())
		return
	}
	registered, err := h.repo.HasBiometrik(c.Request.Context(), claims.PegawaiID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memeriksa biometrik pegawai")
		return
	}
	if !registered {
		httpx.Error(c, http.StatusConflict, "daftarkan wajah Anda sebelum melakukan presensi")
		return
	}
	storedCiphertext, err := h.repo.BiometrikTemplate(c.Request.Context(), claims.PegawaiID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal membaca template wajah")
		return
	}
	plain, err := service.DecryptFaceDescriptor(h.key, storedCiphertext)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "data biometrik tidak dapat dibuka; hubungi admin")
		return
	}
	storedDescriptor, err := service.UnmarshalFaceDescriptor(plain)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "template wajah tidak valid")
		return
	}
	faceDistance := service.FaceDistance(req.Descriptor, storedDescriptor)
	if faceDistance > maximumFaceDistance {
		httpx.Error(c, http.StatusForbidden, "wajah tidak cocok dengan pendaftaran biometrik Anda")
		return
	}
	opd, err := h.referensi.GetOPD(c.Request.Context(), claims.OPDID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil pengaturan kantor")
		return
	}
	if opd.LokasiKantorLat == nil || opd.LokasiKantorLng == nil {
		httpx.Error(c, http.StatusConflict, "lokasi kantor belum diatur oleh admin")
		return
	}
	distance := haversineMeters(req.Latitude, req.Longitude, *opd.LokasiKantorLat, *opd.LokasiKantorLng)
	if distance+req.Accuracy > float64(opd.RadiusPresensiMeter) {
		httpx.Error(c, http.StatusForbidden, "Anda berada di luar radius presensi kantor")
		return
	}
	if err := h.repo.Record(c.Request.Context(), action, claims.PegawaiID, claims.OPDID, req.Latitude, req.Longitude, req.Accuracy, distance, faceDistance); err != nil {
		switch err {
		case repository.ErrPresensiSudahAda:
			httpx.Error(c, http.StatusConflict, err.Error())
		case repository.ErrPresensiMasukDulu:
			httpx.Error(c, http.StatusConflict, err.Error())
		default:
			httpx.Error(c, http.StatusInternalServerError, "gagal menyimpan presensi")
		}
		return
	}
	today, err := h.repo.Today(c.Request.Context(), claims.PegawaiID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "presensi tersimpan, tetapi gagal membaca ulang")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{"presensi": today, "jarak_kantor_meter": math.Round(distance)})
}

func (h *PresensiHandler) List(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	date := c.Query("tanggal")
	if date == "" {
		date = time.Now().In(time.FixedZone("WIB", 7*60*60)).Format("2006-01-02")
	}
	if _, err := time.Parse("2006-01-02", date); err != nil {
		httpx.Error(c, http.StatusBadRequest, "format tanggal harus YYYY-MM-DD")
		return
	}
	list, err := h.repo.ListByDate(c.Request.Context(), claims.OPDID, date)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil laporan presensi")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{"data": list, "tanggal": date})
}

func randomID() (string, error) {
	bytes := make([]byte, 16)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	return hex.EncodeToString(bytes), nil
}

func randomFaceSequence() ([]string, error) {
	sequence := []string{"kiri", "kanan", "atas", "bawah", "kedip"}
	for i := len(sequence) - 1; i > 0; i-- {
		var bytes [4]byte
		if _, err := rand.Read(bytes[:]); err != nil {
			return nil, err
		}
		j := int(binary.BigEndian.Uint32(bytes[:]) % uint32(i+1))
		sequence[i], sequence[j] = sequence[j], sequence[i]
	}
	return sequence, nil
}

func validCoordinate(lat, lng float64) bool {
	return !math.IsNaN(lat) && !math.IsInf(lat, 0) && !math.IsNaN(lng) && !math.IsInf(lng, 0) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
}

func haversineMeters(lat1, lng1, lat2, lng2 float64) float64 {
	const earthRadius = 6371000
	toRadians := func(value float64) float64 { return value * math.Pi / 180 }
	dLat, dLng := toRadians(lat2-lat1), toRadians(lng2-lng1)
	a := math.Sin(dLat/2)*math.Sin(dLat/2) + math.Cos(toRadians(lat1))*math.Cos(toRadians(lat2))*math.Sin(dLng/2)*math.Sin(dLng/2)
	return earthRadius * 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
}
