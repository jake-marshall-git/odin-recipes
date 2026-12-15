import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto flex max-w-md items-center gap-2.5 rounded-xl border border-amber-700/30 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-zinc-50 shadow-lg sm:left-auto sm:right-6"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
      <span>Offline mode — saved recipes are ready. Connect to import URLs or push to GitHub.</span>
    </div>
  );
}
