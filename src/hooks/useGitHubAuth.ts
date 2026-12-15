import { useCallback, useEffect, useState } from 'react';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';

export interface GitHubAuthState {
  connected: boolean;
  username: string | null;
}

export function useGitHubAuth() {
  const [auth, setAuth] = useState<GitHubAuthState>({
    connected: false,
    username: null,
  });
  const [disconnecting, setDisconnecting] = useState(false);

  const refreshStatus = useCallback(async (): Promise<GitHubAuthState> => {
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      if (!res.ok) return { connected: false, username: null };
      const data = (await res.json()) as { connected?: boolean; username?: string | null };
      const next = {
        connected: Boolean(data.connected),
        username: data.username ?? null,
      };
      setAuth(next);
      return next;
    } catch {
      return { connected: false, username: null };
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const connectWithPopup = useCallback(async (): Promise<GitHubAuthState> => {
    const popup = window.open('', 'github_oauth_popup', 'width=600,height=700');
    if (!popup) {
      throw new Error('Popup was blocked by your browser. Please allow popups and try again.');
    }

    try {
      const res = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url || !data.url.startsWith('https://github.com/')) {
        popup.close();
        throw new Error(data.error || 'Unable to start GitHub authorization.');
      }
      popup.location.href = data.url;
    } catch (err) {
      if (!popup.closed) popup.close();
      throw err;
    }

    return new Promise<GitHubAuthState>((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        window.removeEventListener('message', handleMessage);
        window.clearInterval(pollTimer);
      };

      const finishSuccess = async () => {
        if (settled) return;
        settled = true;
        cleanup();
        const status = await refreshStatus();
        if (status.connected) {
          resolve(status);
        } else {
          reject(new Error('GitHub sign-in did not complete. Please try again.'));
        }
      };

      const finishError = (message: string) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(message));
      };

      const handleMessage = (event: MessageEvent) => {
        if (!isTrustedOAuthOrigin(event.origin)) return;
        if (event.source !== popup) return;
        const payload = event.data as { type?: string; error?: string } | null;
        if (!payload || typeof payload.type !== 'string') return;

        if (payload.type === 'OAUTH_AUTH_SUCCESS') {
          void finishSuccess();
        } else if (payload.type === 'OAUTH_AUTH_ERROR') {
          finishError(payload.error || 'GitHub authorization failed.');
        }
      };

      window.addEventListener('message', handleMessage);

      const pollTimer = window.setInterval(() => {
        if (!popup.closed) return;
        if (settled) return;
        settled = true;
        cleanup();
        void refreshStatus().then((status) => {
          if (status.connected) {
            resolve(status);
          } else {
            reject(new Error('GitHub sign-in was cancelled before authorizing.'));
          }
        });
      }, 450);
    });
  }, [refreshStatus]);

  const disconnect = useCallback(async () => {
    setDisconnecting(true);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      setAuth({ connected: false, username: null });
    } finally {
      setDisconnecting(false);
    }
  }, []);

  const clearAuth = useCallback(() => {
    setAuth({ connected: false, username: null });
  }, []);

  return {
    auth,
    disconnecting,
    connectWithPopup,
    disconnect,
    clearAuth,
  };
}
