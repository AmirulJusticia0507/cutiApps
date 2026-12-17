'use client';

import { useCallback, useEffect, useState } from 'react';

import { LampiranButton } from '@/components/LampiranButton';
import { StatusBadge } from '@/components/StatusBadge';
import { api, type CutiList, type JenisCuti, type Pegawai, type RingkasanKuota } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatTanggal, formatWaktu, opdSingkatan, ROLE_ADMIN } from '@/lib/format';
import { notify } from '@/lib/notify';

export default function LaporanPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === ROLE_ADMIN;

  const [jenis, setJenis] = useState<JenisCuti[]>([]);
  const [pegawaiList, setPegawaiList] = useState<Pegawai[]>([]);
  const [list, setList] = useState<CutiList | null>(null);
  const [loading, setLoading] = useState(true);
  const [ringkasanKuota, setRingkasanKuota] = useState<RingkasanKuota | null>(null);
  const [kuotaLoading, setKuotaLoading] = useState(false);
  const [kuotaYear, setKuotaYear] = useState<number | null>(null);

  const [tanggalAwal, setTanggalAwal] = useState('');
  const [tanggalAkhir, setTanggalAkhir] = useState('');
  const [fJenis, setFJenis] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fPegawai, setFPegawai] = useState('');

  useEffect(() => {
    setKuotaYear(new Date().getFullYear());
  }, []);

  useEffect(() => {
    async function init() {
      const jc = await api<JenisCuti[]>('/jenis-cuti');
      setJenis(jc);
      if (isAdmin) setPegawaiList(await api<Pegawai[]>('/pegawai'));
    }
    if (user) init();
  }, [isAdmin, user]);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ limit: '200' });
    if (tanggalAwal) params.set('tanggal_awal', tanggalAwal);
    if (tanggalAkhir) params.set('tanggal_akhir', tanggalAkhir);
    if (fJenis) params.set('jenis_cuti', fJenis);
    if (fStatus) params.set('status', fStatus);
    if (isAdmin && fPegawai) params.set('pegawai_id', fPegawai);
    try {
      setList(await api<CutiList>(`/cuti?${params.toString()}`));
    } finally {
      setLoading(false);
    }
  }, [tanggalAwal, tanggalAkhir, fJenis, fStatus, fPegawai, isAdmin]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const selectedPegawai = isAdmin
    ? pegawaiList.find((p) => String(p.id) === fPegawai)
    : user;
  const selectedPegawaiId = selectedPegawai?.id;
  useEffect(() => {
    if (!selectedPegawaiId || !kuotaYear) {
      setRingkasanKuota(null);
      setKuotaLoading(false);
      return;
    }

    let active = true;
    async function loadCutiTahunan() {
      setKuotaLoading(true);
      const params = new URLSearchParams({
        pegawai_id: String(selectedPegawaiId),
        jenis_cuti: 'CT',
        tahun: String(kuotaYear),
      });
      try {
        const data = await api<RingkasanKuota>(`/kuota/transaksi?${params.toString()}`);
        if (active) setRingkasanKuota(data);
      } catch (err) {
        if (active) {
          notify('error', 'Gagal memuat rincian kuota', err instanceof Error ? err.message : 'Silakan coba lagi.');
        }
      } finally {
        if (active) setKuotaLoading(false);
      }
    }

    loadCutiTahunan();
    return () => {
      active = false;
    };
  }, [selectedPegawaiId, kuotaYear]);

  function reset() {
    setTanggalAwal('');
    setTanggalAkhir('');
    setFJenis('');
    setFStatus('');
    setFPegawai('');
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Laporan Cuti</h1>
        <p className="mt-1 text-sm text-slate-500">
          {isAdmin
            ? 'Rekap cuti pegawai pada OPD Anda dengan filter lengkap.'
            : 'Riwayat dan rekap cuti pribadi Anda.'}
        </p>
      </div>

      {/* Filter */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-sm font-medium text-slate-700">
            Dari Tanggal
            <input
              type="date"
              value={tanggalAwal}
              onChange={(e) => setTanggalAwal(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Sampai Tanggal
            <input
              type="date"
              value={tanggalAkhir}
              onChange={(e) => setTanggalAkhir(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Jenis Cuti
            <select
              value={fJenis}
              onChange={(e) => setFJenis(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500"
            >
              <option value="">Semua jenis</option>
              {jenis.map((j) => (
                <option key={j.id} value={j.kode}>
                  {j.nama}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-700">
            Status
            <select
              value={fStatus}
              onChange={(e) => setFStatus(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500"
            >
              <option value="">Semua status</option>
              <option value="1">Pengajuan</option>
              <option value="2">Disetujui</option>
              <option value="3">Ditolak</option>
            </select>
          </label>
          {isAdmin && (
            <label className="text-sm font-medium text-slate-700">
              Pegawai
              <select
                value={fPegawai}
                onChange={(e) => setFPegawai(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500"
              >
                <option value="">Semua pegawai</option>
                {pegawaiList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nama}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="mt-3 flex justify-end">
          <button
            onClick={reset}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Reset Filter
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <span className="text-sm text-slate-500">
            Total: <strong className="text-slate-800">{list?.total ?? 0}</strong> pengajuan
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Nomor WhatsApp</th>
                <th className="px-4 py-3">Nama</th>
                <th className="px-4 py-3">OPD</th>
                <th className="px-4 py-3">Jenis</th>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3">Hari</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Lampiran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">Memuat…</td>
                </tr>
              ) : !list || list.data.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada data cuti untuk filter ini.
                  </td>
                </tr>
              ) : (
                list.data.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{c.nomor_wa}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{c.nama_pegawai}</td>
                    <td className="px-4 py-3 text-slate-600" title={c.opd?.nama}>
                      {opdSingkatan(c.opd)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {c.jenis_cuti?.kode}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatTanggal(c.tanggal_awal)} – {formatTanggal(c.tanggal_akhir)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{c.jumlah_hari}</td>
                    <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                    <td className="px-4 py-3">
                      <LampiranButton
                        cutiId={c.id}
                        disabled={!c.lampiran_url}
                        canDelete={isAdmin && c.status !== 2}
                        onDeleted={load}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Rincian Pemakaian Cuti Tahunan{kuotaYear ? ` ${kuotaYear}` : ''}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Saldo awal dan setiap pemotongan kuota saat pengajuan cuti disetujui.
          </p>
        </div>

        {isAdmin && !fPegawai ? (
          <p className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-600">
            Pilih pegawai pada filter di atas untuk melihat saldo dan rincian pemakaiannya.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Kuota tahunan</p>
                <p className="mt-1 text-lg font-semibold text-slate-800">
                  {ringkasanKuota ? `${ringkasanKuota.kuota} hari` : '—'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Sudah terpakai</p>
                <p className="mt-1 text-lg font-semibold text-slate-800">
                  {ringkasanKuota ? `${ringkasanKuota.terpakai} hari` : '—'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Sisa kuota</p>
                <p className="mt-1 text-lg font-semibold text-emerald-700">
                  {ringkasanKuota ? `${ringkasanKuota.sisa} hari` : '—'}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[700px] text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Transaksi</th>
                    <th className="px-4 py-3">Tanggal / keterangan</th>
                    <th className="px-4 py-3">Perubahan kuota</th>
                    <th className="px-4 py-3">Dicatat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kuotaLoading ? (
                    <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-400">Memuat rincian…</td></tr>
                  ) : !ringkasanKuota || ringkasanKuota.transaksi.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                        Belum ada transaksi kuota pada {kuotaYear ?? 'tahun ini'}.
                      </td>
                    </tr>
                  ) : (
                    ringkasanKuota.transaksi.map((transaksi) => (
                      <tr key={transaksi.id}>
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {transaksi.jenis_transaksi === 'saldo_awal'
                            ? 'Saldo awal'
                            : `Pemakaian cuti${transaksi.cuti_id ? ` #${transaksi.cuti_id}` : ''}`}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {transaksi.tanggal_awal && transaksi.tanggal_akhir ? (
                            <>
                              <div>
                                {formatTanggal(transaksi.tanggal_awal)} – {formatTanggal(transaksi.tanggal_akhir)}
                              </div>
                              {transaksi.alasan_cuti && (
                                <div className="mt-1 text-xs text-slate-500">{transaksi.alasan_cuti}</div>
                              )}
                            </>
                          ) : transaksi.keterangan}
                        </td>
                        <td className={`px-4 py-3 font-medium ${transaksi.jenis_transaksi === 'saldo_awal' ? 'text-amber-700' : 'text-rose-700'}`}>
                          {transaksi.jenis_transaksi === 'saldo_awal' ? 'Saldo terpakai awal: ' : ''}
                          {Math.abs(transaksi.perubahan_hari)} hari
                        </td>
                        <td className="px-4 py-3 text-slate-500">{formatWaktu(transaksi.created_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
