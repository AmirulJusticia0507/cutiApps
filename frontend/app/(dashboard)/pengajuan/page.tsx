'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { LampiranButton } from '@/components/LampiranButton';
import { CalendarDatePicker } from '@/components/CalendarDatePicker';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { api, type Cuti, type CutiList, type HariLiburRecord, type JenisCuti, type Pegawai, type RingkasanKuota } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatTanggal, hitungHari, opdLabel, ROLE_ADMIN, STATUS_LABEL, todayISO } from '@/lib/format';
import { confirmAction, notify } from '@/lib/notify';
import { setHariLiburTambahan } from '@/lib/hari-libur';

type FormState = {
  pegawai_id: string;
  jenis_cuti_id: string;
  tanggal_awal: string;
  tanggal_akhir: string;
  alasan: string;
  lampiran: File | null;
};

const emptyForm: FormState = {
  pegawai_id: '',
  jenis_cuti_id: '',
  tanggal_awal: todayISO(),
  tanggal_akhir: todayISO(),
  alasan: '',
  lampiran: null,
};

export default function PengajuanPage() {
  const { user, refresh } = useAuth();
  const isAdmin = user?.role === ROLE_ADMIN;

  const [jenis, setJenis] = useState<JenisCuti[]>([]);
  const [pegawaiList, setPegawaiList] = useState<Pegawai[]>([]);
  const [list, setList] = useState<CutiList | null>(null);
  const [loading, setLoading] = useState(true);
  const [holidayRevision, setHolidayRevision] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const [form, setForm] = useState<FormState>(emptyForm);
  const [editing, setEditing] = useState<Cuti | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [sisaKuota, setSisaKuota] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const notifiedConflictID = useRef<number | null>(null);

  const loadList = useCallback(async () => {
    const res = await api<CutiList>(`/cuti?limit=${pageSize}&page=${page}`);
    setList(res);
  }, [page]);

  useEffect(() => {
    async function init() {
      setLoading(true);
      try {
        const [jc, l] = await Promise.all([
          api<JenisCuti[]>('/jenis-cuti'),
          api<CutiList>(`/cuti?limit=${pageSize}&page=${page}`),
        ]);
        setJenis(jc);
        setList(l);
        if (isAdmin) {
          const p = await api<Pegawai[]>('/pegawai');
          setPegawaiList(p);
        }
      } finally {
        setLoading(false);
      }
    }
    if (user) init();
  }, [isAdmin, user, page]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    api<HariLiburRecord[]>('/hari-libur').then((items) => {
      if (!active) return;
      setHariLiburTambahan(items);
      setHolidayRevision((revision) => revision + 1);
    }).catch(() => { /* Kalender bawaan tetap digunakan saat layanan kalender belum tersedia. */ });
    return () => { active = false; };
  }, [user?.opd_id]);

  const selectedJenis = useMemo(
    () => jenis.find((j) => String(j.id) === form.jenis_cuti_id),
    [jenis, form.jenis_cuti_id],
  );

  const jumlahHari = useMemo(
    () => hitungHari(form.tanggal_awal, form.tanggal_akhir, selectedJenis?.metode_hitung ?? 'hari_kerja'),
    [form.tanggal_awal, form.tanggal_akhir, selectedJenis, holidayRevision],
  );

  const targetPegawaiID = isAdmin ? form.pegawai_id : user ? String(user.id) : '';

  useEffect(() => {
    if (!selectedJenis) {
      setSisaKuota(null);
      return;
    }
    if (!selectedJenis.potong_kuota) {
      setSisaKuota(-1);
      return;
    }
    if (!targetPegawaiID) {
      setSisaKuota(null);
      return;
    }
    if (!form.tanggal_awal) {
      setSisaKuota(null);
      return;
    }

    let cancelled = false;
    setSisaKuota(null);
    const query = new URLSearchParams({
      jenis_cuti: selectedJenis.kode,
      tahun: form.tanggal_awal.slice(0, 4),
    });
    if (isAdmin) query.set('pegawai_id', targetPegawaiID);
    api<RingkasanKuota>(`/kuota/transaksi?${query.toString()}`)
      .then((summary) => {
        if (!cancelled) setSisaKuota(summary.sisa);
      })
      .catch((err) => {
        if (!cancelled) notify('error', 'Gagal memuat kuota', err instanceof Error ? err.message : 'Silakan coba lagi.');
      });
    return () => {
      cancelled = true;
    };
  }, [selectedJenis, targetPegawaiID, isAdmin, form.tanggal_awal]);

  const kuotaTidakCukup =
    selectedJenis?.potong_kuota && sisaKuota !== null && sisaKuota >= 0 && jumlahHari > sisaKuota;

  // Peringatan dini bentrok tanggal. Backend tetap menjadi validator utama
  // karena daftar di halaman ini hanya memuat sebagian data terbaru.
  const bentrok = useMemo(() => {
    if (!list || !targetPegawaiID || !form.tanggal_awal || !form.tanggal_akhir) return null;
    const pegawaiID = Number(targetPegawaiID);
    return (
      list.data.find(
        (c) =>
          c.pegawai_id === pegawaiID &&
          c.status !== 3 &&
          c.id !== editing?.id &&
          c.tanggal_awal <= form.tanggal_akhir &&
          c.tanggal_akhir >= form.tanggal_awal,
      ) ?? null
    );
  }, [list, targetPegawaiID, form.tanggal_awal, form.tanggal_akhir, editing?.id]);

  useEffect(() => {
    if (!bentrok || !formOpen) {
      notifiedConflictID.current = null;
      return;
    }
    if (notifiedConflictID.current === bentrok.id) return;
    notifiedConflictID.current = bentrok.id;
    notify(
      'warning',
      'Tanggal cuti bentrok',
      `Sudah ada pengajuan ${bentrok.jenis_cuti?.nama ?? 'cuti'} dari ${formatTanggal(bentrok.tanggal_awal)} sampai ${formatTanggal(bentrok.tanggal_akhir)} (${STATUS_LABEL[bentrok.status] ?? 'status tidak diketahui'}). Pilih tanggal lain.`,
    );
  }, [bentrok, formOpen]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  }

  function openEdit(c: Cuti) {
    setEditing(c);
    setForm({
      pegawai_id: String(c.pegawai_id),
      jenis_cuti_id: String(c.jenis_cuti_id),
      tanggal_awal: c.tanggal_awal,
      tanggal_akhir: c.tanggal_akhir,
      alasan: c.alasan,
      lampiran: null,
    });
    setFormOpen(true);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (jumlahHari <= 0) {
      notify('error', 'Rentang tanggal tidak valid', 'Tanggal akhir tidak boleh sebelum tanggal awal.');
      return;
    }
    if (selectedJenis?.wajib_lampiran && !form.lampiran && !editing?.lampiran_url) {
      notify('error', 'Lampiran wajib', `Lampiran PDF wajib untuk ${selectedJenis.nama}.`);
      return;
    }
    if (selectedJenis?.potong_kuota && sisaKuota === null) {
      notify('warning', 'Kuota belum tersedia', 'Tunggu sampai informasi sisa kuota berhasil dimuat.');
      return;
    }
    if (kuotaTidakCukup) {
      notify('error', `${selectedJenis?.nama ?? 'Kuota cuti'} tidak mencukupi`, `Sisa kuota ${sisaKuota} hari, sedangkan pengajuan ini ${jumlahHari} hari. Kuota tahunan: ${selectedJenis?.kuota_tahunan ?? 0} hari.`);
      return;
    }
    if (bentrok) {
      notify(
        'error',
        'Tanggal cuti bentrok',
        `Tanggal bentrok dengan pengajuan ${bentrok.jenis_cuti?.nama ?? 'cuti'} ` +
          `(${formatTanggal(bentrok.tanggal_awal)} – ${formatTanggal(bentrok.tanggal_akhir)}).`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      if (isAdmin && form.pegawai_id) fd.append('pegawai_id', form.pegawai_id);
      fd.append('jenis_cuti_id', form.jenis_cuti_id);
      fd.append('tanggal_awal', form.tanggal_awal);
      fd.append('tanggal_akhir', form.tanggal_akhir);
      fd.append('alasan', form.alasan);
      if (form.lampiran) fd.append('lampiran', form.lampiran);

      if (editing) {
        await api(`/cuti/${editing.id}`, { method: 'PUT', body: fd });
        await notify('success', 'Berhasil', 'Pengajuan cuti berhasil diperbarui.');
      } else {
        await api('/cuti', { method: 'POST', body: fd });
        await notify('success', 'Pengajuan terkirim', 'Pengajuan cuti berhasil dikirim untuk verifikasi.');
      }
      setFormOpen(false);
      setForm(emptyForm);
      await Promise.all([loadList(), refresh()]);
    } catch (err) {
      notify('error', 'Gagal menyimpan pengajuan', err instanceof Error ? err.message : 'Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  }

  async function onDelete(c: Cuti) {
    if (!(await confirmAction('Hapus pengajuan?', `${c.jenis_cuti?.nama} tanggal ${formatTanggal(c.tanggal_awal)} akan dihapus.`, 'Ya, hapus'))) return;
    try {
      await api(`/cuti/${c.id}`, { method: 'DELETE' });
      await notify('success', 'Berhasil', 'Pengajuan berhasil dihapus.');
      await Promise.all([loadList(), refresh()]);
    } catch (err) {
      notify('error', 'Gagal menghapus pengajuan', err instanceof Error ? err.message : 'Silakan coba lagi.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Pengajuan Cuti</h1>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin ? 'Buat dan kelola pengajuan cuti pegawai di OPD Anda.' : 'Ajukan dan pantau cuti Anda.'}
          </p>
        </div>
        <button
          onClick={openCreate}
          className="rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-700"
        >
          + Ajukan Cuti
        </button>
      </div>


      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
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
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Memuat…
                  </td>
                </tr>
              ) : !list || list.data.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Belum ada pengajuan cuti.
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
                      <div className="mt-1 text-xs text-slate-500">{c.jenis_cuti?.nama}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatTanggal(c.tanggal_awal)} – {formatTanggal(c.tanggal_akhir)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{c.jumlah_hari}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-3">
                      <LampiranButton
                        cutiId={c.id}
                        disabled={!c.lampiran_url}
                        canDelete={isAdmin && c.status !== 2}
                        onDeleted={loadList}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        {c.status === 1 && (
                          <button
                            onClick={() => openEdit(c)}
                            className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:border-sky-400 hover:text-sky-600"
                          >
                            Edit
                          </button>
                        )}
                        {isAdmin && c.status !== 2 && (
                          <button
                            onClick={() => onDelete(c)}
                            className="rounded-md border border-rose-200 px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                          >
                            Hapus
                          </button>
                        )}
                        {c.status === 2 && (
                          <span className="text-xs text-slate-400">Final</span>
                        )}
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

      <Modal
        open={formOpen}
        title={editing ? 'Edit Pengajuan Cuti' : 'Ajukan Cuti'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={onSubmit} className="space-y-4">

          {/* OPD & Pegawai */}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              OPD
              <input
                value={opdLabel(user?.opd)}
                disabled
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-slate-600"
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Pegawai
              {isAdmin ? (
                <select
                  value={form.pegawai_id}
                  onChange={(e) => setForm((f) => ({ ...f, pegawai_id: e.target.value }))}
                  required
                  disabled={!!editing}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200 disabled:bg-slate-100"
                >
                  <option value="">Pilih pegawai…</option>
                  {pegawaiList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nama} — {p.nomor_wa}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={`${user?.nama} — ${user?.nomor_wa}`}
                  disabled
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-slate-600"
                />
              )}
            </label>
          </div>

          {/* Jenis cuti */}
          <label className="block text-sm font-medium text-slate-700">
            Jenis Cuti
            <select
              value={form.jenis_cuti_id}
              onChange={(e) => setForm((f) => ({ ...f, jenis_cuti_id: e.target.value }))}
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            >
              <option value="">Pilih jenis cuti…</option>
              {jenis.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.nama} ({j.kode})
                </option>
              ))}
            </select>
          </label>

          {selectedJenis && (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  Metode hitung:{' '}
                  <strong>
                    {selectedJenis.metode_hitung === 'hari_kerja' ? 'Hari kerja (Sen–Jum)' : 'Hari kalender'}
                  </strong>
                </span>
                <span>
                  Potong kuota: <strong>{selectedJenis.potong_kuota ? 'Ya' : 'Tidak'}</strong>
                </span>
                {selectedJenis.potong_kuota && sisaKuota !== null && (
                  <span className={kuotaTidakCukup ? 'font-semibold text-rose-600' : 'text-emerald-700'}>
                    Sisa kuota: <strong>{sisaKuota} hari</strong>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Tanggal */}
          <div className="grid gap-4 sm:grid-cols-2">
            <CalendarDatePicker
              label="Tanggal Awal"
              value={form.tanggal_awal}
              max={form.tanggal_akhir || undefined}
              onChange={(tanggal_awal) => setForm((f) => ({ ...f, tanggal_awal }))}
            />
            <CalendarDatePicker
              label="Tanggal Akhir"
              value={form.tanggal_akhir}
              min={form.tanggal_awal || undefined}
              onChange={(tanggal_akhir) => setForm((f) => ({ ...f, tanggal_akhir }))}
            />
          </div>

          {bentrok && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              Tanggal bertabrakan dengan pengajuan {bentrok.jenis_cuti?.nama ?? 'cuti'} yang berstatus{' '}
              <strong>{STATUS_LABEL[bentrok.status] ?? 'tidak diketahui'}</strong> pada{' '}
              {formatTanggal(bentrok.tanggal_awal)} sampai {formatTanggal(bentrok.tanggal_akhir)}.
              Pilih tanggal lain untuk melanjutkan.
            </div>
          )}

          <div className="flex items-center justify-between rounded-lg bg-sky-50 px-4 py-3">
            <span className="text-sm font-medium text-sky-800">Jumlah hari cuti</span>
            <span className="text-lg font-bold text-sky-700">{jumlahHari} hari</span>
          </div>

          <label className="block text-sm font-medium text-slate-700">
            Alasan
            <textarea
              value={form.alasan}
              onChange={(e) => setForm((f) => ({ ...f, alasan: e.target.value }))}
              rows={3}
              placeholder="Tuliskan alasan cuti…"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            />
          </label>

          {/* Lampiran */}
          {(selectedJenis?.wajib_lampiran || form.lampiran) && (
            <label className="block text-sm font-medium text-slate-700">
              Lampiran PDF {selectedJenis?.wajib_lampiran && <span className="text-rose-600">*wajib</span>}
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  if (file && file.size > 2 * 1024 * 1024) {
                    notify('error', 'Ukuran lampiran terlalu besar', 'Maksimal ukuran lampiran adalah 2 MB.');
                    e.target.value = '';
                    return;
                  }
                  setForm((f) => ({ ...f, lampiran: file }));
                }}
                className="mt-1 w-full cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium"
              />
              <span className="mt-1 block text-xs text-slate-400">
                Maksimal 2 MB. {editing?.lampiran_url ? 'Biarkan kosong untuk mempertahankan lampiran lama.' : ''}
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || !!bentrok}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Menyimpan…' : editing ? 'Simpan Perubahan' : 'Kirim Pengajuan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
