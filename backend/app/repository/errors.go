package repository

import "errors"

var (
	ErrNotFound                    = errors.New("data tidak ditemukan")
	ErrKuotaTidakCukup             = errors.New("sisa kuota tidak mencukupi")
	ErrCutiBentrok                 = errors.New("terdapat cuti lain pada rentang tanggal yang sama")
	ErrPegawaiResetKuotaTidakValid = errors.New("pegawai reset kuota tidak valid")
)
