'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

type Captcha = { question: string; token: string };

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [nip, setNip] = useState('');
  const [password, setPassword] = useState('');
  const [captcha, setCaptcha] = useState<Captcha | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const refreshCaptcha = useCallback(async () => {
    setCaptchaAnswer('');
    try {
      setCaptcha(await api<Captcha>('/auth/captcha'));
    } catch {
      setCaptcha(null);
      setError('CAPTCHA tidak dapat dimuat. Periksa koneksi lalu coba lagi.');
    }
  }, []);

  useEffect(() => {
    void refreshCaptcha();
  }, [refreshCaptcha]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!captcha || !/^\d+$/.test(captchaAnswer)) {
      setError('Jawab CAPTCHA terlebih dahulu.');
      return;
    }
    setLoading(true);
    try {
      await login(nip.trim(), password, captcha.token, Number(captchaAnswer));
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk');
      void refreshCaptcha();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Panel brand */}
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-sky-700 via-sky-600 to-indigo-700 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div>
          <div className="mb-6 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-2xl">
            🗓️
          </div>
          <h1 className="text-3xl font-bold leading-tight">
            Aplikasi Pengajuan
            <br />
            Cuti Pegawai
          </h1>
          <p className="mt-4 max-w-sm text-sky-100">
            Kelola pengajuan, verifikasi, dan laporan cuti pegawai dalam satu
            sistem yang terintegrasi.
          </p>
        </div>
        <ul className="space-y-3 text-sm text-sky-100">
          <li className="flex items-center gap-2">✓ Hitung hari cuti otomatis</li>
          <li className="flex items-center gap-2">✓ Validasi sisa kuota</li>
          <li className="flex items-center gap-2">✓ Verifikasi & lampiran PDF</li>
        </ul>
      </div>

      {/* Form login */}
      <div className="flex items-center justify-center px-6 py-12">
        <form onSubmit={onSubmit} className="w-full max-w-sm">
          <h2 className="text-2xl font-bold text-slate-900">Masuk</h2>
          <p className="mt-1 text-sm text-slate-500">
            Gunakan NIP dan password Anda.
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          <label className="mt-6 block text-sm font-medium text-slate-700">
            NIP
            <input
              value={nip}
              onChange={(e) => setNip(e.target.value)}
              required
              inputMode="numeric"
              autoComplete="username"
              placeholder="Contoh: 199401302019021001"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            />
          </label>

          <label className="mt-4 block text-sm font-medium text-slate-700">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              placeholder="Password awal = 8 digit pertama NIP"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            />
          </label>

          <div className="mt-4">
            <label className="block text-sm font-medium text-slate-700" htmlFor="captcha">
              Berapa hasil {captcha?.question ?? '…'}?
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="captcha"
                value={captchaAnswer}
                onChange={(e) => setCaptchaAnswer(e.target.value)}
                required
                inputMode="numeric"
                placeholder="Jawaban"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
              />
              <button type="button" onClick={() => void refreshCaptcha()} className="rounded-lg border border-slate-300 px-3 text-sm text-slate-600 hover:bg-slate-50">
                Ganti
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-6 w-full rounded-lg bg-sky-600 px-4 py-2.5 font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Memproses…' : 'Masuk'}
          </button>

          <p className="mt-6 text-center text-xs text-slate-400">
            Password awal untuk semua akun adalah 8 digit pertama NIP. Ubah password lewat menu profil setelah masuk.
          </p>
        </form>
      </div>
    </div>
  );
}
