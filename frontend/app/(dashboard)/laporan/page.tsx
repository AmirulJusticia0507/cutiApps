'use client';

import { useCallback, useEffect, useState } from 'react';

import { LampiranButton } from '@/components/LampiranButton';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { api, type Cuti, type CutiList, type JenisCuti, type Pegawai, type RingkasanKuota } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatTanggal, formatWaktu, opdSingkatan, ROLE_ADMIN } from '@/lib/format';
import { confirmAction, notify } from '@/lib/notify';

export default function LaporanPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === ROLE_ADMIN;

  const [jenis, setJenis] = useState<JenisCuti[]>([]);
  const [pegawaiList, setPegawaiList] = useState<Pegawai[]>([]);
  const pegawaiWAaktif = pegawaiList.filter((pegawai) => pegawai.aktif && pegawai.nomor_wa);
  const [list, setList] = useState<CutiList | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 100;
  const [ringkasanKuota, setRingkasanKuota] = useState<RingkasanKuota | null>(null);
  const [kuotaLoading, setKuotaLoading] = useState(false);
  const [kuotaYear, setKuotaYear] = useState<number | null>(null);
  const [kuotaJenis, setKuotaJenis] = useState('CT');
  const [resetYear, setResetYear] = useState(new Date().getFullYear());
  const [resettingQuota, setResettingQuota] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetPegawaiIDs, setResetPegawaiIDs] = useState<number[]>([]);
  const [kuotaRefresh, setKuotaRefresh] = useState(0);
  const [selectedCuti, setSelectedCuti] = useState<Cuti | null>(null);

  const [tanggalAwal, setTanggalAwal] = useState('');
  const [tanggalAkhir, setTanggalAkhir] = useState('');
  const [fJenis, setFJenis] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fPegawai, setFPegawai] = useState('');

  function filteredParams(nextPage: number) {
    const params = new URLSearchParams({ limit: String(pageSize), page: String(nextPage) });
    if (tanggalAwal) params.set('tanggal_awal', tanggalAwal);
    if (tanggalAkhir) params.set('tanggal_akhir', tanggalAkhir);
    if (fJenis) params.set('jenis_cuti', fJenis);
    if (fStatus) params.set('status', fStatus);
    if (isAdmin && fPegawai) params.set('pegawai_id', fPegawai);
    return params;
  }

  async function fetchAllFilteredRows() {
    const first = await api<CutiList>(`/cuti?${filteredParams(1).toString()}`);
    const rows = [...first.data];
    const totalPages = Math.ceil(first.total / pageSize);
    for (let nextPage = 2; nextPage <= totalPages; nextPage++) {
      const result = await api<CutiList>(`/cuti?${filteredParams(nextPage).toString()}`);
      rows.push(...result.data);
    }
    return rows;
  }

  async function exportExcel() {
    setExporting(true);
    try {
      const rows = await fetchAllFilteredRows();
      const columns = ['Nomor WhatsApp', 'Nama', 'OPD', 'Jenis Cuti', 'Tanggal Awal', 'Tanggal Akhir', 'Hari', 'Status', 'Alasan'];
      const statusName: Record<number, string> = { 1: 'Pengajuan', 2: 'Disetujui', 3: 'Ditolak' };
      const escapeCell = (raw: unknown) => {
        let value = String(raw ?? '');
        if (/^[\s]*[=+\-@]/.test(value)) value = `'${value}`;
        return `"${value.replaceAll('"', '""')}"`;
      };
      const lines = [columns, ...rows.map((item) => [item.nomor_wa, item.nama_pegawai, item.opd?.nama, item.jenis_cuti?.nama, item.tanggal_awal, item.tanggal_akhir, item.jumlah_hari, statusName[item.status] ?? 'Tidak diketahui', item.alasan])];
      const content = `\uFEFF${lines.map((line) => line.map(escapeCell).join(',')).join('\r\n')}`;
      const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `laporan-cuti-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      await notify('success', 'Ekspor selesai', `${rows.length} baris laporan siap dibuka di Excel.`);
    } catch (error) {
      await notify('error', 'Ekspor gagal', error instanceof Error ? error.message : 'Gagal mengunduh laporan.');
    } finally { setExporting(false); }
  }

  async function printPdf() {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      await notify('warning', 'Jendela cetak diblokir', 'Izinkan pop-up untuk halaman ini lalu coba lagi.');
      return;
    }
    setExporting(true);
    try {
      const rows = await fetchAllFilteredRows();
      const statusName: Record<number, string> = { 1: 'Pengajuan', 2: 'Disetujui', 3: 'Ditolak' };
      const escapeHtml = (raw: unknown) => String(raw ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
      const tableRows = rows.map((item) => `<tr><td>${escapeHtml(item.nomor_wa)}</td><td>${escapeHtml(item.nama_pegawai)}</td><td>${escapeHtml(item.opd?.nama)}</td><td>${escapeHtml(item.jenis_cuti?.nama)}</td><td>${escapeHtml(formatTanggal(item.tanggal_awal))} – ${escapeHtml(formatTanggal(item.tanggal_akhir))}</td><td class="num">${item.jumlah_hari}</td><td>${escapeHtml(statusName[item.status] ?? 'Tidak diketahui')}</td></tr>`).join('');
      printWindow.document.open();
      printWindow.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Laporan Cuti</title><style>body{font:12px Arial,sans-serif;color:#172033;margin:24px}h1{font-size:20px;margin:0 0 6px}p{color:#526177;margin:0 0 16px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccd4df;padding:7px;text-align:left;vertical-align:top}th{background:#eef3f8;font-size:10px;text-transform:uppercase}.num{text-align:right}@page{size:A4 landscape;margin:12mm}thead{display:table-header-group}tr{break-inside:avoid}</style></head><body><h1>Laporan Cuti</h1><p>Ekspor ${new Date().toLocaleString('id-ID')} · ${rows.length} pengajuan</p><table><thead><tr><th>WhatsApp</th><th>Nama</th><th>OPD</th><th>Jenis Cuti</th><th>Tanggal</th><th>Hari</th><th>Status</th></tr></thead><tbody>${tableRows || '<tr><td colspan="7">Tidak ada data untuk filter ini.</td></tr>'}</tbody></table></body></html>`);
      printWindow.document.close();
      window.setTimeout(() => { printWindow.focus(); printWindow.print(); }, 250);
    } catch (error) {
      printWindow.close();
      await notify('error', 'Ekspor PDF gagal', error instanceof Error ? error.message : 'Gagal menyiapkan laporan cetak.');
    } finally { setExporting(false); }
  }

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
    const params = new URLSearchParams({ limit: String(pageSize), page: String(page) });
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
  }, [tanggalAwal, tanggalAkhir, fJenis, fStatus, fPegawai, isAdmin, page]);

  async function deleteCuti(cuti: Cuti) {
    if (cuti.status === 2) return;
    if (!(await confirmAction('Hapus pengajuan cuti?', `${cuti.nama_pegawai} · ${cuti.jenis_cuti?.nama ?? 'Cuti'} · ${formatTanggal(cuti.tanggal_awal)}`, 'Ya, hapus'))) return;
    try {
      await api(`/cuti/${cuti.id}`, { method: 'DELETE' });
      await notify('success', 'Pengajuan dihapus', 'Data pengajuan cuti berhasil dihapus.');
      setSelectedCuti(null);
      await load();
    } catch (error) {
      await notify('error', 'Gagal menghapus pengajuan', error instanceof Error ? error.message : 'Silakan coba lagi.');
    }
  }

  async function onLampiranDeleted(cutiId: number) {
    setSelectedCuti((current) => current?.id === cutiId ? { ...current, lampiran_url: null } : current);
    await load();
  }

  async function resetSelectedQuota() {
    if (resettingQuota || resetPegawaiIDs.length === 0) return;
    const selectedNames = pegawaiWAaktif.filter((pegawai) => resetPegawaiIDs.includes(pegawai.id)).map((pegawai) => pegawai.nama);
    const namaTerpilih = selectedNames.length <= 3 ? selectedNames.join(', ') : `${selectedNames.slice(0, 3).join(', ')} dan ${selectedNames.length - 3} lainnya`;
    const confirmed = await confirmAction(
      `Reset semua kuota cuti tahun ${resetYear}?`,
      `Transaksi pemakaian kuota semua jenis cuti tahun ${resetYear} akan dihapus dan saldo dipulihkan untuk ${namaTerpilih}. Data pengajuan cutinya tetap tersimpan.`,
      'Ya, reset kuota',
    );
    if (!confirmed) return;
    setResettingQuota(true);
    try {
      const result = await api<{ tahun: number; pegawai_diproses: number }>('/kuota/reset', {
        method: 'POST',
        body: { tahun: resetYear, pegawai_ids: resetPegawaiIDs },
      });
      await notify('success', 'Kuota berhasil direset', `${result.pegawai_diproses} pegawai diproses untuk tahun ${result.tahun}.`);
      setResetModalOpen(false);
      setResetPegawaiIDs([]);
      setKuotaRefresh((value) => value + 1);
      await load();
    } catch (error) {
      await notify('error', 'Reset kuota gagal', error instanceof Error ? error.message : 'Silakan coba lagi.');
    } finally {
      setResettingQuota(false);
    }
  }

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
    async function loadKuotaJenis() {
      setKuotaLoading(true);
      const params = new URLSearchParams({
        pegawai_id: String(selectedPegawaiId),
        jenis_cuti: kuotaJenis,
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

    loadKuotaJenis();
    return () => {
      active = false;
    };
  }, [selectedPegawaiId, kuotaYear, kuotaJenis, kuotaRefresh]);

  function reset() {
    setPage(1);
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
              onChange={(e) => { setPage(1); setTanggalAwal(e.target.value); }}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Sampai Tanggal
            <input
              type="date"
              value={tanggalAkhir}
              onChange={(e) => { setPage(1); setTanggalAkhir(e.target.value); }}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Jenis Cuti
            <select
              value={fJenis}
              onChange={(e) => { setPage(1); setFJenis(e.target.value); }}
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
              onChange={(e) => { setPage(1); setFStatus(e.target.value); }}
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
              onChange={(e) => { setPage(1); setFPegawai(e.target.value); }}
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <span className="text-sm text-slate-500">
            Total: <strong className="text-slate-800">{list?.total ?? 0}</strong> pengajuan
          </span>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void exportExcel()} disabled={exporting || loading} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50">{exporting ? 'Menyiapkan…' : 'Ekspor Excel (CSV)'}</button>
            <button type="button" onClick={() => void printPdf()} disabled={exporting || loading} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50">Cetak / PDF</button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1020px] text-sm">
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
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">Memuat…</td>
                </tr>
              ) : !list || list.data.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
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
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button onClick={() => setSelectedCuti(c)} className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-sky-400 hover:text-sky-700">Detail</button>
                        {isAdmin && c.status !== 2 && <button onClick={() => deleteCuti(c)} className="rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-50">Hapus</button>}
                        {isAdmin && c.status === 2 && <span className="self-center text-xs text-slate-400">Final</span>}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
          <span>
            {list?.total ? `Menampilkan ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, list.total)} dari ${list.total}` : 'Tidak ada pengajuan'}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || loading} className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-40">Sebelumnya</button>
            <span>Halaman {page} / {Math.max(1, Math.ceil((list?.total ?? 0) / pageSize))}</span>
            <button type="button" onClick={() => setPage((current) => current + 1)} disabled={loading || page * pageSize >= (list?.total ?? 0)} className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-40">Berikutnya</button>
          </div>
        </div>
      </div>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Rincian Kuota {jenis.find((item) => item.kode === kuotaJenis)?.nama ?? kuotaJenis}{kuotaYear ? ` ${kuotaYear}` : ''}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Saldo awal dan setiap pemotongan kuota saat pengajuan cuti disetujui.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-medium text-slate-600">
              Jenis cuti
              <select value={kuotaJenis} onChange={(event) => setKuotaJenis(event.target.value)} className="mt-1 block min-w-40 rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900">
                {jenis.filter((item) => item.potong_kuota).map((item) => <option key={item.id} value={item.kode}>{item.kode} · {item.nama}</option>)}
              </select>
            </label>
          {isAdmin && <>
            <label className="text-xs font-medium text-slate-600">
              Reset semua pegawai untuk tahun
              <input type="number" min={1900} max={9999} value={resetYear} onChange={(event) => setResetYear(Number(event.target.value))} className="mt-1 block w-28 rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900" />
            </label>
            <button type="button" onClick={() => setResetModalOpen(true)} disabled={resettingQuota || resetYear < 1900 || resetYear > 9999} className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50">
              Reset semua kuota
            </button>
          </>}
          </div>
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
                            : transaksi.jenis_transaksi === 'reset'
                              ? 'Reset kuota'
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
                        <td className={`px-4 py-3 font-medium ${transaksi.jenis_transaksi === 'saldo_awal' ? 'text-amber-700' : transaksi.jenis_transaksi === 'reset' ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {transaksi.jenis_transaksi === 'saldo_awal' ? 'Saldo terpakai awal: ' : transaksi.jenis_transaksi === 'reset' ? 'Dipulihkan: ' : ''}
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

      <Modal open={resetModalOpen} title={`Reset Kuota Cuti ${resetYear}`} onClose={() => setResetModalOpen(false)}>
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Pilih pegawai yang kuotanya akan direset. Semua transaksi pemakaian jenis cuti yang memotong kuota akan dihapus untuk tahun pilihan. Data pengajuan cuti tetap tersimpan.</p>
          <label className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={pegawaiWAaktif.length > 0 && resetPegawaiIDs.length === pegawaiWAaktif.length}
              onChange={(event) => setResetPegawaiIDs(event.target.checked ? pegawaiWAaktif.map((pegawai) => pegawai.id) : [])}
              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            Pilih semua pegawai aktif
          </label>
          <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {pegawaiWAaktif.map((pegawai) => (
              <label key={pegawai.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={resetPegawaiIDs.includes(pegawai.id)}
                  onChange={(event) => setResetPegawaiIDs((current) => event.target.checked ? [...current, pegawai.id] : current.filter((id) => id !== pegawai.id))}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-800">{pegawai.nama}</span>
                  <span className="block text-xs text-slate-500">{pegawai.nomor_wa}</span>
                </span>
              </label>
            ))}
            {pegawaiWAaktif.length === 0 && <p className="px-3 py-6 text-center text-sm text-slate-500">Tidak ada pegawai aktif dengan nomor WhatsApp.</p>}
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 pt-3">
            <span className="text-sm text-slate-500">{resetPegawaiIDs.length} pegawai dipilih</span>
            <button type="button" onClick={resetSelectedQuota} disabled={resettingQuota || resetPegawaiIDs.length === 0} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50">
              {resettingQuota ? 'Mereset…' : 'Reset kuota terpilih'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!selectedCuti} title="Detail Pengajuan Cuti" onClose={() => setSelectedCuti(null)}>
        {selectedCuti && <div className="space-y-4">
          <dl className="grid grid-cols-3 gap-y-3 text-sm">
            <dt className="text-slate-500">Pegawai</dt><dd className="col-span-2 font-medium text-slate-800">{selectedCuti.nama_pegawai} ({selectedCuti.nomor_wa})</dd>
            <dt className="text-slate-500">Jenis</dt><dd className="col-span-2 text-slate-700">{selectedCuti.jenis_cuti?.nama ?? '—'}</dd>
            <dt className="text-slate-500">Tanggal</dt><dd className="col-span-2 text-slate-700">{formatTanggal(selectedCuti.tanggal_awal)} – {formatTanggal(selectedCuti.tanggal_akhir)}</dd>
            <dt className="text-slate-500">Jumlah</dt><dd className="col-span-2 text-slate-700">{selectedCuti.jumlah_hari} hari</dd>
            <dt className="text-slate-500">Status</dt><dd className="col-span-2"><StatusBadge status={selectedCuti.status} /></dd>
            <dt className="text-slate-500">Alasan</dt><dd className="col-span-2 whitespace-pre-wrap text-slate-700">{selectedCuti.alasan || '—'}</dd>
          </dl>
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <span className="text-sm font-medium text-slate-600">Lampiran</span>
            <LampiranButton cutiId={selectedCuti.id} disabled={!selectedCuti.lampiran_url} canDelete={isAdmin && selectedCuti.status !== 2} onDeleted={() => onLampiranDeleted(selectedCuti.id)} />
          </div>
          {isAdmin && selectedCuti.status !== 2 && <div className="flex justify-end border-t border-slate-100 pt-3"><button onClick={() => deleteCuti(selectedCuti)} className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50">Hapus pengajuan</button></div>}
        </div>}
      </Modal>
    </div>
  );
}
