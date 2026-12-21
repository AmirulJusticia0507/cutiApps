'use client';

import { useEffect, useMemo, useState } from 'react';

import { api, type KalenderCuti } from '@/lib/api';
import { notify } from '@/lib/notify';

const weekdays = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const statusName = (status: number) => status === 2 ? 'Disetujui' : 'Menunggu';

export default function KalenderPage() {
  const [month, setMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const [events, setEvents] = useState<KalenderCuti[]>([]);
  const [loading, setLoading] = useState(true);

  const firstOfMonth = new Date(month.getFullYear(), month.getMonth(), 1);
  const lastOfMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const from = dateKey(firstOfMonth);
  const until = dateKey(lastOfMonth);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api<KalenderCuti[]>(`/calendar/cuti?dari=${from}&sampai=${until}`)
      .then((items) => { if (active) setEvents(items); })
      .catch((error) => { if (active) void notify('error', 'Gagal memuat kalender tim', error instanceof Error ? error.message : 'Coba muat ulang halaman.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [from, until]);

  const cells = useMemo(() => {
    const offset = (firstOfMonth.getDay() + 6) % 7;
    const start = new Date(firstOfMonth);
    start.setDate(start.getDate() - offset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return date;
    });
  }, [month]);

  const selectedEvents = events.filter((item) => item.tanggal_awal <= selectedDate && item.tanggal_akhir >= selectedDate);
  const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(month);

  function moveMonth(delta: number) {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    setMonth(next);
    setSelectedDate(dateKey(next));
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Kalender Tim</h1>
        <p className="mt-1 text-sm text-slate-500">Cuti pegawai pada OPD Anda. Pengajuan menunggu ditandai terpisah dari cuti yang disetujui.</p>
      </header>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bulan</p>
            <h2 className="mt-0.5 text-lg font-semibold capitalize text-slate-900">{monthLabel}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => moveMonth(-1)} aria-label="Bulan sebelumnya" className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">‹</button>
            <button type="button" onClick={() => { const today = new Date(); setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setSelectedDate(dateKey(today)); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Hari ini</button>
            <button type="button" onClick={() => moveMonth(1)} aria-label="Bulan berikutnya" className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">›</button>
          </div>
        </div>

        <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
          {weekdays.map((day) => <div key={day} className="py-2.5">{day}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((date) => {
            const key = dateKey(date);
            const dayEvents = events.filter((event) => event.tanggal_awal <= key && event.tanggal_akhir >= key);
            const inMonth = date.getMonth() === month.getMonth();
            return (
              <button
                type="button"
                key={key}
                onClick={() => setSelectedDate(key)}
                className={`min-h-20 border-b border-r border-slate-100 p-1.5 text-left transition hover:bg-sky-50 sm:min-h-24 sm:p-2 ${inMonth ? '' : 'bg-slate-50/70'} ${selectedDate === key ? 'ring-2 ring-inset ring-sky-500' : ''}`}
              >
                <span className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs ${inMonth ? 'font-semibold text-slate-800' : 'text-slate-400'}`}>{date.getDate()}</span>
                {dayEvents.length > 0 && <div className="mt-1 space-y-1">
                  {dayEvents.slice(0, 2).map((event) => <span key={event.id} className={`block truncate rounded px-1 py-0.5 text-[10px] leading-4 sm:text-xs ${event.status === 2 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`} title={`${event.nama_pegawai} · ${event.nama_jenis_cuti}`}>{event.nama_pegawai}</span>)}
                  {dayEvents.length > 2 && <span className="block px-1 text-[10px] text-slate-500">+{dayEvents.length - 2} lainnya</span>}
                </div>}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-4 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:px-5">
          <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />Disetujui</span>
          <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />Menunggu verifikasi</span>
          {loading && <span className="text-slate-400">Memuat kalender…</span>}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 className="font-semibold text-slate-900">Cuti pada {new Intl.DateTimeFormat('id-ID', { dateStyle: 'full' }).format(new Date(`${selectedDate}T00:00:00`))}</h2>
          <span className="text-sm text-slate-500">{selectedEvents.length} pegawai</span>
        </div>
        {selectedEvents.length === 0 ? <p className="py-7 text-center text-sm text-slate-500">Tidak ada cuti pada tanggal ini.</p> : (
          <ul className="divide-y divide-slate-100">
            {selectedEvents.map((event) => <li key={event.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div><p className="font-medium text-slate-800">{event.nama_pegawai} <span className="ml-1 text-xs font-normal text-slate-500">{event.kode_jenis_cuti}</span></p><p className="mt-0.5 text-sm text-slate-500">{event.nama_jenis_cuti} · {event.tanggal_awal} – {event.tanggal_akhir} · {event.jumlah_hari} hari</p></div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${event.status === 2 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{statusName(event.status)}</span>
            </li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
