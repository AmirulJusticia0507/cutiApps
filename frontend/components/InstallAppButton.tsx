'use client';

import { useEffect, useState } from 'react';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export default function InstallAppButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches) return;

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferredPrompt(null);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!deferredPrompt) return null;

  const install = async () => {
    const prompt = deferredPrompt;
    setDeferredPrompt(null);
    await prompt.prompt();
    await prompt.userChoice;
  };

  return (
    <button
      type="button"
      onClick={install}
      className="flex w-full items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm font-medium text-sky-700 transition hover:bg-sky-50"
    >
      ⬇️ Install Aplikasi
    </button>
  );
}
