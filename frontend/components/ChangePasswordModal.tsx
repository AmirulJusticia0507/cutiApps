'use client';

import { useState } from 'react';

import { Modal } from '@/components/Modal';
import { api } from '@/lib/api';

const emptyForm = { password_lama: '', password_baru: '', konfirmasi: '' };

export function ChangePasswordModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function close() {
    setForm(emptyForm);
    setError('');
    setSuccess('');
    onClose();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (form.password_baru.length < 8) {
      setError('Password baru minimal 8 karakter.');
      return;
    }
    if (form.password_baru !== form.konfirmasi) {
      setError('Konfirmasi password baru tidak cocok.');
      return;
    }
    if (form.password_baru === form.password_lama) {
      setError('Password baru harus berbeda dari password lama.');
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
      setSuccess('Password berhasil diubah. Gunakan password baru saat login berikutnya.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah password');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} title="Ubah Password" onClose={close}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            {success}
          </div>
        )}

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
            minLength={8}
            autoComplete="new-password"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-sky-500"
          />
          <span className="mt-1 block text-xs font-normal text-slate-400">
            Minimal 8 karakter.
          </span>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Ulangi password baru
          <input
            type="password"
            value={form.konfirmasi}
            onChange={(e) => setForm((f) => ({ ...f, konfirmasi: e.target.value }))}
            required
            minLength={8}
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
