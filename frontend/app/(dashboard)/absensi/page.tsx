'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { api, type OPD, type Presensi, type PresensiStatus, type TantanganWajah } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ROLE_ADMIN } from '@/lib/format';
import { confirmAction, notify } from '@/lib/notify';
import { getFaceDescriptor, getHeadPose, startFrontCamera, stopCamera, type HeadPose } from '@/lib/face';

type Work = 'daftar_wajah' | 'masuk' | 'pulang';
type Geo = { latitude: number; longitude: number; accuracy_meter: number };
const actionLabel: Record<Work, string> = { daftar_wajah: 'Pendaftaran wajah', masuk: 'Presensi Masuk', pulang: 'Presensi Pulang' };
const directionLabel: Record<string, string> = { kiri: 'Menoleh ke kiri', kanan: 'Menoleh ke kanan', atas: 'Arahkan wajah ke atas', bawah: 'Arahkan wajah ke bawah' };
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

  useEffect(() => { loadStatus().catch((e) => notify('error', 'Gagal memuat presensi', e.message)); }, [loadStatus]);
  useEffect(() => { if (isAdmin) loadOffice().catch((e) => notify('error', 'Gagal memuat lokasi kantor', e.message)); }, [isAdmin, loadOffice]);
  useEffect(() => { if (isAdmin) loadAttendance().catch((e) => notify('error', 'Gagal memuat daftar presensi', e.message)); }, [isAdmin, loadAttendance]);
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
  return <div className="mx-auto max-w-5xl space-y-6">
    <div><h1 className="text-2xl font-bold text-slate-900">Presensi</h1><p className="mt-1 text-sm text-slate-500">Verifikasi wajah, lokasi kantor, dan waktu presensi.</p></div>

    <section className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-800">Status biometrik</h2>
        <p className={`mt-2 text-sm font-medium ${status?.biometrik_terdaftar ? 'text-emerald-700' : 'text-amber-700'}`}>{status?.biometrik_terdaftar ? 'Wajah sudah terdaftar' : 'Wajah belum terdaftar'}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button disabled={busy || !status} onClick={() => begin('daftar_wajah')} className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{status?.biometrik_terdaftar ? 'Daftarkan ulang' : 'Daftarkan wajah'}</button>
          {status?.biometrik_terdaftar && <button onClick={removeBiometric} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Hapus data wajah</button>}
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">Template matematis wajah disimpan terenkripsi untuk pencocokan presensi. Foto/video kamera tidak disimpan. Pendaftaran memerlukan persetujuan Anda.</p>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-800">Presensi hari ini</h2>
        <div className="mt-3 space-y-2 text-sm"><p>Masuk: <strong>{jakartaTime(today?.masuk_pada)}</strong></p><p>Pulang: <strong>{jakartaTime(today?.pulang_pada)}</strong></p><p className="text-slate-500">Radius kantor: {status?.radius_presensi_meter ?? '—'} m</p></div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button disabled={busy || !status || !!today?.masuk_pada} onClick={() => begin('masuk')} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Presensi Masuk</button>
          <button disabled={busy || !status || !today?.masuk_pada || !!today?.pulang_pada} onClick={() => begin('pulang')} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Presensi Pulang</button>
        </div>
      </div>
    </section>

    {work && <section className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-slate-800">{actionLabel[work]}</h2><p className="text-sm text-slate-500">Ikuti gerakan yang muncul di bawah kamera.</p></div><button disabled={busy} onClick={closeCapture} className="rounded-lg border px-3 py-1.5 text-sm">Tutup</button></div>
      <div className="mt-4 grid gap-5 md:grid-cols-[minmax(0,1fr)_280px]">
        <div className="overflow-hidden rounded-xl bg-slate-950"><video ref={videoRef} muted playsInline className="aspect-video w-full -scale-x-100 object-cover" /></div>
        <div className="space-y-3"><p className="rounded-lg bg-sky-50 p-3 text-sm font-semibold text-sky-800">{message || (challenge ? directionLabel[challenge.urutan[step]] : 'Menyiapkan tantangan…')}</p>
          <ol className="space-y-1 text-sm text-slate-600">{challenge?.urutan.map((d, i) => <li key={`${d}-${i}`} className={i === step ? 'font-semibold text-sky-700' : ''}>{i + 1}. {directionLabel[d]}</li>)}</ol>
          {work === 'daftar_wajah' && <label className="flex gap-2 text-xs leading-5 text-slate-600"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />Saya setuju data biometrik wajah diproses untuk verifikasi presensi dan disimpan terenkripsi. Saya dapat menghapus pendaftaran ini.</label>}
          <button onClick={capture} disabled={busy || !challenge || (work === 'daftar_wajah' && !consent)} className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Memproses…' : 'Mulai verifikasi'}</button>
        </div>
      </div>
    </section>}

    {isAdmin && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-semibold text-slate-800">Pengaturan lokasi kantor · {office?.nama ?? user?.opd?.nama}</h2><p className="mt-1 text-sm text-slate-500">Admin mengatur titik kantor dan radius yang diizinkan. Gunakan GPS saat perangkat berada di kantor.</p>
      <form onSubmit={saveOffice} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-medium text-slate-600">Latitude<input required type="number" step="any" min="-90" max="90" value={latitude} onChange={(e) => setLatitude(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">Longitude<input required type="number" step="any" min="-180" max="180" value={longitude} onChange={(e) => setLongitude(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">Radius (meter)<input required type="number" min="10" max="5000" value={radius} onChange={(e) => setRadius(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" /></label>
        <div className="flex items-end gap-2"><button type="button" onClick={locateMe} className="rounded-lg border px-3 py-2 text-sm">GPS saya</button><button disabled={officeBusy} className="rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{officeBusy ? 'Menyimpan…' : 'Simpan lokasi'}</button></div>
      </form>
      <div className="mt-6 flex flex-wrap items-end gap-3"><label className="text-xs font-medium text-slate-600">Tanggal laporan<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block rounded-lg border px-3 py-2 text-sm" /></label><span className="text-sm text-slate-500">{attendanceList.length} catatan pada tanggal ini</span></div>
      <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Pegawai</th><th className="px-3 py-2">Masuk</th><th className="px-3 py-2">Jarak</th><th className="px-3 py-2">Pulang</th><th className="px-3 py-2">Jarak</th></tr></thead><tbody className="divide-y">{attendanceList.map((a) => <tr key={a.id}><td className="px-3 py-2 font-medium">{a.nama_pegawai}</td><td className="px-3 py-2">{jakartaTime(a.masuk_pada)}</td><td className="px-3 py-2">{a.masuk_jarak_kantor_meter == null ? '—' : `${Math.round(a.masuk_jarak_kantor_meter)} m`}</td><td className="px-3 py-2">{jakartaTime(a.pulang_pada)}</td><td className="px-3 py-2">{a.pulang_jarak_kantor_meter == null ? '—' : `${Math.round(a.pulang_jarak_kantor_meter)} m`}</td></tr>)}{attendanceList.length === 0 && <tr><td colSpan={5} className="px-3 py-5 text-center text-slate-400">Belum ada catatan presensi.</td></tr>}</tbody></table></div>
    </section>}
  </div>;
}

function currentLocation(): Promise<Geo> {
  if (!navigator.geolocation) return Promise.reject(new Error('Browser tidak menyediakan GPS.'));
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition((p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy_meter: p.coords.accuracy }), () => reject(new Error('Lokasi GPS tidak dapat diakses. Izinkan akses lokasi lalu coba lagi.')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }));
}

