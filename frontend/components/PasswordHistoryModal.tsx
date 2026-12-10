'use client';

import { useEffect, useState } from 'react';

import { Modal } from '@/components/Modal';
import { api, type PasswordHistory } from '@/lib/api';
import { AKSI_PASSWORD_LABEL, formatWaktu } from '@/lib/format';

export function PasswordHistoryModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [list, setList] = useState<PasswordHistory[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    setLoading(true);
    setError('');
    api<PasswordHistory[]>('/auth/password/history')
      .then((rows) => {
        if (!cancelled) setList(rows);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Gagal memuat riwayat password');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <Modal open={open} title="Riwayat Password" onClose={onClose}>
      <p className="mb-4 text-sm text-slate-500">
        Catatan kapan password akun Anda dibuat, diubah, atau direset. Password lama tidak
        disimpan demi keamanan.
      </p>

      {loading ? (
        <p className="py-6 text-center text-sm text-slate-400">Memuat riwayat…</p>
      ) : error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </div>
      ) : list.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">Belum ada riwayat perubahan password.</p>
      ) : (
        <ol className="space-y-3">
          {list.map((item) => (
            <li
              key={item.id}
              className="rounded-lg border border-slate-200 px-3 py-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-sm font-medium text-slate-800">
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

      <div className="flex justify-end pt-4">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
        >
          Tutup
        </button>
      </div>
    </Modal>
  );
}
