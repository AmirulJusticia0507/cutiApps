package service

import "testing"

func TestSisaKuota(t *testing.T) {
	tests := []struct {
		name     string
		kuota    int
		terpakai int
		want     int
	}{
		{name: "belum terpakai", kuota: 12, terpakai: 0, want: 12},
		{name: "sebagian terpakai", kuota: 12, terpakai: 5, want: 7},
		{name: "kuota habis", kuota: 12, terpakai: 12, want: 0},
		{name: "terpakai melebihi kuota", kuota: 12, terpakai: 15, want: 0},
		{name: "terpakai negatif dianggap nol", kuota: 12, terpakai: -3, want: 12},
		{name: "kuota nol", kuota: 0, terpakai: 0, want: 0},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := SisaKuota(tt.kuota, tt.terpakai); got != tt.want {
				t.Errorf("SisaKuota(%d, %d) = %d, ingin %d", tt.kuota, tt.terpakai, got, tt.want)
			}
		})
	}
}

func TestKuotaCukup(t *testing.T) {
	tests := []struct {
		name    string
		sisa    int
		diminta int
		want    bool
	}{
		{name: "permintaan lebih kecil dari sisa", sisa: 7, diminta: 5, want: true},
		{name: "permintaan sama dengan sisa", sisa: 7, diminta: 7, want: true},
		{name: "permintaan melebihi sisa", sisa: 7, diminta: 8, want: false},
		{name: "sisa habis", sisa: 0, diminta: 1, want: false},
		{name: "permintaan nol ditolak", sisa: 7, diminta: 0, want: false},
		{name: "permintaan negatif ditolak", sisa: 7, diminta: -1, want: false},
		{name: "jenis cuti tanpa potong kuota", sisa: -1, diminta: 99, want: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := KuotaCukup(tt.sisa, tt.diminta); got != tt.want {
				t.Errorf("KuotaCukup(%d, %d) = %v, ingin %v", tt.sisa, tt.diminta, got, tt.want)
			}
		})
	}
}
