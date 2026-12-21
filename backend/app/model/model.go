package model

// Role pengguna.
const (
	RoleAdmin   = 1 // Admin Kepegawaian
	RolePegawai = 2 // Pegawai
)

// Status pengajuan cuti.
const (
	StatusPengajuan = 1 // Pengajuan
	StatusDisetujui = 2 // Disetujui (final)
	StatusDitolak   = 3 // Ditolak
)

// Metode perhitungan hari.
const (
	HitungHariKerja    = "hari_kerja"
	HitungHariKalender = "hari_kalender"
)

type OPD struct {
	ID                  int      `json:"id"`
	Kode                string   `json:"kode"`
	Nama                string   `json:"nama"`
	LokasiKantorLat     *float64 `json:"lokasi_kantor_lat"`
	LokasiKantorLng     *float64 `json:"lokasi_kantor_lng"`
	RadiusPresensiMeter int      `json:"radius_presensi_meter"`
}

type JenisCuti struct {
	ID            int    `json:"id"`
	Kode          string `json:"kode"`
	Nama          string `json:"nama"`
	KuotaTahunan  int    `json:"kuota_tahunan"`
	PotongKuota   bool   `json:"potong_kuota"`
	MetodeHitung  string `json:"metode_hitung"`
	WajibLampiran bool   `json:"wajib_lampiran"`
}

type HariLibur struct {
	ID      int    `json:"id"`
	Tanggal string `json:"tanggal"`
	Nama    string `json:"nama"`
	Jenis   string `json:"jenis"`
}

type Pegawai struct {
	ID                 int    `json:"id"`
	NIP                string `json:"nip,omitempty"`
	NomorWA            string `json:"nomor_wa"`
	Nama               string `json:"nama"`
	OPDID              int    `json:"opd_id"`
	Role               int    `json:"role"`
	PasswordHash       string `json:"-"`
	Aktif              bool   `json:"aktif"`
	OPD                *OPD   `json:"opd,omitempty"`
	SisaKuotaCT        int    `json:"sisa_kuota_ct"`
	BiometrikTerdaftar bool   `json:"biometrik_terdaftar"`
	CreatedAt          string `json:"created_at,omitempty"`
	UpdatedAt          string `json:"updated_at,omitempty"`
}

type Presensi struct {
	ID               int64    `json:"id"`
	PegawaiID        int      `json:"pegawai_id"`
	NamaPegawai      string   `json:"nama_pegawai,omitempty"`
	Tanggal          string   `json:"tanggal"`
	MasukPada        *string  `json:"masuk_pada"`
	MasukLat         *float64 `json:"masuk_lat,omitempty"`
	MasukLng         *float64 `json:"masuk_lng,omitempty"`
	MasukJarakMeter  *float64 `json:"masuk_jarak_kantor_meter,omitempty"`
	PulangPada       *string  `json:"pulang_pada"`
	PulangLat        *float64 `json:"pulang_lat,omitempty"`
	PulangLng        *float64 `json:"pulang_lng,omitempty"`
	PulangJarakMeter *float64 `json:"pulang_jarak_kantor_meter,omitempty"`
}

type PasswordHistory struct {
	ID            int    `json:"id"`
	PegawaiID     int    `json:"pegawai_id"`
	ChangedBy     *int   `json:"changed_by"`
	ChangedByNama string `json:"changed_by_nama"`
	Aksi          string `json:"aksi"`
	CreatedAt     string `json:"created_at"`
}

