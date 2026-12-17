'use client';

import { useCallback, useEffect, useState } from 'react';

import { Modal } from '@/components/Modal';
import { ResetPasswordModal } from '@/components/ResetPasswordModal';
import { api, type Pegawai } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmAction, notify } from '@/lib/notify';
import {
  formatTanggal,
  opdLabel,
  opdSingkatan,
  ROLE_ADMIN,
  ROLE_PEGAWAI,
  roleLabel,
} from '@/lib/format';

type FormState = {
  nomor_wa: string;
  nama: string;
  role: number;
  password: string;
  aktif: boolean;
};

const emptyForm: FormState = { nomor_wa: '', nama: '', role: ROLE_PEGAWAI, password: '', aktif: true };

export default function PegawaiPage() {
  const { user, refresh } = useAuth();
  const isAdmin = user?.role === ROLE_ADMIN;

  const [list, setList] = useState<Pegawai[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Pegawai | null>(null);
  const [resetTarget, setResetTarget] = useState<Pegawai | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [printedAt, setPrintedAt] = useState('');
  const [opdName, setOpdName] = useState(user?.opd?.nama ?? '');
  const [savingOPD, setSavingOPD] = useState(false);

  useEffect(() => setOpdName(user?.opd?.nama ?? ''), [user?.opd?.nama]);

  async function saveOPDName(event: React.FormEvent) {
    event.preventDefault();
    setSavingOPD(true);
    try {
      const updated = await api<{ nama: string }>('/opd/nama', { method: 'PUT', body: { nama: opdName } });
      setOpdName(updated.nama);
      await refresh();
      await notify('success', 'Nama instansi diperbarui', 'Nama instansi tampilan sudah diperbarui.');
    } catch (error) {
      await notify('error', 'Gagal menyimpan nama instansi', error instanceof Error ? error.message : 'Silakan coba lagi.');
    } finally {
      setSavingOPD(false);
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setList(await api<Pegawai[]>(`/pegawai${q ? `?q=${encodeURIComponent(q)}` : ''}`));
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  }

  function openEdit(p: Pegawai) {
    setEditing(p);
    setForm({ nomor_wa: p.nomor_wa, nama: p.nama, role: p.role, password: '', aktif: p.aktif });
    setOpen(true);
  }

  function onPhoneChange(value: string) {
    setForm((f) => ({ ...f, nomor_wa: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const body: Record<string, unknown> = {
        nomor_wa: form.nomor_wa,
        nama: form.nama,
        role: form.role,
        aktif: form.aktif,
      };
      if (form.password) body.password = form.password;

      if (editing) {
        await api(`/pegawai/${editing.id}`, { method: 'PUT', body });
        await notify('success', 'Berhasil', 'Data pegawai berhasil diperbarui.');
      } else {
        await api('/pegawai', { method: 'POST', body });
        await notify('success', 'Berhasil', 'Pegawai baru berhasil ditambahkan.');
      }
      setOpen(false);
      await load();
    } catch (err) {
      notify('error', 'Gagal menyimpan data pegawai', err instanceof Error ? err.message : 'Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  }

  async function onDelete(p: Pegawai) {
    if (!(await confirmAction('Hapus pegawai?', `Akun ${p.nama} akan dihapus.`, 'Ya, hapus'))) return;
    try {
      await api(`/pegawai/${p.id}`, { method: 'DELETE' });
      await notify('success', 'Berhasil', 'Pegawai berhasil dihapus.');
      await load();
    } catch (err) {
      notify('error', 'Gagal menghapus pegawai', err instanceof Error ? err.message : 'Silakan coba lagi.');
    }
  }

  async function resetBiometric(p: Pegawai) {
    if (!(await confirmAction('Hapus pendaftaran wajah?', `Data biometrik ${p.nama} akan dihapus. Pegawai perlu mendaftar ulang.`, 'Ya, hapus'))) return;
    try {
      await api(`/pegawai/${p.id}/biometrik`, { method: 'DELETE' });
      await notify('success', 'Data biometrik dihapus', `Pendaftaran wajah ${p.nama} berhasil dihapus.`);
      await load();
    } catch (err) {
      await notify('error', 'Gagal menghapus biometrik', err instanceof Error ? err.message : 'Silakan coba lagi.');
    }
  }

  if (!isAdmin) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-700">
        Master data pegawai hanya dapat diakses oleh Admin Kepegawaian.
      </div>
    );
  }

  function handlePrint() {
          setPrintedAt(
      new Date().toLocaleString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    );
    // Beri waktu React merender tanggal cetak sebelum dialog print dibuka.
    window.setTimeout(() => window.print(), 80);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Master Data Pegawai</h1>
          <p className="mt-1 text-sm text-slate-500">
            Kelola pegawai pada {opdLabel(user?.opd)}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handlePrint}
            disabled={loading || list.length === 0}
            title="Buka dialog cetak, lalu pilih Simpan sebagai PDF"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-sky-400 hover:text-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            🖨️ Cetak / PDF
          </button>
          <button
            onClick={openCreate}
            className="rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-700"
          >
            + Tambah Pegawai
          </button>
        </div>
      </div>

      <form onSubmit={saveOPDName} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm print:hidden">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-[240px] flex-1 text-sm font-medium text-slate-700">
            Nama instansi / OPD
            <input value={opdName} onChange={(event) => setOpdName(event.target.value)} maxLength={150} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500" />
          </label>
          <button type="submit" disabled={savingOPD || !opdName.trim()} className="rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50">
            {savingOPD ? 'Menyimpan…' : 'Simpan nama instansi'}
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">Perubahan berlaku untuk OPD admin Anda dan tampil pada navigasi serta laporan.</p>
      </form>

      {/* Area khusus cetak / simpan sebagai PDF */}
      <div className="hidden print:block">
        <div className="border-b-2 border-slate-800 pb-3 text-center">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-600">
            Pemerintah Daerah
          </p>
          <h1 className="mt-1 text-base font-bold uppercase text-slate-900">
            {user?.opd?.nama ?? '-'}
          </h1>
          <h2 className="mt-3 text-sm font-semibold uppercase tracking-wide text-slate-800">
            Daftar Data Pegawai
          </h2>
          <p className="mt-1 text-[10px] text-slate-600">
            Dicetak: {printedAt || formatTanggal(new Date().toISOString())} · oleh {user?.nama} ({user?.nomor_wa})
          </p>
        </div>

        <table className="mt-4 w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-100 text-left uppercase tracking-wide text-slate-700">
              <th className="w-10 border border-slate-400 px-2 py-1.5 text-center">No</th>
              <th className="border border-slate-400 px-2 py-1.5">Nomor WhatsApp</th>
              <th className="border border-slate-400 px-2 py-1.5">Nama</th>
              <th className="border border-slate-400 px-2 py-1.5">Role</th>
              <th className="border border-slate-400 px-2 py-1.5 text-center">Sisa Kuota CT</th>
              <th className="border border-slate-400 px-2 py-1.5">Status</th>
            </tr>
          </thead>
          <tbody>
            {list.map((p, i) => (
              <tr key={p.id}>
                <td className="border border-slate-400 px-2 py-1.5 text-center">{i + 1}</td>
                <td className="border border-slate-400 px-2 py-1.5 font-mono">{p.nomor_wa}</td>
                <td className="border border-slate-400 px-2 py-1.5">{p.nama}</td>
                <td className="border border-slate-400 px-2 py-1.5">{roleLabel(p.role)}</td>
                <td className="border border-slate-400 px-2 py-1.5 text-center">{p.sisa_kuota_ct} hari</td>
                <td className="border border-slate-400 px-2 py-1.5">{p.aktif ? 'Aktif' : 'Nonaktif'}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <p className="mt-2 text-[10px] text-slate-600">
          Total: {list.length} pegawai{q ? ` · Filter pencarian: "${q}"` : ''}
        </p>

        <div className="mt-10 flex justify-end">
          <div className="text-center text-[11px] text-slate-800">
            <p>
              {opdSingkatan(user?.opd)}, {formatTanggal(new Date().toISOString())}
            </p>
            <p>Admin Kepegawaian</p>
            <div className="h-14" />
            <p className="font-semibold underline">{user?.nama}</p>
            <p>WA: {user?.nomor_wa}</p>
          </div>
        </div>
      </div>


      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm print:hidden">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari nama atau nomor WA…"
          className="w-full max-w-sm rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200 sm:w-80"
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Nomor WhatsApp</th>
                <th className="px-4 py-3">Nama</th>
                <th className="px-4 py-3">OPD</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Sisa Kuota CT</th>
                <th className="px-4 py-3">Biometrik</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">Memuat…</td>
                </tr>
              ) : list.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada pegawai.
                  </td>
                </tr>
              ) : (
                list.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.nomor_wa}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{p.nama}</td>
                    <td className="px-4 py-3 text-slate-600" title={p.opd?.nama}>
                      {opdSingkatan(p.opd)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          p.role === ROLE_ADMIN
                            ? 'bg-indigo-100 text-indigo-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {roleLabel(p.role)}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{p.sisa_kuota_ct} hari</td>
                    <td className="px-4 py-3 text-xs">
                      <span className={p.biometrik_terdaftar ? 'text-emerald-700' : 'text-slate-400'}>{p.biometrik_terdaftar ? 'Terdaftar' : 'Belum'}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-medium ${p.aktif ? 'text-emerald-600' : 'text-rose-600'}`}
                      >
                        {p.aktif ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        {p.biometrik_terdaftar && (
                          <button onClick={() => resetBiometric(p)} className="rounded-md border border-rose-200 px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50">
                            Hapus wajah
                          </button>
                        )}
                        <button
                          onClick={() => openEdit(p)}
                          className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:border-sky-400 hover:text-sky-600"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => {
                            setResetTarget(p);
                          }}
                          className="rounded-md border border-amber-200 px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50"
                        >
                          Reset
                        </button>
                        <button
                          onClick={() => onDelete(p)}
                          className="rounded-md border border-rose-200 px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={open}
        title={editing ? 'Edit Pegawai' : 'Tambah Pegawai'}
        onClose={() => setOpen(false)}
      >
        <form onSubmit={onSubmit} className="space-y-4">
          <label className="block text-sm font-medium text-slate-700">
            Nomor WhatsApp
            <input
              type="tel"
              inputMode="tel"
              value={form.nomor_wa}
              onChange={(e) => onPhoneChange(e.target.value)}
              required
              placeholder="+62 812-3456-7890"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-sky-500"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Nama
            <input
              value={form.nama}
              onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))}
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-sky-500"
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Role
              <select
                value={form.role}
                onChange={(e) => setForm((f) => ({ ...f, role: Number(e.target.value) }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-sky-500"
              >
                <option value={ROLE_PEGAWAI}>Pegawai</option>
                <option value={ROLE_ADMIN}>Admin Kepegawaian</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              OPD
              <input
                value={opdLabel(user?.opd)}
                disabled
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-slate-600"
              />
            </label>
          </div>
          <label className="block text-sm font-medium text-slate-700">
            Password {editing && <span className="text-xs font-normal text-slate-400">(kosongkan jika tidak diubah)</span>}
            {!editing && <span className="text-xs font-normal text-slate-400">(password sementara dari admin)</span>}
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              placeholder={editing ? '••••••' : 'Password sementara'}
              required={!editing}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-sky-500"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.aktif}
              onChange={(e) => setForm((f) => ({ ...f, aktif: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-sky-600"
            />
            Akun aktif
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:opacity-60"
            >
              {submitting ? 'Menyimpan…' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>

      <ResetPasswordModal
        open={!!resetTarget}
        pegawai={resetTarget}
        onClose={() => setResetTarget(null)}
        onDone={() => {
          void notify('success', 'Password direset', 'Password sementara sudah diatur ulang.');
          load();
        }}
      />
    </div>
  );
}
