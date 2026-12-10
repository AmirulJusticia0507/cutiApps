import { STATUS_CLASS, STATUS_LABEL } from '@/lib/format';

export function StatusBadge({ status }: { status: number }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
        STATUS_CLASS[status] ?? 'bg-slate-100 text-slate-600'
      }`}
    >
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}