type Cuti struct {
	ID                int        `json:"id"`
	PegawaiID         int        `json:"pegawai_id"`
	NIP               string     `json:"nip,omitempty"`
	NomorWA           string     `json:"nomor_wa"`
	NamaPegawai       string     `json:"nama_pegawai"`
	OPDID             int        `json:"opd_id"`
	OPD               *OPD       `json:"opd"`
	JenisCutiID       int        `json:"jenis_cuti_id"`
	JenisCuti         *JenisCuti `json:"jenis_cuti"`
	TanggalAwal       string     `json:"tanggal_awal"`
	TanggalAkhir      string     `json:"tanggal_akhir"`
	JumlahHari        int        `json:"jumlah_hari"`
	Alasan            string     `json:"alasan"`
	Status            int        `json:"status"`
	LampiranPath      string     `json:"-"`
	LampiranURL       *string    `json:"lampiran_url"`
	CatatanVerifikasi string     `json:"catatan_verifikasi"`
	VerifiedBy        *int       `json:"verified_by"`
	VerifiedByNama    string     `json:"verified_by_nama,omitempty"`
	VerifiedAt        *string    `json:"verified_at"`
	CreatedAt         string     `json:"created_at"`
}

type RingkasanCutiPerJenis struct {
	JenisCutiID        int    `json:"jenis_cuti_id"`
	KodeJenisCuti      string `json:"kode_jenis_cuti"`
	NamaJenisCuti      string `json:"nama_jenis_cuti"`
	KuotaTahunan       int    `json:"kuota_tahunan"`
	PotongKuota        bool   `json:"potong_kuota"`
	TotalPengajuan     int    `json:"total_pengajuan"`
	MenungguVerifikasi int    `json:"menunggu_verifikasi"`
	Disetujui          int    `json:"disetujui"`
	Ditolak            int    `json:"ditolak"`
	HariDisetujui      int    `json:"hari_disetujui"`
}

type Notifikasi struct {
	ID       int64   `json:"id"`
	CutiID   *int    `json:"cuti_id,omitempty"`
	Jenis    string  `json:"jenis"`
	Judul    string  `json:"judul"`
	Pesan    string  `json:"pesan"`
	DibacaAt *string `json:"dibaca_at"`
	DibuatAt string  `json:"dibuat_at"`
}

type KalenderCuti struct {
	ID           int    `json:"id"`
	PegawaiID    int    `json:"pegawai_id"`
	NamaPegawai  string `json:"nama_pegawai"`
	KodeJenis    string `json:"kode_jenis_cuti"`
	NamaJenis    string `json:"nama_jenis_cuti"`
	TanggalAwal  string `json:"tanggal_awal"`
	TanggalAkhir string `json:"tanggal_akhir"`
	JumlahHari   int    `json:"jumlah_hari"`
	Status       int    `json:"status"`
}

type TransaksiKuota struct {
	ID             int64   `json:"id"`
	PegawaiID      int     `json:"pegawai_id"`
	NIP            string  `json:"nip,omitempty"`
	NomorWA        string  `json:"nomor_wa"`
	NamaPegawai    string  `json:"nama_pegawai"`
	JenisCutiID    int     `json:"jenis_cuti_id"`
	KodeJenisCuti  string  `json:"kode_jenis_cuti"`
	NamaJenisCuti  string  `json:"nama_jenis_cuti"`
	Tahun          int     `json:"tahun"`
	JenisTransaksi string  `json:"jenis_transaksi"`
	PerubahanHari  int     `json:"perubahan_hari"`
	Keterangan     string  `json:"keterangan"`
	CutiID         *int    `json:"cuti_id,omitempty"`
	TanggalAwal    *string `json:"tanggal_awal,omitempty"`
	TanggalAkhir   *string `json:"tanggal_akhir,omitempty"`
	JumlahHariCuti *int    `json:"jumlah_hari_cuti,omitempty"`
	AlasanCuti     string  `json:"alasan_cuti,omitempty"`
	CreatedAt      string  `json:"created_at"`
}

type RingkasanKuota struct {
	Tahun     int              `json:"tahun"`
	Kuota     int              `json:"kuota"`
	Terpakai  int              `json:"terpakai"`
	Sisa      int              `json:"sisa"`
	Transaksi []TransaksiKuota `json:"transaksi"`
}
