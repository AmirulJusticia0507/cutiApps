package service

import (
	"testing"
	"time"

	"cutiapps/backend/internal/model"
)

func mustDate(t *testing.T, value string) time.Time {
	t.Helper()
	d, err := ParseDate(value)
	if err != nil {
		t.Fatalf("ParseDate(%q) error: %v", value, err)
	}
	return d
}

func TestHitungHari(t *testing.T) {
	tests := []struct {
		name   string
		awal   string
		akhir  string
		metode string
		want   int
	}{
		{
			name:   "hari kerja satu hari Senin",
			awal:   "2026-12-07", // Senin
			akhir:  "2026-12-07",
			metode: model.HitungHariKerja,
			want:   1,
		},
		{
			name:   "hari kerja satu hari Sabtu",
			awal:   "2026-12-05", // Sabtu
			akhir:  "2026-12-05",
			metode: model.HitungHariKerja,
			want:   0,
		},
		{
			name:   "hari kerja satu hari Minggu",
			awal:   "2026-12-06", // Minggu
			akhir:  "2026-12-06",
			metode: model.HitungHariKerja,
			want:   0,
		},
		{
			name:   "hari kerja penuh Senin sampai Jumat",
			awal:   "2026-12-07",
			akhir:  "2026-12-11",
			metode: model.HitungHariKerja,
			want:   5,
		},
		{
			name:   "hari kerja Senin sampai Minggu melewati akhir pekan",
			awal:   "2026-12-07",
			akhir:  "2026-12-13",
			metode: model.HitungHariKerja,
			want:   5,
		},
		{
			name:   "hari kalender Senin sampai Minggu",
			awal:   "2026-12-07",
			akhir:  "2026-12-13",
			metode: model.HitungHariKalender,
			want:   7,
		},
		{
			name:   "hari kalender lintas bulan",
			awal:   "2026-01-30",
			akhir:  "2026-02-02",
			metode: model.HitungHariKalender,
			want:   4,
		},
		{
			name:   "hari kalender tahun kabisat",
			awal:   "2028-02-27",
			akhir:  "2028-03-01",
			metode: model.HitungHariKalender,
			want:   4, // 27, 28, 29 Feb, 1 Mar
		},
		{
			name:   "rentang terbalik menghasilkan nol",
			awal:   "2026-12-11",
			akhir:  "2026-12-07",
			metode: model.HitungHariKerja,
			want:   0,
		},
		{
			name:   "metode tidak dikenal dihitung sebagai hari kalender",
			awal:   "2026-12-07",
			akhir:  "2026-12-09",
			metode: "lainnya",
			want:   3,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			awal := mustDate(t, tt.awal)
			akhir := mustDate(t, tt.akhir)
			if got := HitungHari(awal, akhir, tt.metode); got != tt.want {
				t.Errorf("HitungHari(%s, %s, %q) = %d, ingin %d", tt.awal, tt.akhir, tt.metode, got, tt.want)
			}
		})
	}
}

func TestValidRentang(t *testing.T) {
	tests := []struct {
		name  string
		awal  string
		akhir string
		want  bool
	}{
		{name: "tanggal sama", awal: "2026-12-07", akhir: "2026-12-07", want: true},
		{name: "akhir setelah awal", awal: "2026-12-07", akhir: "2026-12-10", want: true},
		{name: "akhir sebelum awal", awal: "2026-12-10", akhir: "2026-12-07", want: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := ValidRentang(mustDate(t, tt.awal), mustDate(t, tt.akhir)); got != tt.want {
				t.Errorf("ValidRentang(%s, %s) = %v, ingin %v", tt.awal, tt.akhir, got, tt.want)
			}
		})
	}
}
