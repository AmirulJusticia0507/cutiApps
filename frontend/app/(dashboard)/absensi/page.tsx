'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { api, type HariLiburRecord, type OPD, type Presensi, type PresensiStatus, type TantanganWajah } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ROLE_ADMIN } from '@/lib/format';
import { confirmAction, notify } from '@/lib/notify';
import { getFaceDescriptor, getHeadPose, startFrontCamera, stopCamera, type HeadPose } from '@/lib/face';
import { setHariLiburTambahan } from '@/lib/hari-libur';
import { createPasskey } from '@/lib/passkey';

type Work = 'daftar_wajah' | 'masuk' | 'pulang';
type Geo = { latitude: number; longitude: number; accuracy_meter: number };
type PasskeyRecord = { id: string; created_at: string };
const actionLabel: Record<Work, string> = { daftar_wajah: 'Pendaftaran wajah', masuk: 'Presensi Masuk', pulang: 'Presensi Pulang' };
const directionLabel: Record<string, string> = { kiri: 'Menoleh ke kiri', kanan: 'Menoleh ke kanan', atas: 'Arahkan wajah ke atas', bawah: 'Arahkan wajah ke bawah', kedip: 'Kedipkan mata' };
const jakartaTime = (value: string | null | undefined) => value ? new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) + ' WIB' : 'Belum';

