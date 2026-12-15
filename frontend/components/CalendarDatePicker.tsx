'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { hariLiburPada } from '@/lib/hari-libur';

const BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const pad = (value: number) => String(value).padStart(2, '0');
const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const fromKey = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  return year && month && day ? new Date(year, month - 1, day) : null;
};

type Props = {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
};

export function CalendarDatePicker({ label, value, min, max, onChange }: Props) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => {
    const date = fromKey(value) ?? new Date();
    return new Date(date.getFullYear(), date.getMonth(), 1);
  });
  const [position, setPosition] = useState({ top: 0, left: 0 });

  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return Array.from({ length: Math.ceil((offset + count) / 7) * 7 }, (_, index) => {
      const day = index - offset + 1;
      return day < 1 || day > count ? null : new Date(month.getFullYear(), month.getMonth(), day);
    });
  }, [month]);

  useEffect(() => {
    if (!open) return;
    const placePopup = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = 304;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const estimatedHeight = 360;
      const top = rect.bottom + estimatedHeight > window.innerHeight - 8
        ? Math.max(8, rect.top - estimatedHeight - 8)
        : rect.bottom + 8;
      setPosition({ top, left });
    };
    const onOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!popupRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false);
    };
    placePopup();
    document.addEventListener('pointerdown', onOutside);
    window.addEventListener('resize', placePopup);
    window.addEventListener('scroll', placePopup, true);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('resize', placePopup);
      window.removeEventListener('scroll', placePopup, true);
    };
  }, [open]);

  const selectedHoliday = hariLiburPada(value);
  const displayValue = fromKey(value)?.toLocaleDateString('id-ID', {
    day: '2-digit', month: 'long', year: 'numeric',
  }) ?? 'Pilih tanggal';

  return (
    <span className="block text-sm font-medium text-slate-700">
      {label}
      <button
        ref={triggerRef}
        type="button"
        aria-label={`${label}: ${displayValue}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          const selected = fromKey(value) ?? new Date();
          setMonth(new Date(selected.getFullYear(), selected.getMonth(), 1));
          setOpen((current) => !current);
        }}
        className="mt-1 flex w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-2 text-left font-normal text-slate-900 outline-none hover:border-sky-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
      >
        <span>{displayValue}</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3.5" y="5" width="17" height="15" rx="2" />
          <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9h17" />
        </svg>
      </button>
      {selectedHoliday && (
        <span className="mt-1 block text-xs font-normal text-rose-600">
          {selectedHoliday.jenis}: {selectedHoliday.nama}
        </span>
      )}
      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={popupRef}
          role="dialog"
          aria-label={`Kalender ${label}`}
          style={{ position: 'fixed', top: position.top, left: position.left, width: 304 }}
          className="z-[100] rounded-xl border border-slate-200 bg-white p-3 shadow-xl"
        >
          <div className="mb-3 flex items-center justify-between">
            <button type="button" aria-label="Bulan sebelumnya" onClick={() => setMonth((date) => new Date(date.getFullYear(), date.getMonth() - 1, 1))} className="rounded-md px-2 py-1 text-lg text-slate-600 hover:bg-slate-100">‹</button>
            <span className="text-sm font-semibold text-slate-800">{BULAN[month.getMonth()]} {month.getFullYear()}</span>
            <button type="button" aria-label="Bulan berikutnya" onClick={() => setMonth((date) => new Date(date.getFullYear(), date.getMonth() + 1, 1))} className="rounded-md px-2 py-1 text-lg text-slate-600 hover:bg-slate-100">›</button>
          </div>
          <div className="grid grid-cols-7 text-center text-xs text-slate-500">
            {HARI.map((day) => <span key={day} className="py-1 font-medium">{day}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-y-1 text-center">
            {days.map((date, index) => {
              if (!date) return <span key={`empty-${index}`} />;
              const key = dateKey(date);
              const holiday = hariLiburPada(key);
              const isSelected = key === value;
              const disabled = (min && key < min) || (max && key > max);
              return (
                <button
                  key={key}
                  type="button"
                  title={holiday ? `${holiday.jenis}: ${holiday.nama}` : undefined}
                  aria-label={`${date.getDate()} ${BULAN[date.getMonth()]}${holiday ? `, ${holiday.jenis}: ${holiday.nama}` : ''}`}
                  aria-pressed={isSelected}
                  disabled={!!disabled}
                  onClick={() => { onChange(key); setOpen(false); }}
                  className={`relative mx-auto flex h-9 w-9 flex-col items-center justify-center rounded-full text-sm transition disabled:cursor-not-allowed disabled:opacity-25 ${
                    holiday ? 'bg-rose-50 font-semibold text-rose-700 hover:bg-rose-100' : 'text-slate-700 hover:bg-sky-50'
                  } ${isSelected ? 'ring-2 ring-sky-500 ring-offset-1' : ''}`}
                >
                  {date.getDate()}
                  {holiday && <span aria-hidden="true" className="absolute bottom-0.5 h-1 w-1 rounded-full bg-rose-500" />}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-2 text-xs text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            Libur nasional dan cuti bersama
          </div>
        </div>,
        document.body,
      )}
    </span>
  );
}
