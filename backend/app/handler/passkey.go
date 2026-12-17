package handler

import (
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"

	"github.com/gin-gonic/gin"
	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"

	"cutiapps/backend/app/auth"
	"cutiapps/backend/app/config"
	"cutiapps/backend/app/httpx"
	"cutiapps/backend/app/middleware"
	"cutiapps/backend/app/model"
	"cutiapps/backend/app/repository"
	"cutiapps/backend/app/service"
)

type PasskeyHandler struct {
	pegawai *repository.PegawaiRepo
	passkey *repository.PasskeyRepo
	jwt     *auth.Manager
	cfg     config.Config
	key     []byte
}

func NewPasskeyHandler(p *repository.PegawaiRepo, passkeys *repository.PasskeyRepo, jwt *auth.Manager, cfg config.Config) *PasskeyHandler {
	key, _ := service.ParseBiometricKey(cfg.BiometricEncryptionKey)
	return &PasskeyHandler{pegawai: p, passkey: passkeys, jwt: jwt, cfg: cfg, key: key}
}

type passkeyEmployee struct {
	id          int
	name        string
	displayName string
	handle      []byte
	credentials []webauthn.Credential
}

func (u *passkeyEmployee) WebAuthnID() []byte                         { return u.handle }
func (u *passkeyEmployee) WebAuthnName() string                       { return u.name }
func (u *passkeyEmployee) WebAuthnDisplayName() string                { return u.displayName }
func (u *passkeyEmployee) WebAuthnCredentials() []webauthn.Credential { return u.credentials }

func (h *PasskeyHandler) webAuthnForOrigin(origin string) (*webauthn.WebAuthn, string, error) {
	allowed := false
	for _, configured := range h.cfg.AllowedOrigins {
		if configured == origin {
			allowed = true
			break
		}
	}
	if !allowed {
		return nil, "", errors.New("origin passkey tidak diizinkan")
	}
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Hostname() == "" || parsed.Path != "" || parsed.RawQuery != "" || parsed.Fragment != "" {
		return nil, "", errors.New("origin passkey tidak valid")
	}
	if parsed.Scheme != "https" && !(parsed.Scheme == "http" && (parsed.Hostname() == "localhost" || parsed.Hostname() == "127.0.0.1")) {
		return nil, "", errors.New("passkey memerlukan HTTPS, kecuali localhost")
	}
	rpID := parsed.Hostname()
	instance, err := webauthn.New(&webauthn.Config{RPID: rpID, RPDisplayName: "Cuti Pegawai", RPOrigins: []string{origin}})
	return instance, rpID, err
}

func (h *PasskeyHandler) loadUser(c *gin.Context, employee *model.Pegawai, createHandle bool) (*passkeyEmployee, error) {
	proposedHandle := make([]byte, 32)
	if _, err := rand.Read(proposedHandle); err != nil {
		return nil, err
	}
	handle, err := h.passkey.UserHandle(c.Request.Context(), employee.ID, proposedHandle)
	if err != nil {
		return nil, err
	}
	records, err := h.passkey.Credentials(c.Request.Context(), employee.ID)
	if err != nil {
		return nil, err
	}
	if !createHandle && len(records) == 0 {
		return nil, sql.ErrNoRows
	}
	user := &passkeyEmployee{id: employee.ID, name: employee.NomorWA, displayName: employee.Nama, handle: handle}
	for _, record := range records {
		plain, err := service.DecryptFaceDescriptor(h.key, record.CredentialCipher)
		if err != nil {
			return nil, err
		}
		var credential webauthn.Credential
		if err := json.Unmarshal(plain, &credential); err != nil {
			return nil, err
		}
		user.credentials = append(user.credentials, credential)
	}
	return user, nil
}

