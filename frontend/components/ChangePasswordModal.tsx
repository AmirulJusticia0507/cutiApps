'use client';

import { useState } from 'react';

import { Modal } from '@/components/Modal';
import { api } from '@/lib/api';
import { notify } from '@/lib/notify';

const emptyForm = { password_lama: '', password_baru: '', konfirmasi: '' };

export function ChangePasswordModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);

  function close() {
    setForm(emptyForm);
    onClose();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.password_baru.trim()) {
      notify('warning', 'Password belum diisi', 'Masukkan password baru yang mudah Anda ingat.');
      return;
    }
    if (form.password_baru !== form.konfirmasi) {
      notify('error', 'Konfirmasi tidak cocok', 'Ulangi password baru dengan nilai yang sama.');
      return;
    }
    if (form.password_baru === form.password_lama) {
      notify('warning', 'Password belum berubah', 'Password baru harus berbeda dari password lama.');
      return;
    }

    setSubmitting(true);
    try {
      await api('/auth/password', {
        method: 'PUT',
        body: {
          password_lama: form.password_lama,
          password_baru: form.password_baru,
        },
      });
      setForm(emptyForm);
      await notify('success', 'Password berhasil diubah', 'Gunakan password baru saat login berikutnya.');
    } catch (err) {
      notify('error', 'Gagal mengubah password', err instanceof Error ? err.message : 'Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} title="Ubah Password" onClose={close}>
      <form onSubmit={onSubmit} className="space-y-4">

        <label className="block text-sm font-medium text-slate-700">
          Password lama
          <input
            type="password"
            value={form.password_lama}
            onChange={(e) => setForm((f) => ({ ...f, password_lama: e.target.value }))}
            required
            autoComplete="current-password"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-sky-500"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Password baru
          <input
            type="password"
            value={form.password_baru}
            onChange={(e) => setForm((f) => ({ ...f, password_baru: e.target.value }))}
            required
            autoComplete="new-password"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-sky-500"
          />
          <span className="mt-1 block text-xs font-normal text-slate-400">
            Bebas, gunakan password yang mudah Anda ingat.
          </span>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Ulangi password baru
          <input
            type="password"
            value={form.konfirmasi}
            onChange={(e) => setForm((f) => ({ ...f, konfirmasi: e.target.value }))}
            required
            autoComplete="new-password"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-sky-500"
          />
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={close}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
          >
            Tutup
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Menyimpan…' : 'Simpan'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
