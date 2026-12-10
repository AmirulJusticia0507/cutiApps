'use client';

import { useState } from 'react';
import { downloadLampiran, openLampiran, printLampiran } from '@/lib/api';

type Action = 'preview' | 'download' | 'print';

const BUTTON_CLASS =
  'inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 transition hover:border-sky-400 hover:text-sky-600 disabled:cursor-not-allowed disabled:opacity-50';

export function LampiranButton({
  cutiId,
  disabled,
}: Readonly<{ cutiId: number; disabled?: boolean }>) {
  const [loading, setLoading] = useState<Action | null>(null);
  const [error, setError] = useState('');

  async function run(action: Action) {
    setError('');
    setLoading(action);
    try {
      if (action === 'preview') await openLampiran(cutiId);
      else if (action === 'download') await downloadLampiran(cutiId);
      else await printLampiran(cutiId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses lampiran');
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
      {error && <span className="max-w-[240px] text-[10px] leading-tight text-rose-600">{error}</span>}
    </div>
  );
}
