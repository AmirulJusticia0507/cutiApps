import type { Metadata, Viewport } from 'next';
import 'sweetalert2/dist/sweetalert2.min.css';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';

export const metadata: Metadata = {
  applicationName: 'Cuti Pegawai',
  title: {
    default: 'Aplikasi Pengajuan Cuti Pegawai',
    template: '%s | Cuti Pegawai',
  },
  description: 'Sistem pengajuan, verifikasi, dan pelaporan cuti pegawai',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Cuti Pegawai',
  },
  icons: {
    icon: [{ url: '/favicon.png', type: 'image/png' }],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#0284c7',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

// Ekstensi browser "Fusion Text Generator" menyuntikkan node Vue ke dalam <body>
// sebelum React hydrate sehingga memicu hydration mismatch. `suppressHydrationWarning`
// hanya menangani atribut pada elemen, bukan node anak tambahan, jadi node ekstensi
// dibersihkan lebih dulu sebelum hydration berjalan.
const EXTENSION_NODE_CLEANUP = `
(function () {
  try {
    var selector = '#fusion-text-generator, .fusion-scope[data-v-app]';
    function isExtensionNode(node) {
      return node && node.nodeType === 1 && node.matches && node.matches(selector);
    }
    function clean(root) {
      if (isExtensionNode(root)) { root.remove(); return; }
      if (root && root.querySelectorAll) {
        root.querySelectorAll(selector).forEach(function (el) { el.remove(); });
      }
    }
    function cleanAdded(node) {
      if (!node || node.nodeType !== 1) return;
      if (isExtensionNode(node)) { node.remove(); return; }
      if (node.querySelectorAll) {
        node.querySelectorAll(selector).forEach(function (el) { el.remove(); });
      }
    }
    function start() {
      clean(document);
      if (typeof MutationObserver === 'undefined') return;
      var observer = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            cleanAdded(added[j]);
          }
        }
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
      window.addEventListener('load', function () {
        setTimeout(function () { clean(document); observer.disconnect(); }, 5000);
      }, { once: true });
    }
    start();
  } catch (e) {}
})();
`;

const INITIAL_THEME = `
(function () {
  try {
    var saved = localStorage.getItem('cutiapps_theme');
    var dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.classList.toggle('dark', dark);
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: INITIAL_THEME }} />
        <script dangerouslySetInnerHTML={{ __html: EXTENSION_NODE_CLEANUP }} />
      </head>
      <body
        className="min-h-screen bg-slate-50 text-slate-800 antialiased"
        suppressHydrationWarning
      >
        <AuthProvider>{children}</AuthProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