export default function AbsensiPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === ROLE_ADMIN;
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<PresensiStatus | null>(null);
  const [work, setWork] = useState<Work | null>(null);
  const [challenge, setChallenge] = useState<TantanganWajah | null>(null);
  const [step, setStep] = useState(0);
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [office, setOffice] = useState<OPD | null>(null);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [radius, setRadius] = useState('100');
  const [officeBusy, setOfficeBusy] = useState(false);
  const [attendanceList, setAttendanceList] = useState<Presensi[]>([]);
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' }));
  const [holidays, setHolidays] = useState<HariLiburRecord[]>([]);
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayName, setHolidayName] = useState('');
  const [holidayKind, setHolidayKind] = useState<'Libur nasional' | 'Cuti bersama'>('Libur nasional');
  const [holidaySaving, setHolidaySaving] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeyRecord[]>([]);
  const [passkeyBusy, setPasskeyBusy] = useState(false);

  const loadStatus = useCallback(async () => setStatus(await api<PresensiStatus>('/attendance/status')), []);
  const loadOffice = useCallback(async () => {
    if (!isAdmin) return;
    const data = await api<OPD>('/attendance/settings');
    setOffice(data);
    setLatitude(data.lokasi_kantor_lat == null ? '' : String(data.lokasi_kantor_lat));
    setLongitude(data.lokasi_kantor_lng == null ? '' : String(data.lokasi_kantor_lng));
    setRadius(String(data.radius_presensi_meter ?? 100));
  }, [isAdmin]);
  const loadAttendance = useCallback(async () => {
    if (!isAdmin) return;
    const result = await api<{ data: Presensi[] }>(`/attendance?tanggal=${date}`);
    setAttendanceList(result.data ?? []);
  }, [date, isAdmin]);
  const loadHolidays = useCallback(async () => {
    if (!user) return;
    const items = await api<HariLiburRecord[]>('/hari-libur');
    setHolidays(items);
    setHariLiburTambahan(items);
  }, [user]);
  const loadPasskeys = useCallback(async () => {
    if (!user) return;
    setPasskeys(await api<PasskeyRecord[]>('/auth/passkeys'));
  }, [user]);

  useEffect(() => { loadStatus().catch((e) => notify('error', 'Gagal memuat presensi', e.message)); }, [loadStatus]);
  useEffect(() => { if (isAdmin) loadOffice().catch((e) => notify('error', 'Gagal memuat lokasi kantor', e.message)); }, [isAdmin, loadOffice]);
  useEffect(() => { if (isAdmin) loadAttendance().catch((e) => notify('error', 'Gagal memuat daftar presensi', e.message)); }, [isAdmin, loadAttendance]);
  useEffect(() => { if (user) loadHolidays().catch((e) => notify('error', 'Gagal memuat kalender libur', e.message)); }, [user, loadHolidays]);
  useEffect(() => { if (user) loadPasskeys().catch((e) => notify('error', 'Gagal memuat passkey', e.message)); }, [user, loadPasskeys]);
  useEffect(() => () => stopCamera(streamRef.current), []);

  async function saveOffice(e: React.FormEvent) {
    e.preventDefault(); setOfficeBusy(true);
    try {
      const data = await api<OPD>('/attendance/settings', { method: 'PUT', body: { latitude: Number(latitude), longitude: Number(longitude), radius_meter: Number(radius) } });
      setOffice(data); await loadStatus(); await notify('success', 'Lokasi kantor tersimpan', `Radius presensi ${data.radius_presensi_meter} meter.`);
    } catch (error) { await notify('error', 'Gagal menyimpan lokasi', error instanceof Error ? error.message : 'Periksa kembali nilai koordinat.'); }
    finally { setOfficeBusy(false); }
  }

  async function locateMe() {
    if (!navigator.geolocation) { await notify('error', 'GPS tidak tersedia', 'Gunakan browser yang mendukung lokasi.'); return; }
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }));
      setLatitude(String(pos.coords.latitude)); setLongitude(String(pos.coords.longitude));
      await notify('info', 'Koordinat terisi', 'Pastikan perangkat berada di kantor, lalu simpan pengaturan.');
    } catch { await notify('error', 'Lokasi tidak dapat diakses', 'Izinkan akses lokasi di browser lalu coba lagi.'); }
  }

  async function saveHoliday(event: React.FormEvent) {
    event.preventDefault();
    setHolidaySaving(true);
    try {
      await api('/hari-libur', { method: 'POST', body: { tanggal: holidayDate, nama: holidayName, jenis: holidayKind } });
      setHolidayDate(''); setHolidayName('');
      await loadHolidays();
      await notify('success', 'Tanggal libur disimpan', 'Tanggal ini tidak akan memotong hitungan hari kerja.');
    } catch (error) {
      await notify('error', 'Gagal menyimpan tanggal libur', error instanceof Error ? error.message : 'Periksa tanggal dan nama.');
    } finally { setHolidaySaving(false); }
  }

  async function deleteHoliday(item: HariLiburRecord) {
    if (!(await confirmAction('Hapus tanggal libur?', `${item.tanggal} · ${item.nama}`, 'Ya, hapus'))) return;
    try {
      await api(`/hari-libur/${item.id}`, { method: 'DELETE' });
      await loadHolidays();
      await notify('success', 'Tanggal libur dihapus', 'Kalender dan perhitungan cuti sudah diperbarui.');
    } catch (error) { await notify('error', 'Gagal menghapus tanggal libur', error instanceof Error ? error.message : 'Silakan coba lagi.'); }
  }

  async function registerPasskey() {
    setPasskeyBusy(true);
    try {
      const challenge = await api<{ session_id: string; options: { publicKey: Record<string, unknown> } }>('/auth/passkeys/registration/options', { method: 'POST' });
      const credential = await createPasskey(challenge.options);
      await api('/auth/passkeys/registration/verify', { method: 'POST', headers: { 'X-Passkey-Session': challenge.session_id }, body: credential });
      await loadPasskeys();
      await notify('success', 'Passkey berhasil didaftarkan', 'Passkey ini dapat dipakai untuk login tanpa kata sandi.');
    } catch (error) {
      await notify('error', 'Pendaftaran passkey gagal', error instanceof Error ? error.message : 'Coba lagi pada perangkat yang mendukung biometrik atau kunci layar.');
    } finally { setPasskeyBusy(false); }
  }

  async function deletePasskey(item: PasskeyRecord) {
    if (!(await confirmAction('Hapus passkey ini?', 'Anda tidak dapat lagi menggunakan passkey ini untuk masuk.', 'Ya, hapus'))) return;
    try {
      await api(`/auth/passkeys/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      await loadPasskeys();
      await notify('success', 'Passkey dihapus', 'Passkey tidak lagi dapat digunakan untuk masuk.');
    } catch (error) { await notify('error', 'Gagal menghapus passkey', error instanceof Error ? error.message : 'Silakan coba lagi.'); }
  }

  async function closeCapture() {
    stopCamera(streamRef.current); streamRef.current = null; setWork(null); setChallenge(null); setMessage(''); setConsent(false); setBusy(false);
  }

  async function begin(action: Work) {
    if (action === 'daftar_wajah' && status?.biometrik_terdaftar) {
      if (!(await confirmAction('Daftarkan ulang wajah?', 'Template wajah lama akan diganti setelah pendaftaran baru selesai.', 'Lanjutkan'))) return;
    }
    setBusy(true);
    try {
      if (action !== 'daftar_wajah' && !status?.biometrik_terdaftar) throw new Error('Daftarkan wajah terlebih dahulu.');
      if (!status?.lokasi_terkonfigurasi) throw new Error('Lokasi kantor belum diatur oleh admin.');
      const c = await api<TantanganWajah>('/attendance/challenge', { method: 'POST', body: { aksi: action } });
      setWork(action); setChallenge(c); setStep(0); setMessage('Memuat kamera…');
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const stream = await startFrontCamera(videoRef.current!); streamRef.current = stream;
      setMessage('Posisikan wajah di tengah kamera.');
    } catch (error) { await notify('error', 'Tidak dapat memulai', error instanceof Error ? error.message : 'Coba lagi.'); setWork(null); setChallenge(null); }
    finally { setBusy(false); }
  }

  async function capture() {
    if (!work || !challenge || !videoRef.current) return;
    setBusy(true);
    const completed: string[] = [];
    try {
      if (work === 'daftar_wajah' && !consent) throw new Error('Centang persetujuan pemrosesan biometrik terlebih dahulu.');
      const baseline = await waitForStablePose(videoRef.current);
      for (let i = 0; i < challenge.urutan.length; i++) {
        const direction = challenge.urutan[i]; setStep(i); setMessage(`${directionLabel[direction]} (${i + 1}/${challenge.urutan.length})`);
        await waitForGesture(videoRef.current, baseline, direction);
        completed.push(direction);
        setMessage('Kembali menghadap kamera…');
        await waitForNeutral(videoRef.current, baseline);
      }
      setMessage('Memverifikasi wajah…');
      const descriptor = await getFaceDescriptor(videoRef.current);
      let payload: Record<string, unknown> = { challenge_id: challenge.id, completed_steps: completed, descriptor };
      if (work === 'daftar_wajah') {
        await api('/attendance/biometric', { method: 'POST', body: { ...payload, consent: true } });
      } else {
        setMessage('Memeriksa lokasi perangkat…');
        const location = await currentLocation();
        payload = { ...payload, ...location };
        await api(work === 'masuk' ? '/attendance/check-in' : '/attendance/check-out', { method: 'POST', body: payload });
      }
      await closeCapture(); await loadStatus();
      if (isAdmin) await loadAttendance();
      await notify('success', work === 'daftar_wajah' ? 'Pendaftaran berhasil' : 'Presensi berhasil', work === 'daftar_wajah' ? 'Wajah Anda sudah terdaftar.' : `${work === 'masuk' ? 'Waktu masuk' : 'Waktu pulang'} dicatat dalam WIB.`);
    } catch (error) {
      setMessage(''); await notify('error', 'Proses gagal', error instanceof Error ? error.message : 'Pastikan wajah dan lokasi terdeteksi, lalu coba lagi.');
      await closeCapture();
    } finally { setBusy(false); }
  }

  async function removeBiometric() {
    if (!(await confirmAction('Hapus pendaftaran wajah?', 'Anda harus mendaftar ulang sebelum dapat melakukan presensi.', 'Ya, hapus'))) return;
    try { await api('/attendance/biometric', { method: 'DELETE' }); await loadStatus(); await notify('success', 'Data biometrik dihapus', 'Anda dapat mendaftarkan wajah kembali kapan saja.'); }
    catch (error) { await notify('error', 'Gagal menghapus', error instanceof Error ? error.message : 'Coba lagi.'); }
  }

  const today = status?.presensi_hari_ini;
  const dateLabel = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">Kehadiran pegawai</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Presensi</h1>
          <p className="mt-1 text-sm text-slate-500">Verifikasi wajah dan lokasi untuk mencatat waktu kerja.</p>
        </div>
        <p className="text-sm text-slate-500">{dateLabel}</p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Login tanpa kata sandi</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">Passkey perangkat</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">Daftarkan sidik jari, Face ID, Windows Hello, atau PIN kunci layar perangkat ini. Passkey dapat dipakai untuk login dari mana saja; lokasi kantor hanya berlaku untuk presensi.</p>
          </div>
          <button type="button" disabled={passkeyBusy} onClick={() => void registerPasskey()} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">{passkeyBusy ? 'Memproses…' : 'Daftarkan passkey'}</button>
        </div>
        {passkeys.length > 0 ? <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {passkeys.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm"><span className="text-slate-700">Passkey · didaftarkan {new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(item.created_at))}</span><button type="button" onClick={() => void deletePasskey(item)} className="text-xs font-semibold text-rose-700 hover:underline">Hapus</button></li>)}
        </ul> : <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-500">Belum ada passkey terdaftar pada akun ini.</p>}
      </section>

      <section className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Verifikasi akun</p><h2 className="mt-1 text-lg font-semibold text-slate-900">Verifikasi wajah</h2></div>
            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${status?.biometrik_terdaftar ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}><span className={`h-1.5 w-1.5 rounded-full ${status?.biometrik_terdaftar ? 'bg-emerald-500' : 'bg-amber-500'}`} />{status?.biometrik_terdaftar ? 'Aktif' : 'Belum didaftarkan'}</span>
          </div>
          <p className="mt-3 max-w-lg text-sm leading-6 text-slate-600">Pendaftaran menyimpan template biometrik terenkripsi untuk mencocokkan wajah saat presensi. Foto dan video dari kamera tidak disimpan.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button disabled={busy || !status} onClick={() => begin('daftar_wajah')} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-45">{status?.biometrik_terdaftar ? 'Daftarkan ulang wajah' : 'Daftarkan wajah'}</button>
            {status?.biometrik_terdaftar && <button onClick={removeBiometric} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">Hapus data</button>}
          </div>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ringkasan hari ini</p><h2 className="mt-1 text-lg font-semibold text-slate-900">Waktu presensi</h2></div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status?.lokasi_terkonfigurasi ? 'bg-slate-100 text-slate-600' : 'bg-amber-50 text-amber-700'}`}>{status?.lokasi_terkonfigurasi ? `Radius ${status.radius_presensi_meter} m` : 'Lokasi kantor belum diatur'}</span>
          </div>
          <div className="mt-4 grid grid-cols-2 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50/70">
            <div className="px-4 py-3"><p className="text-xs font-medium text-slate-500">Masuk</p><p className="mt-1 text-base font-semibold text-slate-900">{today?.masuk_pada ? jakartaTime(today.masuk_pada) : 'Belum tercatat'}</p></div>
            <div className="px-4 py-3"><p className="text-xs font-medium text-slate-500">Pulang</p><p className="mt-1 text-base font-semibold text-slate-900">{today?.pulang_pada ? jakartaTime(today.pulang_pada) : 'Belum tercatat'}</p></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button disabled={busy || !status || !!today?.masuk_pada} onClick={() => begin('masuk')} className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40">Catat masuk</button>
            <button disabled={busy || !status || !today?.masuk_pada || !!today?.pulang_pada} onClick={() => begin('pulang')} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Catat pulang</button>
          </div>
        </article>
      </section>

      {work && <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Kamera</p><h2 className="mt-1 text-lg font-semibold text-slate-900">{actionLabel[work]}</h2><p className="mt-1 text-sm text-slate-500">Ikuti instruksi gerakan di samping kamera.</p></div><button disabled={busy} onClick={closeCapture} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">Tutup</button></div>
        <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,1fr)_280px]">
          <div className="overflow-hidden rounded-lg bg-slate-950"><video ref={videoRef} muted playsInline className="aspect-video w-full -scale-x-100 object-cover" /></div>
          <div className="space-y-4"><p className="rounded-lg border border-sky-100 bg-sky-50 p-3 text-sm font-medium text-sky-900">{message || (challenge ? directionLabel[challenge.urutan[step]] : 'Menyiapkan tantangan…')}</p>
            <ol className="space-y-2 text-sm text-slate-600">{challenge?.urutan.map((d, i) => <li key={`${d}-${i}`} className={`flex items-center gap-3 rounded-md px-2 py-1.5 ${i === step ? 'bg-slate-100 font-semibold text-slate-900' : ''}`}><span className="text-xs tabular-nums text-slate-400">0{i + 1}</span>{directionLabel[d]}</li>)}</ol>
            {work === 'daftar_wajah' && <label className="flex gap-2 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-600"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-4 w-4 rounded border-slate-300 text-sky-700" />Saya setuju data biometrik wajah diproses untuk verifikasi presensi dan disimpan terenkripsi. Saya dapat menghapus pendaftaran ini.</label>}
            <button onClick={capture} disabled={busy || !challenge || (work === 'daftar_wajah' && !consent)} className="w-full rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-45">{busy ? 'Memproses…' : 'Mulai verifikasi'}</button>
          </div>
        </div>
      </section>}

      {isAdmin && <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-5 py-5 sm:px-6">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Admin · {office?.nama ?? user?.opd?.nama}</p><h2 className="mt-1 text-lg font-semibold text-slate-900">Lokasi kantor</h2><p className="mt-1 max-w-2xl text-sm leading-5 text-slate-500">Tentukan titik acuan dan radius presensi. Ambil koordinat saat perangkat berada di kantor.</p></div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status?.lokasi_terkonfigurasi ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{status?.lokasi_terkonfigurasi ? 'Lokasi aktif' : 'Perlu konfigurasi'}</span>
        </div>
        <p className="mx-5 mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-5 text-amber-900 sm:mx-6">Catatan keamanan: waktu dicatat server, tetapi lokasi GPS dan pemeriksaan gerakan wajah berasal dari browser sehingga belum membuktikan perangkat atau kamera asli. Gunakan presensi ini sebagai pilot, bukan satu-satunya bukti kehadiran, sampai verifikasi tepercaya terpasang.</p>
        <div className="p-5 sm:p-6">
          <form onSubmit={saveOffice} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_180px_auto] xl:items-end">
            <label className="block text-xs font-semibold text-slate-600">Latitude<input required type="number" step="any" min="-90" max="90" value={latitude} onChange={(e) => setLatitude(e.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none transition focus:border-sky-600 focus:ring-2 focus:ring-sky-100" /></label>
            <label className="block text-xs font-semibold text-slate-600">Longitude<input required type="number" step="any" min="-180" max="180" value={longitude} onChange={(e) => setLongitude(e.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none transition focus:border-sky-600 focus:ring-2 focus:ring-sky-100" /></label>
            <label className="block text-xs font-semibold text-slate-600">Radius <span className="font-normal text-slate-400">(meter)</span><input required type="number" min="10" max="5000" value={radius} onChange={(e) => setRadius(e.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none transition focus:border-sky-600 focus:ring-2 focus:ring-sky-100" /></label>
            <div className="flex gap-2"><button type="button" onClick={locateMe} className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">Ambil GPS</button><button disabled={officeBusy} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">{officeBusy ? 'Menyimpan…' : 'Simpan'}</button></div>
          </form>
        </div>
        <div className="border-t border-slate-200 px-5 py-5 sm:px-6">
          <div className="mb-4"><h3 className="font-semibold text-slate-900">Kalender libur OPD</h3><p className="mt-1 text-sm text-slate-500">Tambahkan hari libur nasional atau cuti bersama terbaru. Tanggal tambahan ini dipakai pada kalender pengajuan dan hitungan hari kerja.</p></div>
          <form onSubmit={saveHoliday} className="grid gap-3 sm:grid-cols-[180px_1fr_190px_auto] sm:items-end">
            <label className="text-xs font-semibold text-slate-600">Tanggal<input type="date" required value={holidayDate} onChange={(event) => setHolidayDate(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900" /></label>
            <label className="text-xs font-semibold text-slate-600">Nama hari libur<input required maxLength={120} value={holidayName} onChange={(event) => setHolidayName(event.target.value)} placeholder="Contoh: Cuti bersama Idulfitri" className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900" /></label>
            <label className="text-xs font-semibold text-slate-600">Jenis<select value={holidayKind} onChange={(event) => setHolidayKind(event.target.value as typeof holidayKind)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"><option>Libur nasional</option><option>Cuti bersama</option></select></label>
            <button disabled={holidaySaving || !holidayDate || !holidayName.trim()} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{holidaySaving ? 'Menyimpan…' : 'Simpan tanggal'}</button>
          </form>
          {holidays.length > 0 && <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {holidays.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm"><span><strong className="text-slate-800">{item.tanggal}</strong><span className="ml-2 text-slate-700">{item.nama}</span><span className="ml-2 text-xs text-slate-500">{item.jenis}</span></span><button type="button" onClick={() => deleteHoliday(item)} className="text-xs font-semibold text-rose-700 hover:underline">Hapus</button></li>)}
          </ul>}
        </div>
        <div className="border-t border-slate-200">
          <div className="flex flex-wrap items-end justify-between gap-3 px-5 py-4 sm:px-6"><div><h3 className="font-semibold text-slate-900">Catatan presensi</h3><p className="mt-0.5 text-sm text-slate-500">{attendanceList.length} pegawai tercatat pada tanggal ini</p></div><label className="text-xs font-semibold text-slate-600">Tanggal<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900" /></label></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-y border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 sm:px-6">Pegawai</th><th className="px-4 py-3">Masuk</th><th className="px-4 py-3">Jarak</th><th className="px-4 py-3">Pulang</th><th className="px-4 py-3">Jarak</th></tr></thead><tbody className="divide-y divide-slate-100">{attendanceList.map((a) => <tr key={a.id} className="transition hover:bg-slate-50"><td className="px-5 py-3 font-medium text-slate-800 sm:px-6">{a.nama_pegawai}</td><td className="px-4 py-3 tabular-nums text-slate-600">{a.masuk_pada ? jakartaTime(a.masuk_pada) : '—'}</td><td className="px-4 py-3 tabular-nums text-slate-500">{a.masuk_jarak_kantor_meter == null ? '—' : `${Math.round(a.masuk_jarak_kantor_meter)} m`}</td><td className="px-4 py-3 tabular-nums text-slate-600">{a.pulang_pada ? jakartaTime(a.pulang_pada) : '—'}</td><td className="px-4 py-3 tabular-nums text-slate-500">{a.pulang_jarak_kantor_meter == null ? '—' : `${Math.round(a.pulang_jarak_kantor_meter)} m`}</td></tr>)}{attendanceList.length === 0 && <tr><td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">Tidak ada catatan untuk tanggal ini.</td></tr>}</tbody></table></div>
        </div>
      </section>}
    </div>
  );
}

function currentLocation(): Promise<Geo> {
  if (!navigator.geolocation) return Promise.reject(new Error('Browser tidak menyediakan GPS.'));
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition((p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy_meter: p.coords.accuracy }), () => reject(new Error('Lokasi GPS tidak dapat diakses. Izinkan akses lokasi lalu coba lagi.')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }));
}

async function waitForStablePose(video: HTMLVideoElement): Promise<HeadPose> {
  let pose: HeadPose | null = null;
  for (let i = 0; i < 12; i++) { pose = await getHeadPose(video); if (pose && pose.eyeAspectRatio > 0.14) return pose; await pause(300); }
  throw new Error('Tidak menemukan satu wajah dengan jelas. Atur pencahayaan dan posisikan wajah di tengah.');
}
async function waitForGesture(video: HTMLVideoElement, baseline: HeadPose, direction: string) {
  for (let i = 0; i < 60; i++) {
    const p = await getHeadPose(video);
    if (p && (direction === 'kiri' ? p.noseX - baseline.noseX > 0.13 : direction === 'kanan' ? p.noseX - baseline.noseX < -0.13 : direction === 'atas' ? p.noseY - baseline.noseY < -0.045 : direction === 'bawah' ? p.noseY - baseline.noseY > 0.045 : p.eyeAspectRatio < Math.min(0.14, baseline.eyeAspectRatio * 0.55))) return;
    await pause(220);
  }
  throw new Error(`Gerakan “${directionLabel[direction]}” belum terdeteksi. Coba lagi dengan gerakan lebih jelas.`);
}
async function waitForNeutral(video: HTMLVideoElement, baseline: HeadPose) {
  for (let i = 0; i < 30; i++) { const p = await getHeadPose(video); if (p && Math.abs(p.noseX - baseline.noseX) < 0.07 && Math.abs(p.noseY - baseline.noseY) < 0.035 && p.eyeAspectRatio > baseline.eyeAspectRatio * 0.72) return; await pause(200); }
  throw new Error('Kembalikan wajah ke posisi tengah sebelum melanjutkan.');
}
const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
