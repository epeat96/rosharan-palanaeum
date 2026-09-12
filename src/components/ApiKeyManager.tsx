import { useState, useEffect, useCallback, useRef } from 'react';

const STORAGE_KEY = 'rosharan_torn_api_key';

const AUTH_STORAGE_KEYS = [
  STORAGE_KEY,
  'rosharan_auth_verified',
  'rosharan_player_name',
  'rosharan_player_id',
  'rosharan_faction_name',
  'rosharan_faction_id',
  'rosharan_faction_position',
  'rosharan_can_edit_guides',
];

interface ApiKeyManagerProps {
  /** Called with the key whenever it changes (set or cleared) */
  onKeyChange?: (key: string | null) => void;
}

export default function ApiKeyManager({ onKeyChange }: ApiKeyManagerProps) {
  const [storedKey, setStoredKey] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [isVisible, setIsVisible] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saved' | 'cleared' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  const statusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setStatusWithTimeout = useCallback(
    (newStatus: 'idle' | 'saved' | 'cleared' | 'error', delay: number) => {
      if (statusTimeoutRef.current) {
        clearTimeout(statusTimeoutRef.current);
      }
      setStatus(newStatus);
      if (newStatus !== 'idle') {
        statusTimeoutRef.current = setTimeout(() => {
          setStatus('idle');
          statusTimeoutRef.current = null;
        }, delay);
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      if (statusTimeoutRef.current) {
        clearTimeout(statusTimeoutRef.current);
      }
    };
  }, []);

  // Read from localStorage on client mount only
  useEffect(() => {
    setIsMounted(true);
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setStoredKey(saved);
        onKeyChange?.(saved);
      }
    } catch {
      // localStorage unavailable (private browsing, etc.)
    }
  }, [onKeyChange]);

  const isSubmitting = isLoading || isClearing;

  const handleSave = useCallback(async () => {
    const trimmed = inputValue.trim();
    if (!trimmed || isSubmitting) return;

    setIsLoading(true);
    setStatus('idle');
    setErrorMessage(null);

    // Attempt to verify and get new JWT cookie
    try {
      const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
      const res = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: trimmed }),
      });

      if (!res.ok) {
        let msg = 'Failed to verify API key';
        try {
          const data = await res.json();
          if (data?.error) {
            if (data.detail && data.detail !== data.error) {
              msg = `${data.error}: ${data.detail}`;
            } else if (data.wrongFactionName) {
              msg = `${data.error}: ${data.wrongFactionName}`;
            } else {
              msg = data.error;
            }
          } else if (data?.detail) {
            msg = data.detail;
          }
        } catch {
          // ignore non-JSON error
        }
        console.error('Failed to verify new API key:', msg);
        setErrorMessage(msg);
        setStatusWithTimeout('error', 4000);
        return;
      }

      const data = await res.json();

      try {
        localStorage.setItem(STORAGE_KEY, trimmed);
        localStorage.setItem('rosharan_auth_verified', 'true');
        localStorage.setItem('rosharan_player_name', data.name ?? '');
        localStorage.setItem('rosharan_player_id', String(data.id ?? ''));
        localStorage.setItem('rosharan_faction_name', data.factionName ?? '');
        localStorage.setItem('rosharan_faction_id', String(data.factionId ?? ''));
        localStorage.setItem('rosharan_faction_position', data.position ?? '');
        localStorage.removeItem('rosharan_can_edit_guides');
      } catch {
        // localStorage unavailable
      }

      window.dispatchEvent(new Event('rosharan_auth_success'));

      setStoredKey(trimmed);
      setInputValue('');
      setStatusWithTimeout('saved', 2500);
      onKeyChange?.(trimmed);

      // Reload so new permissions apply
      setTimeout(() => window.location.reload(), 1000);
    } catch (err) {
      console.error('Failed to update API key', err);
      setErrorMessage('Failed to connect to verification service');
      setStatusWithTimeout('error', 4000);
    } finally {
      setIsLoading(false);
    }
  }, [inputValue, isSubmitting, onKeyChange, setStatusWithTimeout]);

  const handleClear = useCallback(async () => {
    if (isSubmitting) return;

    setIsClearing(true);
    setStatus('idle');
    setErrorMessage(null);

    try {
      const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
      await fetch(`${base}/api/auth/logout`, {
        method: 'POST',
        headers: storedKey ? { 'X-Torn-ApiKey': storedKey } : undefined,
      });
    } catch (err) {
      console.error('Failed to clear API key on server', err);
    } finally {
      try {
        AUTH_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
      } catch {
        // localStorage unavailable
      }
      setStoredKey(null);
      setInputValue('');
      setStatusWithTimeout('cleared', 2500);
      setIsClearing(false);
      onKeyChange?.(null);

      setTimeout(() => window.location.reload(), 1000);
    }
  }, [isSubmitting, storedKey, onKeyChange, setStatusWithTimeout]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !isSubmitting && inputValue.trim()) handleSave();
    if (e.key === 'Escape') setInputValue('');
  };

  // Mask the key for display — show last 4 chars only
  const maskedKey = storedKey
    ? `${'•'.repeat(Math.max(0, storedKey.length - 4))}${storedKey.slice(-4)}`
    : null;

  if (!isMounted) {
    // SSR placeholder — never shown to server
    return (
      <div className="card bg-base-100 border border-base-content/10 p-6 animate-pulse">
        <div className="h-4 bg-base-300 rounded w-3/5" />
      </div>
    );
  }

  return (
    <div className="card bg-base-100 border border-base-content/10 shadow-xl p-4 sm:p-6">

      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <span className="w-2.5 h-2.5 rounded-full bg-secondary shrink-0" />
        <h2 className="flex-1 text-base font-bold font-['Cinzel',serif] text-primary tracking-wider uppercase">
          Torn API Key
        </h2>
        {storedKey && (
          <span className="badge badge-sm badge-secondary font-['Cinzel',serif] tracking-wider">
            ✦ ACTIVE
          </span>
        )}
      </div>

      {/* Security notice */}
      <p className="text-xs mb-4 text-base-content/60 italic border-l-2 border-primary/40 pl-3 leading-relaxed">
        Your API key is verified with Torn and securely exchanged for an encrypted session cookie. It is stored locally in your browser.
      </p>

      {/* Current key status */}
      {storedKey ? (
        <div className="card bg-base-200 border border-base-content/10 p-3.5 mb-4 flex flex-row items-center justify-between">
          <div>
            <p className="text-xs mb-0.5 text-base-content/60">Stored key</p>
            <code
              className="text-sm text-secondary font-mono"
              aria-label={isVisible ? 'Torn API key' : 'Masked API key'}
            >
              {isVisible ? storedKey : maskedKey}
            </code>
          </div>
          <button
            id="api-key-toggle-visibility"
            onClick={() => setIsVisible(v => !v)}
            title={isVisible ? 'Hide key' : 'Show key'}
            aria-label={isVisible ? 'Hide API key' : 'Show API key'}
            className="btn btn-ghost btn-sm sm:btn-xs border border-base-content/20"
          >
            {isVisible ? '🙈 Hide' : '👁 Show'}
          </button>
        </div>
      ) : (
        <div className="rounded-lg p-3.5 mb-4 text-center text-xs border border-dashed border-base-content/20 text-base-content/60">
          No API key stored. Enter your Torn API key below to unlock dashboard features.
        </div>
      )}

      {/* Input row */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          id="api-key-input"
          type={isVisible ? 'text' : 'password'}
          className="input input-bordered flex-1 text-base sm:text-sm"
          placeholder={storedKey ? 'Enter new key to replace…' : 'Paste your Torn API key…'}
          value={inputValue}
          onChange={e => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isSubmitting}
          autoComplete="off"
          spellCheck={false}
          aria-label="Torn API key input"
        />
        <button
          id="api-key-save-btn"
          onClick={handleSave}
          disabled={!inputValue.trim() || isSubmitting}
          className="btn btn-primary"
          aria-label="Save API key"
        >
          {isLoading ? (
            <>
              <span className="loading loading-spinner loading-xs" aria-hidden="true" />
              <span>Verifying...</span>
            </>
          ) : (
            'Save'
          )}
        </button>
        {storedKey && (
          <button
            id="api-key-clear-btn"
            onClick={handleClear}
            disabled={isSubmitting}
            className="btn btn-error"
            aria-label="Clear stored API key"
          >
            {isClearing ? 'Clearing...' : 'Clear'}
          </button>
        )}
      </div>

      {/* Status toast */}
      {status !== 'idle' && (
        <div
          id={status === 'error' ? 'api-key-error-toast' : 'api-key-status-toast'}
          className={`alert ${status === 'saved' ? 'alert-success' : 'alert-error'} mt-3 text-xs py-2`}
          role={status === 'error' ? 'alert' : 'status'}
          aria-live={status === 'error' ? 'assertive' : 'polite'}
        >
          <span>
            {status === 'saved' && '✦ Key saved to localStorage'}
            {status === 'cleared' && '✦ Key cleared from localStorage'}
            {status === 'error' && `✦ ${errorMessage || 'Failed to verify API key'}`}
          </span>
        </div>
      )}
    </div>
  );
}
