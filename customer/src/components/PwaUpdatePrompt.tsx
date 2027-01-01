import { useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export default function PwaUpdatePrompt() {
  const [updating, setUpdating] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    onRegisteredSW: (_serviceWorkerUrl, registration) => {
      if (!registration) return;
      registrationRef.current = registration;
      void registration.update().catch((error: unknown) => {
        console.error('Failed to check for an app update:', error);
      });
    },
    onRegisterError: (error) => {
      console.error('Failed to register the app service worker:', error);
    },
  });

  useEffect(() => {
    const checkForUpdate = () => {
      const registration = registrationRef.current;
      if (!registration || document.visibilityState !== 'visible') return;

      void registration.update().catch((error: unknown) => {
        console.error('Failed to check for an app update:', error);
      });
    };

    window.addEventListener('focus', checkForUpdate);
    document.addEventListener('visibilitychange', checkForUpdate);
    const updateCheckTimer = window.setInterval(checkForUpdate, 30_000);

    return () => {
      window.removeEventListener('focus', checkForUpdate);
      document.removeEventListener('visibilitychange', checkForUpdate);
      window.clearInterval(updateCheckTimer);
    };
  }, []);

  if (!needRefresh) return null;

  const applyUpdate = async () => {
    setUpdating(true);
    try {
      await updateServiceWorker(true);
    } catch (error) {
      setUpdating(false);
      console.error('Failed to apply the app update:', error);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-20 z-[100] rounded-2xl border border-emerald-400/30 bg-zinc-900 p-4 text-zinc-100 shadow-2xl sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[calc(100%-2rem)] sm:max-w-sm"
    >
      <div className="flex items-start gap-3">
        <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">App update available</p>
          <p className="mt-1 text-xs text-zinc-400">Update now to load the latest version.</p>
          <button
            type="button"
            onClick={() => void applyUpdate()}
            disabled={updating}
            className="mt-3 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            {updating ? 'Updating...' : 'Update app'}
          </button>
        </div>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="Dismiss update prompt"
          className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
