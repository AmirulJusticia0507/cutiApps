import type { Metadata } from 'next';
import Link from 'next/link';
import { ThemeToggle } from '@/components/ThemeToggle';

export const metadata: Metadata = {
  title: 'Offline',
  description: 'Anda sedang tidak terhubung ke internet.',
};

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mb-5 flex justify-end"><ThemeToggle compact /></div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/icons/icon-192.png"
          alt="Cuti Pegawai"
          width={80}
          height={80}
          className="mx-auto rounded-2xl"
        />
        <h1 className="mt-5 text-xl font-bold text-slate-900">Anda sedang offline</h1>
        <p className="mt-2 text-sm text-slate-500">
          Koneksi internet tidak tersedia. Periksa jaringan Anda, lalu coba muat ulang
          halaman.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-700"
        >
          Coba lagi
        </Link>
      </div>
    </main>
  );
}
