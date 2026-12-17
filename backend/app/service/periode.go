package service

import "time"

// Bentrok memeriksa apakah dua rentang tanggal beririsan (inklusif).
// Rentang dianggap bentrok bila ada satu hari yang sama pada keduanya.
func Bentrok(awalA, akhirA, awalB, akhirB time.Time) bool {
	return !awalA.After(akhirB) && !awalB.After(akhirA)
}

// SebaranHari memecah jumlah hari cuti per tahun kalender.
// Berguna saat rentang cuti melewati pergantian tahun, sehingga kuota
// dipotong pada tahun yang tepat sesuai tanggal cutinya.
func SebaranHari(awal, akhir time.Time, metode string) map[int]int {
	return SebaranHariDenganLibur(awal, akhir, metode, nil)
}

func SebaranHariDenganLibur(awal, akhir time.Time, metode string, tambahan map[string]struct{}) map[int]int {
	hasil := map[int]int{}
	if akhir.Before(awal) {
		return hasil
	}

	for tahun := awal.Year(); tahun <= akhir.Year(); tahun++ {
		mulaiTahun := time.Date(tahun, time.January, 1, 0, 0, 0, 0, awal.Location())
		akhirTahun := time.Date(tahun, time.December, 31, 0, 0, 0, 0, awal.Location())

		mulai := awal
		if mulai.Before(mulaiTahun) {
			mulai = mulaiTahun
		}
		selesai := akhir
		if selesai.After(akhirTahun) {
			selesai = akhirTahun
		}

		n := HitungHariDenganLibur(mulai, selesai, metode, tambahan)
		if n > 0 {
			hasil[tahun] = n
		}
	}
	return hasil
}