func (h *PasskeyHandler) storeSession(c *gin.Context, employeeID int, purpose, origin, rpID string, session *webauthn.SessionData) (string, error) {
	data, err := json.Marshal(session)
	if err != nil {
		return "", err
	}
	buffer := make([]byte, 32)
	if _, err := rand.Read(buffer); err != nil {
		return "", err
	}
	id := base64.RawURLEncoding.EncodeToString(buffer)
	if err := h.passkey.CreateSession(c.Request.Context(), id, employeeID, purpose, data, origin, rpID); err != nil {
		return "", err
	}
	return id, nil
}

func (h *PasskeyHandler) Passkeys(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	records, err := h.passkey.Credentials(c.Request.Context(), claims.PegawaiID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal mengambil daftar passkey")
		return
	}
	items := make([]gin.H, 0, len(records))
	for _, record := range records {
		items = append(items, gin.H{"id": base64.RawURLEncoding.EncodeToString(record.ID), "created_at": record.CreatedAt})
	}
	httpx.OK(c, http.StatusOK, items)
}

func (h *PasskeyHandler) RegistrationOptions(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	employee, err := h.pegawai.FindByID(c.Request.Context(), claims.PegawaiID)
	if err != nil || !employee.Aktif {
		httpx.Error(c, http.StatusUnauthorized, "akun tidak dapat mendaftarkan passkey")
		return
	}
	origin := c.GetHeader("Origin")
	wa, rpID, err := h.webAuthnForOrigin(origin)
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "origin passkey tidak diizinkan")
		return
	}
	user, err := h.loadUser(c, employee, true)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memuat data passkey")
		return
	}
	creation, session, err := wa.BeginRegistration(user,
		webauthn.WithResidentKeyRequirement(protocol.ResidentKeyRequirementRequired),
		webauthn.WithAuthenticatorSelection(protocol.AuthenticatorSelection{UserVerification: protocol.VerificationRequired}),
		webauthn.WithExclusions(webauthn.Credentials(user.credentials).CredentialDescriptors()),
	)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memulai pendaftaran passkey")
		return
	}
	sessionID, err := h.storeSession(c, employee.ID, "registration", origin, rpID, session)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal menyimpan tantangan passkey")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{"session_id": sessionID, "options": creation})
}

func (h *PasskeyHandler) FinishRegistration(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	sessionRecord, err := h.passkey.ConsumeSession(c.Request.Context(), c.GetHeader("X-Passkey-Session"), "registration")
	if err != nil || sessionRecord.PegawaiID != claims.PegawaiID {
		httpx.Error(c, http.StatusBadRequest, "tantangan pendaftaran passkey kedaluwarsa atau tidak valid")
		return
	}
	employee, err := h.pegawai.FindByID(c.Request.Context(), claims.PegawaiID)
	if err != nil || !employee.Aktif {
		httpx.Error(c, http.StatusUnauthorized, "akun tidak aktif")
		return
	}
	wa, rpID, err := h.webAuthnForOrigin(sessionRecord.Origin)
	if err != nil || rpID != sessionRecord.RPID {
		httpx.Error(c, http.StatusBadRequest, "origin pendaftaran passkey tidak valid")
		return
	}
	user, err := h.loadUser(c, employee, true)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memuat data passkey")
		return
	}
	var session webauthn.SessionData
	if err := json.Unmarshal(sessionRecord.Data, &session); err != nil {
		httpx.Error(c, http.StatusBadRequest, "data pendaftaran passkey tidak valid")
		return
	}
	credential, err := wa.FinishRegistration(user, session, c.Request)
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "verifikasi passkey gagal")
		return
	}
	serialized, err := json.Marshal(credential)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memproses data passkey")
		return
	}
	encrypted, err := service.EncryptFaceDescriptor(h.key, serialized)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal melindungi data passkey")
		return
	}
	if err := h.passkey.AddCredential(c.Request.Context(), employee.ID, credential.ID, encrypted); err != nil {
		httpx.Error(c, http.StatusConflict, "passkey ini sudah terdaftar atau gagal disimpan")
		return
	}
	httpx.OK(c, http.StatusCreated, gin.H{"terdaftar": true})
}

