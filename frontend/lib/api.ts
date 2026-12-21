export type User = {
  id: number;
  nip?: string;
  nomor_wa: string;
  nama: string;
  role: number;
  opd_id: number;
  opd?: OPD;
  sisa_kuota_ct: number;
  biometrik_terdaftar?: boolean;
  aktif: boolean;
};

export type OPD = {
  id: number;
  kode: string;
  nama: string;
  lokasi_kantor_lat?: number | null;
  lokasi_kantor_lng?: number | null;
  radius_presensi_meter?: number;
};

export type JenisCuti = {
  id: number;
  kode: string;
  nama: string;
  kuota_tahunan: number;
  potong_kuota: boolean;
  metode_hitung: 'hari_kerja' | 'hari_kalender';
  wajib_lampiran: boolean;
};

export type HariLiburRecord = {
  id: number;
  tanggal: string;
  nama: string;
  jenis: 'Libur nasional' | 'Cuti bersama';
};

export type Pegawai = {
  id: number;
  nip?: string;
  nomor_wa: string;
  nama: string;
  opd_id: number;
  role: number;
  aktif: boolean;
  opd?: OPD;
  sisa_kuota_ct: number;
  biometrik_terdaftar?: boolean;
};

export type Presensi = {
  id: number;
  pegawai_id: number;
  nama_pegawai?: string;
  tanggal: string;
  masuk_pada: string | null;
  masuk_lat?: number | null;
  masuk_lng?: number | null;
  masuk_jarak_kantor_meter?: number | null;
  pulang_pada: string | null;
  pulang_lat?: number | null;
  pulang_lng?: number | null;
  pulang_jarak_kantor_meter?: number | null;
};

export type PresensiStatus = {
  biometrik_terdaftar: boolean;
  presensi_hari_ini: Presensi | null;
  lokasi_terkonfigurasi: boolean;
  radius_presensi_meter: number;
};

export type TantanganWajah = {
  id: string;
  aksi: 'daftar_wajah' | 'masuk' | 'pulang';
  urutan: ('kiri' | 'kanan' | 'atas' | 'bawah' | 'kedip')[];
  berlaku_detik: number;
};

export type AksiPassword = 'dibuat' | 'ubah_sendiri' | 'ubah_admin' | 'reset_admin';

export type PasswordHistory = {
  id: number;
  pegawai_id: number;
  changed_by: number | null;
  changed_by_nama: string;
  aksi: AksiPassword;
  created_at: string;
};

export type Cuti = {
  id: number;
  pegawai_id: number;
  nip?: string;
  nomor_wa: string;
  nama_pegawai: string;
  opd_id: number;
  opd?: OPD;
  jenis_cuti_id: number;
  jenis_cuti?: JenisCuti;
  tanggal_awal: string;
  tanggal_akhir: string;
  jumlah_hari: number;
  alasan: string;
  status: number;
  lampiran_url: string | null;
  catatan_verifikasi: string;
  created_at: string;
};

export type RingkasanCutiPerJenis = {
  jenis_cuti_id: number;
  kode_jenis_cuti: string;
  nama_jenis_cuti: string;
  kuota_tahunan: number;
  potong_kuota: boolean;
  total_pengajuan: number;
  menunggu_verifikasi: number;
  disetujui: number;
  ditolak: number;
  hari_disetujui: number;
};

export type Notifikasi = {
  id: number;
  cuti_id?: number;
  jenis: string;
  judul: string;
  pesan: string;
  dibaca_at: string | null;
  dibuat_at: string;
};

export type KalenderCuti = {
  id: number;
  pegawai_id: number;
  nama_pegawai: string;
  kode_jenis_cuti: string;
  nama_jenis_cuti: string;
  tanggal_awal: string;
  tanggal_akhir: string;
  jumlah_hari: number;
  status: number;
};

export type CutiList = {
  data: Cuti[];
  total: number;
  page: number;
  limit: number;
};

