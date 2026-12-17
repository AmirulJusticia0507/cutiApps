package service

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"math"
)

const FaceDescriptorSize = 128

func ParseBiometricKey(value string) ([]byte, error) {
	key, err := base64.StdEncoding.DecodeString(value)
	if err != nil || len(key) != 32 {
		return nil, errors.New("kunci enkripsi biometrik tidak valid")
	}
	return key, nil
}

func ValidateFaceDescriptor(descriptor []float64) error {
	if len(descriptor) != FaceDescriptorSize {
		return errors.New("data wajah tidak valid")
	}
	for _, value := range descriptor {
		if math.IsNaN(value) || math.IsInf(value, 0) || math.Abs(value) > 2 {
			return errors.New("data wajah tidak valid")
		}
	}
	return nil
}

func EncryptFaceDescriptor(key, descriptor []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, aead.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, err
	}
	return append(nonce, aead.Seal(nil, nonce, descriptor, []byte("cutiapps-biometric-v1"))...), nil
}

func DecryptFaceDescriptor(key, ciphertext []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(ciphertext) < aead.NonceSize()+aead.Overhead() {
		return nil, errors.New("template biometrik tidak valid")
	}
	nonce, data := ciphertext[:aead.NonceSize()], ciphertext[aead.NonceSize():]
	return aead.Open(nil, nonce, data, []byte("cutiapps-biometric-v1"))
}

func MarshalFaceDescriptor(descriptor []float64) ([]byte, error) {
	return json.Marshal(descriptor)
}

func UnmarshalFaceDescriptor(data []byte) ([]float64, error) {
	var descriptor []float64
	if err := json.Unmarshal(data, &descriptor); err != nil {
		return nil, err
	}
	return descriptor, ValidateFaceDescriptor(descriptor)
}

func FaceDistance(a, b []float64) float64 {
	if len(a) != FaceDescriptorSize || len(b) != FaceDescriptorSize {
		return math.MaxFloat64
	}
	sum := 0.0
	for i := range a {
		delta := a[i] - b[i]
		sum += delta * delta
	}
	return math.Sqrt(sum)
}
