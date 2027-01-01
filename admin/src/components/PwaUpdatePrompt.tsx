import { useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

let updateCheckTimer: number | undefined;

export default function PwaUpdatePrompt() {
  const [updating, setUpdating] = useState(false);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_serviceWorkerUrl, registration) => {
      if (!registration || updateCheckTimer !== undefined) return;
      const checkForUpdate = () => {
        if (document.visibilityState === 'visible') {
          void registration.update().catch((error: unknown) => {
            console.error('Failed to check for an app update:', error);
          });
        }
      };
      window.addEventListener('focus', checkForUpdate);
      document.addEventListener('visibilitychange', checkForUpdate);
      updateCheckTimer = window.setInterval(checkForUpdate, 60_000);
    },
    onRegisterError: (error) => {
      console.error('Failed to register the app service worker:', error);
    },
  });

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
      className="fixed bottom-4 right-4 z-[100] w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-indigo-400/30 bg-slate-900 p-4 text-slate-100 shadow-2xl"
    >
      <div className="flex items-start gap-3">
        <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-indigo-400" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">App update available</p>
          <p className="mt-1 text-xs text-slate-400">Update now to load the latest version.</p>
          <button
            type="button"
            onClick={() => void applyUpdate()}
            disabled={updating}
            className="mt-3 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {updating ? 'Updating...' : 'Update app'}
          </button>
        </div>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="Dismiss update prompt"
          className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
