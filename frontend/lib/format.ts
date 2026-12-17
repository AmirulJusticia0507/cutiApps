import { hariLiburPada } from './hari-libur';

export const ROLE_ADMIN = 1;
export const ROLE_PEGAWAI = 2;

export const STATUS_LABEL: Record<number, string> = {
  1: 'Pengajuan',
  2: 'Disetujui',
  3: 'Ditolak',
};

export const STATUS_CLASS: Record<number, string> = {
  1: 'bg-amber-100 text-amber-700 ring-1 ring-amber-200',
  2: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200',
  3: 'bg-rose-100 text-rose-700 ring-1 ring-rose-200',
};

export const AKSI_PASSWORD_LABEL: Record<string, string> = {
  dibuat: 'Akun dibuat',
  ubah_sendiri: 'Diubah sendiri',
  ubah_admin: 'Diubah admin',
  reset_admin: 'Direset admin',
};

export function roleLabel(role: number) {
  return role === ROLE_ADMIN ? 'Admin Kepegawaian' : 'Pegawai';
}

/** Singkatan nama OPD berdasarkan kode. */
export const OPD_SINGKATAN: Record<string, string> = {
  '145': 'Diskominfosan',
  '147': 'Dinkes',
  '164': 'Disdikpora',
  '159': 'Damkar',
};

const OPD_NAMA_AWAL: Record<string, string> = {
  '145': 'Dinas Komunikasi Informatika dan Persandian',
  '147': 'Dinas Kesehatan',
  '164': 'Dinas Pendidikan Pemuda dan Olahraga',
  '159': 'Dinas Pemadam Kebakaran dan Penyelamatan',
};

export function opdSingkatan(opd?: { kode: string; nama: string } | null) {
  if (!opd) return '-';
  if (OPD_NAMA_AWAL[opd.kode] && opd.nama !== OPD_NAMA_AWAL[opd.kode]) return opd.nama;
  return OPD_SINGKATAN[opd.kode] ?? opd.nama;
}

/** Format tampilan: "Diskominfosan (Dinas Komunikasi Informatika dan Persandian)". */
export function opdLabel(opd?: { kode: string; nama: string } | null) {
  if (!opd) return '-';
  if (OPD_NAMA_AWAL[opd.kode] && opd.nama !== OPD_NAMA_AWAL[opd.kode]) return opd.nama;
  const singkatan = OPD_SINGKATAN[opd.kode];
  return singkatan ? `${singkatan} (${opd.nama})` : opd.nama;
}

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function formatTanggal(value?: string | null) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Format tanggal + jam: "10 Des 2026, 10.45". */
export function formatWaktu(value?: string | null) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTanggalPanjang(value?: string | null) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${HARI[d.getDay()]}, ${d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })}`;
}

/**
 * Menghitung jumlah hari cuti sesuai metode jenis cuti.
 * - hari_kerja: hanya Senin–Jumat
 * - hari_kalender: seluruh hari (termasuk Sabtu/Minggu)
 */
export function hitungHari(awal: string, akhir: string, metode: string): number {
  if (!awal || !akhir) return 0;
  const start = new Date(`${awal}T00:00:00`);
  const end = new Date(`${akhir}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  if (end < start) return 0;

  let total = 0;
  const cursor = new Date(start);
  while (cursor <= end) {
    const day = cursor.getDay();
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
    if (metode !== 'hari_kerja' || (day !== 0 && day !== 6 && !hariLiburPada(key))) total += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return total;
}

export function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}
