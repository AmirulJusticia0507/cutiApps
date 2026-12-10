package service

// SisaKuota menghitung sisa kuota cuti (kuota - terpakai).
// Hasil tidak pernah negatif agar aman ditampilkan ke pengguna.
func SisaKuota(kuota, terpakai int) int {
	if terpakai < 0 {
		terpakai = 0
	}
	sisa := kuota - terpakai
	if sisa < 0 {
		return 0
	}
	return sisa
}

// KuotaCukup memastikan sisa kuota mencukupi jumlah hari yang diminta.
// Nilai sisa < 0 menandakan jenis cuti tidak memotong kuota (tak terbatas).
func KuotaCukup(sisa, diminta int) bool {
	if sisa < 0 {
		return true
	}
	return diminta > 0 && diminta <= sisa
}
