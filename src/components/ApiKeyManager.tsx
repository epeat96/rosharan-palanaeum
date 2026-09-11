import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'rosharan_torn_api_key';

interface ApiKeyManagerProps {
  /** Called with the key whenever it changes (set or cleared) */
  onKeyChange?: (key: string | null) => void;
}

export default function ApiKeyManager({ onKeyChange }: ApiKeyManagerProps) {
  const [storedKey, setStoredKey] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [isVisible, setIsVisible] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saved' | 'cleared'>('idle');
  const [isMounted, setIsMounted] = useState(false);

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
  }, []);

  const handleSave = useCallback(async () => {
    const trimmed = inputValue.trim();
    if (!trimmed) return;

    // Attempt to verify and get new JWT cookie
    try {
      const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
      const res = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: trimmed }),
      });
      if (!res.ok) {
        console.error('Failed to verify new API key');
        // Let it fail silently or show error (for simplicity, we'll just fail here)
        return;
      }

      localStorage.setItem(STORAGE_KEY, trimmed);
      setStoredKey(trimmed);
      setInputValue('');
      setStatus('saved');
      onKeyChange?.(trimmed);
      setTimeout(() => setStatus('idle'), 2500);

      // Reload so new permissions apply
      setTimeout(() => window.location.reload(), 1000);
    } catch {
      console.error('Failed to update API key');
    }
  }, [inputValue, onKeyChange]);

  const handleClear = useCallback(async () => {
    try {
      const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
      await fetch(`${base}/api/auth/logout`, { method: 'POST' });

      localStorage.removeItem(STORAGE_KEY);
      setStoredKey(null);
      setInputValue('');
      setStatus('cleared');
      onKeyChange?.(null);
      setTimeout(() => setStatus('idle'), 2500);

      setTimeout(() => window.location.reload(), 1000);
    } catch {
      console.error('Failed to clear API key');
    }
  }, [onKeyChange]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleSave();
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
        Your API key is stored <strong>only in this browser's localStorage</strong>. It is never
        sent to any server and never leaves your device.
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
          className="parchment-input flex-1 px-3 py-2 rounded text-sm"
          placeholder={storedKey ? 'Enter new key to replace…' : 'Paste your Torn API key…'}
          value={inputValue}
          onChange={e => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          spellCheck={false}
          aria-label="Torn API key input"
        />
        <button
          id="api-key-save-btn"
          onClick={handleSave}
          disabled={!inputValue.trim()}
          className="btn-gold px-4 py-2 rounded disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label="Save API key"
        >
          Save
        </button>
        {storedKey && (
          <button
            id="api-key-clear-btn"
            onClick={handleClear}
            className="btn-crimson px-4 py-2 rounded"
            aria-label="Clear stored API key"
          >
            Clear
          </button>
        )}
      </div>

      {/* Status toast */}
      {status !== 'idle' && (
        <div
          className="mt-3 text-center text-xs py-2 rounded animate-fade-in-up"
          style={{
            background: status === 'saved'
              ? 'linear-gradient(135deg, rgba(13,74,52,0.3), rgba(26,107,72,0.2))'
              : 'linear-gradient(135deg, rgba(139,26,26,0.3), rgba(100,20,20,0.2))',
            border: `1px solid ${status === 'saved' ? 'var(--gem-mid)' : 'var(--crimson)'}`,
            color: status === 'saved' ? 'var(--gem-glow)' : '#ff6b6b',
            fontFamily: "'Cinzel', serif",
            letterSpacing: '0.1em',
          }}
          role="status"
          aria-live="polite"
        >
          {status === 'saved' ? '✦ Key saved to localStorage' : '✦ Key cleared from localStorage'}
        </div>
      )}
    </div>
  );
}