async function waitForStablePose(video: HTMLVideoElement): Promise<HeadPose> {
  let pose: HeadPose | null = null;
  for (let i = 0; i < 12; i++) { pose = await getHeadPose(video); if (pose) return pose; await pause(300); }
  throw new Error('Tidak menemukan satu wajah dengan jelas. Atur pencahayaan dan posisikan wajah di tengah.');
}
async function waitForGesture(video: HTMLVideoElement, baseline: HeadPose, direction: string) {
  for (let i = 0; i < 60; i++) {
    const p = await getHeadPose(video);
    if (p && (direction === 'kiri' ? p.noseX - baseline.noseX > 0.13 : direction === 'kanan' ? p.noseX - baseline.noseX < -0.13 : direction === 'atas' ? p.noseY - baseline.noseY < -0.045 : p.noseY - baseline.noseY > 0.045)) return;
    await pause(220);
  }
  throw new Error(`Gerakan “${directionLabel[direction]}” belum terdeteksi. Coba lagi dengan gerakan lebih jelas.`);
}
async function waitForNeutral(video: HTMLVideoElement, baseline: HeadPose) {
  for (let i = 0; i < 30; i++) { const p = await getHeadPose(video); if (p && Math.abs(p.noseX - baseline.noseX) < 0.07 && Math.abs(p.noseY - baseline.noseY) < 0.035) return; await pause(200); }
  throw new Error('Kembalikan wajah ke posisi tengah sebelum melanjutkan.');
}
const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
