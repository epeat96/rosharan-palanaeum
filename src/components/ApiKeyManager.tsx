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
      <div className="parchment-panel rounded-lg p-6 animate-pulse">
        <div style={{ height: '1rem', background: 'var(--parchment-dark)', borderRadius: 4, width: '60%' }} />
      </div>
    );
  }

  return (
    <div className="parchment-panel rounded-lg p-6 animate-fade-in-up">

      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <span className="gem-diamond animate-gem-pulse" style={{ background: 'var(--gem-bright)' }} />
        <h2
          className="section-heading flex-1 text-base font-semibold"
          style={{ fontFamily: "'Cinzel', serif", color: 'var(--ink-mid)', letterSpacing: '0.08em' }}
        >
          Torn API Key
        </h2>
        {storedKey && (
          <span
            className="text-xs px-2 py-0.5 rounded-full"
            style={{
              background: 'var(--gem-deep)',
              color: 'var(--gem-glow)',
              border: '1px solid var(--gem-mid)',
              fontFamily: "'Cinzel', serif",
              letterSpacing: '0.1em',
            }}
          >
            ✦ ACTIVE
          </span>
        )}
      </div>

      {/* Security notice */}
      <p
        className="text-xs mb-4 leading-relaxed"
        style={{ color: 'var(--ink-light)', fontStyle: 'italic', borderLeft: '2px solid var(--bronze-frame)', paddingLeft: '0.75rem' }}
      >
        Your API key is verified with Torn and securely exchanged for an encrypted session cookie. It is stored locally in your browser.
      </p>

      {/* Current key status */}
      {storedKey ? (
        <div
          className="flex items-center justify-between rounded p-3 mb-4"
          style={{
            background: 'linear-gradient(135deg, rgba(13,74,82,0.15) 0%, rgba(26,107,122,0.1) 100%)',
            border: '1px solid var(--gem-deep)',
          }}
        >
          <div>
            <p className="text-xs mb-0.5" style={{ color: 'var(--ink-light)' }}>Stored key</p>
            <code
              className="text-sm"
              style={{ color: 'var(--gem-light)', fontFamily: 'monospace' }}
              aria-label="Masked API key"
            >
              {isVisible ? storedKey : maskedKey}
            </code>
          </div>
          <button
            id="api-key-toggle-visibility"
            onClick={() => setIsVisible(v => !v)}
            title={isVisible ? 'Hide key' : 'Show key'}
            className="text-xs px-2 py-1 rounded"
            style={{ color: 'var(--ink-light)', border: '1px solid var(--bronze-frame)', background: 'transparent', cursor: 'pointer' }}
          >
            {isVisible ? '🙈 Hide' : '👁 Show'}
          </button>
        </div>
      ) : (
        <div
          className="rounded p-3 mb-4 text-center text-xs"
          style={{ border: '1px dashed var(--bronze-frame)', color: 'var(--ink-light)' }}
        >
          No API key stored. Enter your Torn API key below to unlock dashboard features.
        </div>
      )}

      {/* Input row */}
      <div className="flex gap-2">
        <input
          id="api-key-input"
          type={isVisible ? 'text' : 'password'}
          className="parchment-input flex-1 px-3 py-2 rounded text-sm disabled:opacity-50 disabled:cursor-not-allowed"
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
          className="btn-gold px-4 py-2 rounded disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
          aria-label="Save API key"
        >
          {isLoading ? (
            <>
              <span
                className="inline-block w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin"
                aria-hidden="true"
              />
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
            className="btn-crimson px-4 py-2 rounded disabled:opacity-40 disabled:cursor-not-allowed"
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
          className="mt-3 text-center text-xs py-2 px-3 rounded animate-fade-in-up"
          style={{
            background: status === 'saved'
              ? 'linear-gradient(135deg, rgba(13,74,52,0.3), rgba(26,107,72,0.2))'
              : 'linear-gradient(135deg, rgba(139,26,26,0.3), rgba(100,20,20,0.2))',
            border: `1px solid ${status === 'saved' ? 'var(--gem-mid)' : 'var(--crimson)'}`,
            color: status === 'saved' ? 'var(--gem-glow)' : '#ff6b6b',
            fontFamily: "'Cinzel', serif",
            letterSpacing: '0.08em',
          }}
          role={status === 'error' ? 'alert' : 'status'}
          aria-live={status === 'error' ? 'assertive' : 'polite'}
        >
          {status === 'saved' && '✦ Key saved to localStorage'}
          {status === 'cleared' && '✦ Key cleared from localStorage'}
          {status === 'error' && `✦ ${errorMessage || 'Failed to verify API key'}`}
        </div>
      )}
    </div>
  );
}
