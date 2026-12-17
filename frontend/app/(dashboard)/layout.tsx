'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useAuth } from '@/lib/auth';
import { opdLabel, opdSingkatan, ROLE_ADMIN, roleLabel } from '@/lib/format';
import InstallAppButton from '@/components/InstallAppButton';
import { ChangePasswordModal } from '@/components/ChangePasswordModal';
import { PasswordHistoryModal } from '@/components/PasswordHistoryModal';
import { ThemeToggle } from '@/components/ThemeToggle';

type NavIconName = 'dashboard' | 'leave' | 'attendance' | 'check' | 'people' | 'report';
type NavItem = { href: string; label: string; icon: NavIconName; adminOnly?: boolean };

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/pengajuan', label: 'Pengajuan Cuti', icon: 'leave' },
  { href: '/absensi', label: 'Presensi', icon: 'attendance' },
  { href: '/verifikasi', label: 'Verifikasi Cuti', icon: 'check', adminOnly: true },
  { href: '/pegawai', label: 'Master Pegawai', icon: 'people', adminOnly: true },
  { href: '/laporan', label: 'Laporan Cuti', icon: 'report' },
];

function NavIcon({ name }: { name: NavIconName }) {
  const paths: Record<NavIconName, React.ReactNode> = {
    dashboard: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></>,
    leave: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
    attendance: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    check: <><path d="m9 12 2 2 4-4" /><circle cx="12" cy="12" r="9" /></>,
    people: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
    report: <><path d="M3 3v18h18" /><path d="m7 14 4-4 4 4 6-7" /></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] shrink-0">{paths[name]}</svg>;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)');
    const resetMobileSidebar = (event: MediaQueryListEvent) => {
      if (!event.matches) setSidebarCollapsed(false);
    };
    desktop.addEventListener('change', resetMobileSidebar);
    return () => desktop.removeEventListener('change', resetMobileSidebar);
  }, []);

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
        className={`fixed inset-y-0 left-0 z-40 transform bg-slate-900 text-slate-300 transition-all print:hidden lg:static lg:translate-x-0 ${sidebarCollapsed ? 'w-[76px]' : 'w-64'} ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className={`flex h-16 items-center border-b border-white/10 ${sidebarCollapsed ? 'justify-center px-2' : 'gap-2 px-5'}`}>
          <span className="text-xl">🗓️</span>
          {!sidebarCollapsed && <span className="font-semibold text-white">Cuti Pegawai</span>}
        </div>
        <div className={`hidden px-3 pt-2 lg:flex ${sidebarCollapsed ? 'justify-center' : 'justify-end'}`}>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((current) => !current)}
            aria-label={sidebarCollapsed ? 'Buka sidebar' : 'Ciutkan sidebar'}
            aria-pressed={sidebarCollapsed}
            title={sidebarCollapsed ? 'Buka sidebar' : 'Ciutkan sidebar'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              {sidebarCollapsed ? <path d="m8 4 6 6-6 6" /> : <path d="m12 4-6 6 6 6" />}
            </svg>
          </button>
        </div>
        <nav className="space-y-1 p-3">
          {items.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                title={sidebarCollapsed ? item.label : undefined}
                aria-label={item.label}
                className={`flex items-center rounded-lg py-2.5 text-sm font-medium transition ${sidebarCollapsed ? 'justify-center px-3' : 'gap-3 px-3'} ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <NavIcon name={item.icon} />
                {!sidebarCollapsed && <span className="whitespace-nowrap">{item.label}</span>}
              </Link>
            );
          })}
        </nav>
        <div className={`absolute bottom-0 w-full border-t border-white/10 p-4 text-xs text-slate-400 ${sidebarCollapsed ? 'text-center' : ''}`} title={sidebarCollapsed ? `Login sebagai ${roleLabel(user.role)}` : undefined}>
          {sidebarCollapsed ? <span className="font-semibold text-white">{roleLabel(user.role).slice(0, 1)}</span> : <>Login sebagai<div className="mt-1 font-medium text-white">{roleLabel(user.role)}</div></>}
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

          <div className="ml-auto flex items-center gap-3">
            <ThemeToggle compact />
            <div className="relative">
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
          </div>
        </header>

        <main className="flex-1 p-4 print:p-0 lg:p-8">{children}</main>
      </div>

      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      <PasswordHistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </div>
  );
}
