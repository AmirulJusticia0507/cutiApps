'use client';

import { useState } from 'react';
import { api, downloadLampiran, openLampiran, printLampiran } from '@/lib/api';
import { confirmAction, notify } from '@/lib/notify';

type Action = 'preview' | 'download' | 'print';
type LoadingAction = Action | 'delete';

const BUTTON_CLASS =
  'inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 transition hover:border-sky-400 hover:text-sky-600 disabled:cursor-not-allowed disabled:opacity-50';

export function LampiranButton({
  cutiId,
  disabled,
  canDelete = false,
  onDeleted,
}: Readonly<{ cutiId: number; disabled?: boolean; canDelete?: boolean; onDeleted?: () => void | Promise<void> }>) {
  const [loading, setLoading] = useState<LoadingAction | null>(null);

  async function run(action: Action) {
    setLoading(action);
    try {
      if (action === 'preview') await openLampiran(cutiId);
      else if (action === 'download') await downloadLampiran(cutiId);
      else await printLampiran(cutiId);
    } catch (err) {
      notify('error', 'Gagal memproses lampiran', err instanceof Error ? err.message : 'Silakan coba lagi.');
    } finally {
      setLoading(null);
    }
  }

  async function deleteAttachment() {
    if (!(await confirmAction('Hapus lampiran cuti?', 'File lampiran akan dihapus. Data pengajuan cuti tetap tersimpan.', 'Ya, hapus lampiran'))) return;
    setLoading('delete');
    try {
      await api(`/cuti/${cutiId}/lampiran`, { method: 'DELETE' });
      await notify('success', 'Lampiran dihapus', 'Data pengajuan cuti tetap tersimpan.');
      await onDeleted?.();
    } catch (err) {
      await notify('error', 'Gagal menghapus lampiran', err instanceof Error ? err.message : 'Silakan coba lagi.');
    } finally {
      setLoading(null);
    }
  }

  if (disabled) return <span className="text-xs text-slate-300">—</span>;

  return (
    <div className="inline-flex flex-col gap-1">
      <div className="inline-flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => run('preview')}
          disabled={loading !== null}
          title="Pratinjau lampiran di tab baru"
          className={BUTTON_CLASS}
        >
          👁️ {loading === 'preview' ? 'Memuat…' : 'Preview'}
        </button>
        {canDelete && (
          <button
            type="button"
            onClick={deleteAttachment}
            disabled={loading !== null}
            title="Hapus lampiran tanpa menghapus pengajuan"
            className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-3.5 w-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3.5 5.5h13M8 3.5h4m-6.5 2 1 11h7l1-11M8.5 8.5v5m3-5v5" />
            </svg>
            {loading === 'delete' ? 'Menghapus…' : 'Hapus'}
          </button>
        )}
        <button
          type="button"
          onClick={() => run('download')}
          disabled={loading !== null}
          title="Unduh lampiran sebagai PDF"
          className={BUTTON_CLASS}
        >
          ⬇️ {loading === 'download' ? 'Mengunduh…' : 'Unduh PDF'}
        </button>
        <button
          type="button"
          onClick={() => run('print')}
          disabled={loading !== null}
          title="Buka PDF di jendela baru lalu tampilkan dialog cetak"
          className={BUTTON_CLASS}
        >
          🖨️ {loading === 'print' ? 'Menyiapkan…' : 'Cetak'}
        </button>
      </div>
    </div>
  );
}