export type TransaksiKuota = {
  id: number;
  pegawai_id: number;
  nip?: string;
  nomor_wa: string;
  nama_pegawai: string;
  jenis_cuti_id: number;
  kode_jenis_cuti: string;
  nama_jenis_cuti: string;
  tahun: number;
  jenis_transaksi: 'saldo_awal' | 'pemakaian' | 'reset';
  perubahan_hari: number;
  keterangan: string;
  cuti_id?: number;
  tanggal_awal?: string;
  tanggal_akhir?: string;
  jumlah_hari_cuti?: number;
  alasan_cuti?: string;
  created_at: string;
};

export type RingkasanKuota = {
  tahun: number;
  kuota: number;
  terpakai: number;
  sisa: number;
  transaksi: TransaksiKuota[];
};

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080/api';

const TOKEN_KEY = 'cutiapps_token';
const USER_KEY = 'cutiapps_user';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): User | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function setSession(token: string, user: User) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function updateStoredUser(user: User) {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

type ApiOptions = Omit<RequestInit, 'body'> & { body?: unknown };
type ApiResponse<T> = { success: boolean; code: number; data: T; message?: string };

export async function api<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);

  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }

  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(`${API}${path}`, { ...options, headers, body });

  if (res.status === 401) {
    clearSession();
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      window.location.href = '/login';
    }
  }

  if (!res.ok) {
    let message = 'Terjadi kesalahan pada server';
    try {
      const data = await res.json();
      message = data.message ?? message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }

  if (res.status === 204) return undefined as T;
  const payload = (await res.json()) as ApiResponse<T>;
  return payload.data;
}

async function getLampiranBlob(id: number) {
  const token = getToken();
  const res = await fetch(`${API}/cuti/${id}/lampiran`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (res.status === 401) {
    clearSession();
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      window.location.href = '/login';
    }
  }
  if (!res.ok) {
    let message = 'Gagal memuat lampiran';
    try {
      const data = await res.json();
      message = data.message ?? message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  return res.blob();
}

export async function openLampiran(id: number) {
  const blob = await getLampiranBlob(id);
  const url = URL.createObjectURL(blob);
  const preview = window.open(url, '_blank', 'noopener');
  if (!preview) {
    URL.revokeObjectURL(url);
    throw new Error('Preview diblokir browser. Izinkan pop-up untuk aplikasi ini.');
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadLampiran(id: number) {
  const blob = await getLampiranBlob(id);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `lampiran-cuti-${id}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function printLampiran(id: number) {
  // Jendela dibuka sinkron pada klik agar tidak diblokir pop-up blocker.
  const printWindow = window.open('', '_blank');
  if (!printWindow) throw new Error('Cetak diblokir browser. Izinkan pop-up untuk aplikasi ini.');

  printWindow.document.title = `Lampiran Cuti ${id}`;
  printWindow.document.body.textContent = 'Memuat PDF untuk dicetak…';

  let blob: Blob;
  try {
    blob = await getLampiranBlob(id);
  } catch (error) {
    printWindow.close();
    throw error;
  }

  const url = URL.createObjectURL(blob);
  let triggered = false;

  const triggerPrint = () => {
    if (triggered) return;
    triggered = true;
    if (printWindow.closed) {
      URL.revokeObjectURL(url);
      return;
    }
    try {
      printWindow.focus();
      printWindow.print();
    } catch {
      // Sebagian browser memblokir print() programatik; pengguna tetap bisa menekan Ctrl+P.
    }
    // Jangan lepas URL saat dialog cetak masih memuat pratinjau PDF.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  printWindow.addEventListener('load', triggerPrint, { once: true });
  printWindow.location.href = url;
  // Cadangan bila event load tidak terpicu oleh penampil PDF internal.
  window.setTimeout(triggerPrint, 2_000);
}

export function apiUrl() {
  return API;
}
