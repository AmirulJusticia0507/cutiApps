'use client';

import { useEffect, useState } from 'react';

import { Modal } from '@/components/Modal';
import { api, type PasswordHistory, type Pegawai } from '@/lib/api';
import { AKSI_PASSWORD_LABEL, formatWaktu } from '@/lib/format';
import { confirmAction, notify } from '@/lib/notify';

type ResetResult = {
  message: string;
  password_sementara: string;
};

export function ResetPasswordModal({
  open,
  pegawai,
  onClose,
  onDone,
}: {
  open: boolean;
  pegawai: Pegawai | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [history, setHistory] = useState<PasswordHistory[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ResetResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !pegawai) return;
    let cancelled = false;

    setLoading(true);
    setResult(null);
    setCopied(false);
    api<PasswordHistory[]>(`/pegawai/${pegawai.id}/password-history`)
      .then((rows) => {
        if (!cancelled) setHistory(rows);
      })
      .catch((err) => {
        if (!cancelled) notify('error', 'Gagal memuat riwayat password', err instanceof Error ? err.message : 'Silakan coba lagi.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, pegawai]);

  async function onReset() {
    if (!pegawai) return;
    if (!(await confirmAction('Reset password?', `Password ${pegawai.nama} akan diatur ulang menggunakan 8 digit terakhir nomor WA.`, 'Ya, reset'))) return;

    setSubmitting(true);
    try {
      const res = await api<ResetResult>(`/pegawai/${pegawai.id}/reset-password`, {
        method: 'POST',
      });
      setResult(res);
      await notify('success', 'Password berhasil direset', 'Password sementara ditampilkan pada panel ini.');
      onDone();
    } catch (err) {
      notify('error', 'Gagal mereset password', err instanceof Error ? err.message : 'Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  }

  async function copyPassword() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.password_sementara);
      setCopied(true);
    } catch {
      notify('error', 'Gagal menyalin password', 'Salin password sementara secara manual dari panel ini.');
    }
  }

  return (
    <Modal open={open} title="Reset Password" onClose={onClose}>
      {!pegawai ? null : (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            <p className="font-medium text-slate-800">{pegawai.nama}</p>
            <p className="text-xs text-slate-500">WA: {pegawai.nomor_wa}</p>
          </div>

          {result ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-800">
              <p className="font-medium">Password berhasil direset.</p>
              <p className="mt-2 text-emerald-700">Password sementara:</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="rounded-md bg-white px-3 py-1.5 font-mono text-base font-semibold tracking-wide text-slate-900 ring-1 ring-emerald-200">
                  {result.password_sementara}
                </code>
                <button
                  type="button"
                  onClick={copyPassword}
                  className="rounded-md border border-emerald-300 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                >
                  {copied ? 'Tersalin ✓' : 'Salin'}
                </button>
              </div>
              <p className="mt-2 text-xs text-emerald-700">
                Sampaikan password sementara ini kepada pegawai dan minta segera menggantinya lewat
                menu profil.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Password akan dikembalikan ke <strong>8 digit terakhir nomor WA</strong>. Pegawai dapat
              menggantinya sendiri setelah login.
            </div>
          )}

          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Riwayat password</p>
            {loading ? (
              <p className="text-sm text-slate-400">Memuat riwayat…</p>
            ) : history.length === 0 ? (
              <p className="text-sm text-slate-400">Belum ada riwayat.</p>
            ) : (
              <ol className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {history.map((item) => (
                  <li key={item.id} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-medium text-slate-700">
                        {AKSI_PASSWORD_LABEL[item.aksi] ?? item.aksi}
                      </span>
                      <span className="text-xs text-slate-500">{formatWaktu(item.created_at)}</span>
                    </div>
                    {item.changed_by_nama && (
                      <p className="mt-0.5 text-xs text-slate-500">Oleh: {item.changed_by_nama}</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
            >
              {result ? 'Tutup' : 'Batal'}
            </button>
            {!result && (
              <button
                type="button"
                onClick={onReset}
                disabled={submitting}
                className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Mereset…' : 'Reset Password'}
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
