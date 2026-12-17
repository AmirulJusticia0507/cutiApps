package service

import (
	"time"

	"cutiapps/backend/app/model"
)

const DateLayout = "2006-01-02"

// ParseDate mem-parse tanggal format YYYY-MM-DD.
func ParseDate(s string) (time.Time, error) {
	return time.Parse(DateLayout, s)
}

// HitungHari menghitung jumlah hari cuti sesuai metode jenis cuti.
// - hari_kerja    : hanya Senin–Jumat.
// - hari_kalender : seluruh hari termasuk Sabtu/Minggu.
func HitungHari(awal, akhir time.Time, metode string) int {
	if akhir.Before(awal) {
		return 0
	}

	hari := 0
	for d := awal; !d.After(akhir); d = d.AddDate(0, 0, 1) {
		if metode == model.HitungHariKerja {
			wd := d.Weekday()
			if wd == time.Saturday || wd == time.Sunday || isHariLibur(d) {
				continue
			}
		}
		hari++
	}
	return hari
}

// ValidRentang memastikan tanggal akhir tidak mendahului tanggal awal.
func ValidRentang(awal, akhir time.Time) bool {
	return !akhir.Before(awal)
}
