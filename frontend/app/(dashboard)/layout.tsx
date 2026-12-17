'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useAuth } from '@/lib/auth';
import { opdLabel, opdSingkatan, ROLE_ADMIN, roleLabel } from '@/lib/format';
import InstallAppButton from '@/components/InstallAppButton';
import { ChangePasswordModal } from '@/components/ChangePasswordModal';
import { PasswordHistoryModal } from '@/components/PasswordHistoryModal';

type NavItem = { href: string; label: string; icon: string; adminOnly?: boolean };

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: '🏠' },
  { href: '/pengajuan', label: 'Pengajuan Cuti', icon: '📝' },
  { href: '/absensi', label: 'Presensi', icon: '📍' },
  { href: '/verifikasi', label: 'Verifikasi Cuti', icon: '✅', adminOnly: true },
  { href: '/pegawai', label: 'Master Pegawai', icon: '👥', adminOnly: true },
  { href: '/laporan', label: 'Laporan Cuti', icon: '📊' },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  // Rute khusus admin tidak boleh terbuka lewat URL langsung oleh pegawai.
  const adminBlocked =
    !!user && user.role !== ROLE_ADMIN && NAV.some((n) => n.adminOnly && n.href === pathname);

  useEffect(() => {
    if (adminBlocked) router.replace('/dashboard');
  }, [adminBlocked, router]);

  if (loading || !user || adminBlocked) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        Memuat…
      </div>
    );
  }

  const isAdmin = user.role === ROLE_ADMIN;
  const items = NAV.filter((n) => !n.adminOnly || isAdmin);

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform bg-slate-900 text-slate-300 transition-transform print:hidden lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center gap-2 border-b border-white/10 px-5">
          <span className="text-xl">🗓️</span>
          <span className="font-semibold text-white">Cuti Pegawai</span>
        </div>
        <nav className="space-y-1 p-3">
          {items.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span>{item.icon}</span>
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="absolute bottom-0 w-full border-t border-white/10 p-4 text-xs text-slate-400">
          Login sebagai
          <div className="mt-1 font-medium text-white">{roleLabel(user.role)}</div>
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 print:hidden lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 print:hidden lg:px-8">
          <button
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Buka menu"
          >
            ☰
          </button>
          <div className="hidden text-sm text-slate-500 lg:block" title={user.opd?.nama}>
            {opdSingkatan(user.opd)}
          </div>

          <div className="relative ml-auto">
            <button
              onClick={() => setProfileOpen((v) => !v)}
              className="flex items-center gap-3 rounded-full py-1 pl-1 pr-3 transition hover:bg-slate-100"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-600 text-sm font-semibold text-white">
                {user.nama.charAt(0)}
              </span>
              <span className="hidden text-left sm:block">
                <span className="block text-sm font-medium text-slate-800">{user.nama}</span>
                <span className="block text-xs text-slate-500">{roleLabel(user.role)}</span>
              </span>
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                <div className="border-b border-slate-100 px-4 py-3">
                  <p className="text-sm font-semibold text-slate-800">{user.nama}</p>
                  <p className="text-xs text-slate-500">WA: {user.nomor_wa}</p>
                  <p className="text-xs text-slate-500">{opdLabel(user.opd)}</p>
                  <p className="mt-1 text-xs font-medium text-sky-600">
                    Sisa kuota CT: {user.sisa_kuota_ct} hari
                  </p>
                </div>
                <InstallAppButton />
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    setPasswordOpen(true);
                  }}
                  className="flex w-full items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-700 transition hover:bg-slate-50"
                >
                  🔑 Ubah Password
                </button>
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    setHistoryOpen(true);
                  }}
                  className="flex w-full items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-700 transition hover:bg-slate-50"
                >
                  🕘 Riwayat Password
                </button>
                <button
                  onClick={logout}
                  className="flex w-full items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm text-rose-600 transition hover:bg-rose-50"
                >
                  ⏻ Keluar
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 print:p-0 lg:p-8">{children}</main>
      </div>

      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      <PasswordHistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </div>
  );
}
