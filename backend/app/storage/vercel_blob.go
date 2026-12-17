package storage

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const blobAPI = "https://vercel.com/api/blob"

// VercelBlob stores private uploads outside the ephemeral function filesystem.
type VercelBlob struct {
	token   string
	storeID string
	client  *http.Client
}

func NewVercelBlob(readWriteToken, oidcToken, storeID string) *VercelBlob {
	token := strings.TrimSpace(oidcToken)
	storeID = strings.TrimSpace(storeID)
	if token == "" {
		token = strings.TrimSpace(readWriteToken)
		parts := strings.Split(token, "_")
		if storeID == "" && len(parts) >= 5 && parts[0] == "vercel" && parts[1] == "blob" && parts[2] == "rw" {
			storeID = parts[3]
		}
	}
	storeID = strings.TrimPrefix(storeID, "store_")
	if token == "" || storeID == "" {
		return nil
	}
	return &VercelBlob{
		token:   strings.TrimSpace(token),
		storeID: storeID,
		client:  &http.Client{Timeout: 25 * time.Second},
	}
}

func (b *VercelBlob) Put(ctx context.Context, pathname string, body io.Reader, size int64) (string, error) {
	query := url.Values{"pathname": []string{pathname}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, blobAPI+"/?"+query.Encode(), body)
	if err != nil {
		return "", err
	}
	req.ContentLength = size
	req.Header.Set("x-content-length", fmt.Sprintf("%d", size))
	req.Header.Set("Authorization", "Bearer "+b.token)
	req.Header.Set("x-vercel-blob-store-id", b.storeID)
	req.Header.Set("x-api-version", "13")
	req.Header.Set("x-vercel-blob-access", "private")
	req.Header.Set("x-add-random-suffix", "0")
	req.Header.Set("x-content-type", "application/pdf")
	req.Header.Set("Content-Type", "application/pdf")
	resp, err := b.client.Do(req)
	if err != nil {
		return "", fmt.Errorf("gagal mengunggah lampiran ke penyimpanan cloud")
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("penyimpanan lampiran menolak unggahan (HTTP %d)", resp.StatusCode)
	}
	var result struct {
		URL string `json:"url"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 16*1024)).Decode(&result); err != nil || !validBlobURL(result.URL) {
		return "", fmt.Errorf("penyimpanan lampiran memberi respons yang tidak valid")
	}
	return result.URL, nil
}

func (b *VercelBlob) Get(ctx context.Context, blobURL string) (io.ReadCloser, error) {
	if !validBlobURL(blobURL) {
		return nil, fmt.Errorf("alamat lampiran tidak valid")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, blobURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+b.token)
	resp, err := b.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil lampiran dari penyimpanan cloud")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		resp.Body.Close()
		return nil, fmt.Errorf("lampiran tidak dapat diambil (HTTP %d)", resp.StatusCode)
	}
	return resp.Body, nil
}

func (b *VercelBlob) Delete(ctx context.Context, blobURL string) error {
	if !validBlobURL(blobURL) {
		return fmt.Errorf("alamat lampiran tidak valid")
	}
	body, _ := json.Marshal(map[string][]string{"urls": {blobURL}})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, blobAPI+"/delete", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+b.token)
	req.Header.Set("x-vercel-blob-store-id", b.storeID)
	req.Header.Set("x-api-version", "13")
	req.Header.Set("Content-Type", "application/json")
	resp, err := b.client.Do(req)
	if err != nil {
		return fmt.Errorf("gagal menghapus lampiran dari penyimpanan cloud")
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("penyimpanan lampiran menolak penghapusan (HTTP %d)", resp.StatusCode)
	}
	return nil
}

func validBlobURL(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == "https" && strings.HasSuffix(u.Hostname(), ".private.blob.vercel-storage.com")
}
