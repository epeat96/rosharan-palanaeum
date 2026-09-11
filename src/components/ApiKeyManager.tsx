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

  const handleSave = useCallback(() => {
    const trimmed = inputValue.trim();
    if (!trimmed) return;
    try {
      localStorage.setItem(STORAGE_KEY, trimmed);
      setStoredKey(trimmed);
      setInputValue('');
      setStatus('saved');
      onKeyChange?.(trimmed);
      setTimeout(() => setStatus('idle'), 2500);
    } catch {
      console.error('Failed to write API key to localStorage');
    }
  }, [inputValue, onKeyChange]);

  const handleClear = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      setStoredKey(null);
      setInputValue('');
      setStatus('cleared');
      onKeyChange?.(null);
      setTimeout(() => setStatus('idle'), 2500);
    } catch {
      console.error('Failed to remove API key from localStorage');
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
        Your API key is stored <strong>only in this browser's localStorage</strong>. It is never
        sent to any server and never leaves your device.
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
          autoComplete="off"
          spellCheck={false}
          aria-label="Torn API key input"
        />
        <button
          id="api-key-save-btn"
          onClick={handleSave}
          disabled={!inputValue.trim()}
          className="btn btn-primary"
          aria-label="Save API key"
        >
          Save
        </button>
        {storedKey && (
          <button
            id="api-key-clear-btn"
            onClick={handleClear}
            className="btn btn-error"
            aria-label="Clear stored API key"
          >
            Clear
          </button>
        )}
      </div>

      {/* Status toast */}
      {status !== 'idle' && (
        <div
          className={`alert ${status === 'saved' ? 'alert-success' : 'alert-error'} mt-3 text-xs py-2`}
          role="status"
          aria-live="polite"
        >
          <span>{status === 'saved' ? '✦ Key saved to localStorage' : '✦ Key cleared from localStorage'}</span>
        </div>
      )}
    </div>
  );
}
