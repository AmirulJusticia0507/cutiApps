'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { StatusBadge } from '@/components/StatusBadge';
import { api, type CutiList, type RingkasanCutiPerJenis, type User } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatTanggal, ROLE_ADMIN } from '@/lib/format';
import { notify } from '@/lib/notify';

export default function DashboardPage() {
  const { user, refresh } = useAuth();
  const [stats, setStats] = useState({ total: 0, disetujui: 0, ditolak: 0, pengajuan: 0 });
  const [recent, setRecent] = useState<CutiList | null>(null);
  const [byLeaveType, setByLeaveType] = useState<RingkasanCutiPerJenis[]>([]);
  const [me, setMe] = useState<User | null>(user);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const [all, approved, rejected, pending, latest, leaveTypes] = await Promise.all([
        api<CutiList>('/cuti?limit=1'),
        api<CutiList>('/cuti?status=2&limit=1'),
        api<CutiList>('/cuti?status=3&limit=1'),
        api<CutiList>('/cuti?status=1&limit=1'),
        api<CutiList>('/cuti?limit=5'),
        api<RingkasanCutiPerJenis[]>('/dashboard/ringkasan-cuti'),
      ]);
      setStats({
        total: all.total,
        disetujui: approved.total,
        ditolak: rejected.total,
        pengajuan: pending.total,
      });
      setRecent(latest);
      setByLeaveType(leaveTypes);
      const fresh = await refresh();
      if (fresh) setMe(fresh);
      setLoading(false);
    }
    load().catch((err) => {
      setLoading(false);
      notify('error', 'Gagal memuat dashboard', err instanceof Error ? err.message : 'Silakan muat ulang halaman.');
    });
  }, [refresh]);

  const isAdmin = me?.role === ROLE_ADMIN;

  const cards = [
    { label: 'Sisa Kuota CT', value: `${me?.sisa_kuota_ct ?? 0} hari`, accent: 'text-sky-600', icon: '🏖️' },
    { label: 'Total Pengajuan', value: stats.total, accent: 'text-slate-800', icon: '📝' },
    { label: 'Menunggu Verifikasi', value: stats.pengajuan, accent: 'text-amber-600', icon: '⏳' },
    { label: 'Disetujui', value: stats.disetujui, accent: 'text-emerald-600', icon: '✅' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">
          Selamat datang, {me?.nama}. {isAdmin ? 'Anda masuk sebagai Admin Kepegawaian.' : 'Kelola cuti Anda di sini.'}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-500">{c.label}</span>
              <span>{c.icon}</span>
            </div>
            <p className={`mt-3 text-2xl font-bold ${c.accent}`}>
              {loading ? '…' : c.value}
            </p>
          </div>
        ))}
      </div>

      <section>
        <div className="mb-3">
          <h2 className="font-semibold text-slate-900">Pengajuan menurut jenis cuti</h2>
          <p className="mt-1 text-sm text-slate-500">{isAdmin ? 'Ringkasan seluruh pegawai di OPD Anda.' : 'Ringkasan pengajuan cuti Anda.'}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {loading ? (
            <p className="text-sm text-slate-400">Memuat jumlah pengajuan…</p>
          ) : byLeaveType.map((item) => (
            <article key={item.jenis_cuti_id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-medium text-slate-800">{item.nama_jenis_cuti}</h3>
                <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">{item.kode_jenis_cuti}</span>
              </div>
              <p className="mt-3 text-2xl font-semibold tabular-nums text-slate-900">
                {item.total_pengajuan} <span className="text-sm font-normal text-slate-500">pengajuan</span>
              </p>
              <p className="mt-1 text-sm font-medium text-sky-700">
                {item.potong_kuota
                  ? item.kuota_tahunan > 0
                    ? `Kuota ${item.kuota_tahunan} hari per pegawai/tahun`
                    : 'Kuota belum ditentukan'
                  : 'Tidak memotong kuota'}
              </p>
              <p className="mt-1 text-sm text-slate-500">{item.hari_disetujui} hari cuti disetujui</p>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>Menunggu {item.menunggu_verifikasi}</span>
                <span>Disetujui {item.disetujui}</span>
                <span>Ditolak {item.ditolak}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-slate-800">Pengajuan Terbaru</h2>
            <Link href="/laporan" className="text-sm font-medium text-sky-600 hover:underline">
              Lihat laporan →
            </Link>
          </div>

          {loading ? (
            <p className="text-sm text-slate-400">Memuat…</p>
          ) : !recent || recent.data.length === 0 ? (
            <p className="text-sm text-slate-400">Belum ada pengajuan.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recent.data.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">
                      {isAdmin ? `${c.nama_pegawai} — ` : ''}
                      {c.jenis_cuti?.nama}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatTanggal(c.tanggal_awal)} – {formatTanggal(c.tanggal_akhir)} · {c.jumlah_hari} hari
                    </p>
                  </div>
                  <StatusBadge status={c.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-800">Aksi Cepat</h2>
          <div className="mt-4 space-y-2">
            <Link
              href="/pengajuan"
              className="block rounded-lg bg-sky-600 px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-sky-700"
            >
              + Ajukan Cuti
            </Link>
            {isAdmin && (
              <Link
                href="/verifikasi"
                className="block rounded-lg border border-slate-300 px-4 py-2.5 text-center text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Verifikasi Pengajuan
              </Link>
            )}
            <Link
              href="/laporan"
              className="block rounded-lg border border-slate-300 px-4 py-2.5 text-center text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Lihat Laporan
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
