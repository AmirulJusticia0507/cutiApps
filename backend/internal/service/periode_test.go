package service

import (
	"reflect"
	"testing"

	"cutiapps/backend/internal/model"
)

func TestBentrok(t *testing.T) {
	tests := []struct {
		name   string
		awalA  string
		akhirA string
		awalB  string
		akhirB string
		want   bool
	}{
		{
			name:  "tanggal sama persis",
			awalA: "2026-12-07", akhirA: "2026-12-09",
			awalB: "2026-12-07", akhirB: "2026-12-09",
			want: true,
		},
		{
			name:  "irisan sebagian di awal",
			awalA: "2026-12-07", akhirA: "2026-12-10",
			awalB: "2026-12-09", akhirB: "2026-12-12",
			want: true,
		},
		{
			name:  "salah satu rentang memuat rentang lain",
			awalA: "2026-12-01", akhirA: "2026-12-31",
			awalB: "2026-12-10", akhirB: "2026-12-12",
			want: true,
		},
		{
			name:  "bersambung tepat di hari akhir",
			awalA: "2026-12-07", akhirA: "2026-12-09",
			awalB: "2026-12-09", akhirB: "2026-12-11",
			want: true,
		},
		{
			name:  "saling lepas",
			awalA: "2026-12-07", akhirA: "2026-12-09",
			awalB: "2026-12-10", akhirB: "2026-12-12",
			want: false,
		},
		{
			name:  "urutan rentang dibalik tetap tidak bentrok",
			awalA: "2026-12-10", akhirA: "2026-12-12",
			awalB: "2026-12-07", akhirB: "2026-12-09",
			want: false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Bentrok(
				mustDate(t, tt.awalA), mustDate(t, tt.akhirA),
				mustDate(t, tt.awalB), mustDate(t, tt.akhirB),
			)
			if got != tt.want {
				t.Errorf("Bentrok(%s..%s, %s..%s) = %v, ingin %v",
					tt.awalA, tt.akhirA, tt.awalB, tt.akhirB, got, tt.want)
			}
		})
	}
}

func TestSebaranHari(t *testing.T) {
	tests := []struct {
		name   string
		awal   string
		akhir  string
		metode string
		want   map[int]int
	}{
		{
			name:   "dalam satu tahun",
			awal:   "2026-12-07",
			akhir:  "2026-12-09",
			metode: model.HitungHariKalender,
			want:   map[int]int{2026: 3},
		},
		{
			name:   "melewati pergantian tahun kalender",
			awal:   "2026-12-30",
			akhir:  "2027-01-02",
			metode: model.HitungHariKalender,
			want:   map[int]int{2026: 2, 2027: 2},
		},
		{
			name:   "melewati pergantian tahun hari kerja",
			awal:   "2026-12-31", // Kamis
			akhir:  "2027-01-04", // Senin
			metode: model.HitungHariKerja,
			want:   map[int]int{2026: 1, 2027: 2}, // Kamis; Senin, Selasa
		},
		{
			name:   "rentang terbalik menghasilkan peta kosong",
			awal:   "2026-12-09",
			akhir:  "2026-12-07",
			metode: model.HitungHariKalender,
			want:   map[int]int{},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := SebaranHari(mustDate(t, tt.awal), mustDate(t, tt.akhir), tt.metode)
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("SebaranHari(%s, %s, %q) = %v, ingin %v",
					tt.awal, tt.akhir, tt.metode, got, tt.want)
			}
		})
	}
}
