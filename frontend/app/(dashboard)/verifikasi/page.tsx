'use client';

import { useCallback, useEffect, useState } from 'react';

import { LampiranButton } from '@/components/LampiranButton';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { api, type Cuti, type CutiList, type JenisCuti, type Pegawai } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { notify } from '@/lib/notify';
import { formatTanggal, opdLabel, ROLE_ADMIN, STATUS_LABEL } from '@/lib/format';

export default function VerifikasiPage() {
  const { user, refresh } = useAuth();
  const isAdmin = user?.role === ROLE_ADMIN;

  const [jenis, setJenis] = useState<JenisCuti[]>([]);
  const [pegawaiList, setPegawaiList] = useState<Pegawai[]>([]);
  const [list, setList] = useState<CutiList | null>(null);
  const [loading, setLoading] = useState(true);

  const [fPegawai, setFPegawai] = useState('');
  const [fJenis, setFJenis] = useState('');
  const [fStatus, setFStatus] = useState('1');

  const [selected, setSelected] = useState<Cuti | null>(null);
  const [catatan, setCatatan] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function init() {
      const [jc, p] = await Promise.all([
        api<JenisCuti[]>('/jenis-cuti'),
        api<Pegawai[]>('/pegawai'),
      ]);
      setJenis(jc);
      setPegawaiList(p);
    }
    if (isAdmin) init();
  }, [isAdmin]);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ limit: '100' });
    if (fPegawai) params.set('pegawai_id', fPegawai);
    if (fJenis) params.set('jenis_cuti', fJenis);
    if (fStatus) params.set('status', fStatus);
    try {
      setList(await api<CutiList>(`/cuti?${params.toString()}`));
    } finally {
      setLoading(false);
    }
  }, [fPegawai, fJenis, fStatus]);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  async function verifikasi(status: 2 | 3) {
    if (!selected) return;
    setSubmitting(true);
    try {
      await api(`/cuti/${selected.id}/verifikasi`, {
        method: 'PATCH',
        body: { status, catatan },
      });
      await notify('success', status === 2 ? 'Pengajuan disetujui' : 'Pengajuan ditolak', status === 2 ? 'Kuota cuti telah dikurangi.' : 'Pengajuan telah ditolak.');
      setSelected(null);
      setCatatan('');
      await Promise.all([load(), refresh()]);
    } catch (err) {
      notify('error', 'Gagal memproses verifikasi', err instanceof Error ? err.message : 'Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  }

  async function onLampiranDeleted(cutiId: number) {
    setSelected((current) => current?.id === cutiId ? { ...current, lampiran_url: null } : current);
    await load();
  }

  if (!isAdmin) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-700">
        Halaman verifikasi hanya dapat diakses oleh Admin Kepegawaian.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Verifikasi Cuti</h1>
        <p className="mt-1 text-sm text-slate-500">
          Tinjau pengajuan cuti pegawai di OPD Anda, lalu setujui atau tolak.
        </p>
      </div>

      {/* Filter */}
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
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
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Pegawai</th>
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
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">Memuat…</td>
                </tr>
              ) : !list || list.data.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada pengajuan yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                list.data.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{c.nama_pegawai}</div>
                      <div className="text-xs text-slate-500">{c.nomor_wa}</div>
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
                        canDelete={c.status !== 2}
                        onDeleted={() => onLampiranDeleted(c.id)}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => {
                          setSelected(c);
                          setCatatan(c.catatan_verifikasi ?? '');
                        }}
                        className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-600 hover:border-sky-400 hover:text-sky-600"
                      >
                        {c.status === 1 ? 'Tinjau' : 'Detail'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={!!selected}
        title={selected ? `Pengajuan ${STATUS_LABEL[selected.status]}` : ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4">

            <dl className="grid grid-cols-3 gap-y-2 text-sm">
              <dt className="text-slate-500">Pegawai</dt>
              <dd className="col-span-2 font-medium text-slate-800">
                {selected.nama_pegawai} ({selected.nomor_wa})
              </dd>
              <dt className="text-slate-500">OPD</dt>
              <dd className="col-span-2 text-slate-700">{opdLabel(selected.opd)}</dd>
              <dt className="text-slate-500">Jenis</dt>
              <dd className="col-span-2 text-slate-700">
                {selected.jenis_cuti?.nama} ({selected.jenis_cuti?.kode})
              </dd>
              <dt className="text-slate-500">Tanggal</dt>
              <dd className="col-span-2 text-slate-700">
                {formatTanggal(selected.tanggal_awal)} – {formatTanggal(selected.tanggal_akhir)}
              </dd>
              <dt className="text-slate-500">Jumlah</dt>
              <dd className="col-span-2 text-slate-700">{selected.jumlah_hari} hari</dd>
              <dt className="text-slate-500">Alasan</dt>
              <dd className="col-span-2 text-slate-700">{selected.alasan || '-'}</dd>
              <dt className="text-slate-500">Status</dt>
              <dd className="col-span-2"><StatusBadge status={selected.status} /></dd>
            </dl>

            <div className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-sm text-slate-600">Lampiran:</span>
              <LampiranButton
                cutiId={selected.id}
                disabled={!selected.lampiran_url}
                canDelete={selected.status !== 2}
                onDeleted={() => onLampiranDeleted(selected.id)}
              />
              {!selected.lampiran_url && (
                <span className="text-xs text-slate-400">Tidak ada lampiran</span>
              )}
            </div>

            {selected.status === 1 ? (
              <>
                <label className="block text-sm font-medium text-slate-700">
                  Catatan (opsional)
                  <textarea
                    value={catatan}
                    onChange={(e) => setCatatan(e.target.value)}
                    rows={2}
                    placeholder="Catatan verifikasi…"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => verifikasi(3)}
                    disabled={submitting}
                    className="rounded-lg border border-rose-300 px-4 py-2 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-60"
                  >
                    Tolak
                  </button>
                  <button
                    onClick={() => verifikasi(2)}
                    disabled={submitting}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {submitting ? 'Memproses…' : 'Setujui'}
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
                {selected.catatan_verifikasi ? `Catatan: ${selected.catatan_verifikasi}` : 'Sudah diproses.'}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