func (h *PasskeyHandler) DeletePasskey(c *gin.Context) {
	claims, _ := middleware.Claims(c)
	id, err := base64.RawURLEncoding.DecodeString(c.Param("id"))
	if err != nil || len(id) == 0 {
		httpx.Error(c, http.StatusBadRequest, "id passkey tidak valid")
		return
	}
	count, err := h.passkey.DeleteCredential(c.Request.Context(), claims.PegawaiID, id)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal menghapus passkey")
		return
	}
	if count == 0 {
		httpx.Error(c, http.StatusNotFound, "passkey tidak ditemukan")
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *PasskeyHandler) LoginOptions(c *gin.Context) {
	var request struct {
		NomorWA string `json:"nomor_wa" binding:"required"`
	}
	if err := c.ShouldBindJSON(&request); err != nil {
		httpx.Error(c, http.StatusBadRequest, "nomor WhatsApp wajib diisi")
		return
	}
	employee, err := h.pegawai.FindByNomorWA(c.Request.Context(), normalizeWhatsApp(request.NomorWA))
	if err != nil || !employee.Aktif {
		httpx.Error(c, http.StatusUnauthorized, "akun tidak ditemukan atau belum memiliki passkey")
		return
	}
	origin := c.GetHeader("Origin")
	wa, rpID, err := h.webAuthnForOrigin(origin)
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "origin passkey tidak diizinkan")
		return
	}
	user, err := h.loadUser(c, employee, false)
	if err != nil {
		if err == sql.ErrNoRows {
			httpx.Error(c, http.StatusUnauthorized, "akun tidak ditemukan atau belum memiliki passkey")
			return
		}
		httpx.Error(c, http.StatusInternalServerError, "gagal memuat passkey")
		return
	}
	assertion, session, err := wa.BeginLogin(user, webauthn.WithUserVerification(protocol.VerificationRequired))
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memulai login passkey")
		return
	}
	sessionID, err := h.storeSession(c, employee.ID, "login", origin, rpID, session)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal menyimpan tantangan passkey")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{"session_id": sessionID, "options": assertion})
}

func (h *PasskeyHandler) FinishLogin(c *gin.Context) {
	sessionRecord, err := h.passkey.ConsumeSession(c.Request.Context(), c.GetHeader("X-Passkey-Session"), "login")
	if err != nil {
		httpx.Error(c, http.StatusUnauthorized, "tantangan passkey kedaluwarsa atau tidak valid")
		return
	}
	employee, err := h.pegawai.FindByID(c.Request.Context(), sessionRecord.PegawaiID)
	if err != nil || !employee.Aktif {
		httpx.Error(c, http.StatusUnauthorized, "akun tidak aktif atau tidak ditemukan")
		return
	}
	wa, rpID, err := h.webAuthnForOrigin(sessionRecord.Origin)
	if err != nil || rpID != sessionRecord.RPID {
		httpx.Error(c, http.StatusUnauthorized, "origin passkey tidak valid")
		return
	}
	user, err := h.loadUser(c, employee, false)
	if err != nil {
		httpx.Error(c, http.StatusUnauthorized, "passkey tidak ditemukan")
		return
	}
	var session webauthn.SessionData
	if err := json.Unmarshal(sessionRecord.Data, &session); err != nil {
		httpx.Error(c, http.StatusUnauthorized, "data tantangan passkey tidak valid")
		return
	}
	credential, err := wa.FinishLogin(user, session, c.Request)
	if err != nil {
		httpx.Error(c, http.StatusUnauthorized, "verifikasi passkey gagal")
		return
	}
	serialized, err := json.Marshal(credential)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memproses passkey")
		return
	}
	encrypted, err := service.EncryptFaceDescriptor(h.key, serialized)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal melindungi data passkey")
		return
	}
	if err := h.passkey.UpdateCredential(c.Request.Context(), employee.ID, credential.ID, encrypted); err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal memperbarui passkey")
		return
	}
	token, err := h.jwt.Generate(employee.ID, employee.Role, employee.OPDID)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "gagal membuat token")
		return
	}
	httpx.OK(c, http.StatusOK, gin.H{"token": token, "user": employee})
}
