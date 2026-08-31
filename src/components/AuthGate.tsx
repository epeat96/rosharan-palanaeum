import { useState, useEffect, useRef } from 'react';

// ─── Rosharan family faction IDs ────────────────────────────────────────────
const ROSHARAN_FACTION_IDS: number[] = [55523, 53765, 56416];

const FACTION_NAMES: Record<number, string> = {
  55523: 'Rosharan Alliance',
  53765: 'Rosharan Vanguard',
  56416: 'Rosharan Citadel',
};

// ─── localStorage keys ───────────────────────────────────────────────────────
const LS_VERIFIED   = 'rosharan_auth_verified';
const LS_API_KEY    = 'rosharan_torn_api_key';
const LS_PLAYER     = 'rosharan_player_name';
const LS_PLAYER_ID  = 'rosharan_player_id';
const LS_FACTION    = 'rosharan_faction_name';
const LS_POSITION   = 'rosharan_faction_position';

// ─── Torn API v2 response types ──────────────────────────────────────────────
interface TornV2Faction {
  id: number;
  name: string;
  tag: string;
  tag_image: string;
  position: string;
  days_in_faction: number;
}

interface TornV2Profile {
  id: number;
  name: string;
  level: number;
  gender: string;
}

interface TornV2UserResponse {
  profile?: TornV2Profile;
  faction?: TornV2Faction | null;
  error?: { code: number; error: string };
}

type GateState =
  | 'checking_storage'  // initial — reading localStorage
  | 'idle'              // showing input
  | 'loading'           // API call in progress
  | 'success'           // verified — fading out
  | 'rejected_faction'  // wrong faction
  | 'rejected_key'      // bad API key
  | 'rejected_network'  // network error
  | 'authenticated';    // fully done — gate hidden

async function verifyWithTorn(apiKey: string): Promise<{
  ok: boolean;
  playerName?: string;
  playerId?: number;
  factionName?: string;
  factionId?: number;
  factionPosition?: string;
  reason?: 'bad_key' | 'wrong_faction' | 'network';
  wrongFactionName?: string;
}> {
  try {
    // Torn API v2 — selections=basic returns profile obj, faction returns faction obj
    const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
    const res = await fetch(
      `${base}/api/torn/user?selections=basic,faction`,
      {
        headers: {
          'X-Torn-ApiKey': apiKey
        },
        credentials: 'same-origin'
      }
    );

    if (!res.ok) {
      return { ok: false, reason: 'network' };
    }

    const data: TornV2UserResponse = await res.json();

    if (data.error) {
      return { ok: false, reason: 'bad_key' };
    }

    const faction = data.faction;

    if (!faction || !faction.id || !ROSHARAN_FACTION_IDS.includes(faction.id)) {
      return {
        ok: false,
        reason: 'wrong_faction',
        wrongFactionName: faction?.name ?? 'No faction',
      };
    }

    return {
      ok: true,
      playerName: data.profile?.name,
      playerId: data.profile?.id,
      factionName: faction.name,
      factionId: faction.id,
      factionPosition: faction.position,
    };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

// ─── Rune / ornament SVG ─────────────────────────────────────────────────────
function RosharanStar({ className = '', size = 80 }: { className?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Outer octagram */}
      <polygon
        points="40,4 48,18 64,18 64,34 76,40 64,46 64,62 48,62 40,76 32,62 16,62 16,46 4,40 16,34 16,18 32,18"
        fill="none"
        stroke="var(--gold-bright)"
        strokeWidth="1.5"
        opacity="0.9"
      />
      {/* Inner circle */}
      <circle cx="40" cy="40" r="14" fill="none" stroke="var(--gold-mid)" strokeWidth="1" opacity="0.6" />
      {/* Gem center */}
      <circle cx="40" cy="40" r="8" fill="var(--gem-deep)" opacity="0.9" />
      <circle cx="40" cy="40" r="5" fill="var(--gem-bright)" opacity="0.8" />
      <circle cx="40" cy="40" r="2.5" fill="var(--gem-glow)" opacity="0.9" />
      {/* Corner gems */}
      {[
        [40, 9], [71, 40], [40, 71], [9, 40],
      ].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="2.5" fill="var(--gem-bright)" opacity="0.7" />
      ))}
    </svg>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function AuthGate() {
  const [gateState, setGateState] = useState<GateState>('checking_storage');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [errorDetail, setErrorDetail] = useState('');
  const [playerInfo, setPlayerInfo] = useState<{
    name: string;
    faction: string;
    position: string;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // ── On mount: check localStorage ──────────────────────────────────────────
  useEffect(() => {
    try {
      const verified = localStorage.getItem(LS_VERIFIED);
      const key = localStorage.getItem(LS_API_KEY);
      if (verified === 'true' && key) {
        setGateState('authenticated');
        return;
      }
    } catch {
      // localStorage unavailable
    }
    setGateState('idle');
  }, []);

  // ── Auto-focus input when gate appears ───────────────────────────────────
  useEffect(() => {
    if (gateState === 'idle') {
      setTimeout(() => inputRef.current?.focus(), 300);
    }
  }, [gateState]);

  // ── Handle verification ───────────────────────────────────────────────────
  const handleVerify = async () => {
    const key = apiKeyInput.trim();
    if (!key || gateState === 'loading') return;

    setGateState('loading');
    setErrorDetail('');

    const result = await verifyWithTorn(key);

    if (result.ok) {
      try {
        localStorage.setItem(LS_VERIFIED,  'true');
        localStorage.setItem(LS_API_KEY,   key);
        localStorage.setItem(LS_PLAYER,    result.playerName  ?? '');
        localStorage.setItem(LS_PLAYER_ID, String(result.playerId ?? ''));
        localStorage.setItem(LS_FACTION,   result.factionName  ?? '');
        localStorage.setItem('rosharan_faction_id', String(result.factionId ?? ''));
        localStorage.setItem(LS_POSITION,  result.factionPosition ?? '');
        localStorage.removeItem('rosharan_can_edit_guides'); // clear stale edit permissions
      } catch { /* localStorage unavailable */ }

      setPlayerInfo({
        name:     result.playerName ?? 'Archivist',
        faction:  result.factionName ?? '',
        position: result.factionPosition ?? '',
      });
      setGateState('success');

      // Dismiss after showing success animation
      setTimeout(() => {
        setGateState('authenticated');
        window.dispatchEvent(new Event('rosharan_auth_success'));
      }, 2800);
    } else {
      if (result.reason === 'bad_key') {
        setErrorDetail('The key was rejected by Torn. Verify it is correct and has at minimum Public access.');
        setGateState('rejected_key');
      } else if (result.reason === 'wrong_faction') {
        setErrorDetail(result.wrongFactionName ?? 'Unknown faction');
        setGateState('rejected_faction');
      } else {
        setErrorDetail('Could not reach api.torn.com. Check your connection and try again.');
        setGateState('rejected_network');
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleVerify();
  };

  const handleRetry = () => {
    setApiKeyInput('');
    setErrorDetail('');
    setGateState('idle');
  };

  // ── Gate is done — render nothing ────────────────────────────────────────
  if (gateState === 'authenticated') return null;

  // ── Render overlay ────────────────────────────────────────────────────────
  const isError = ['rejected_faction', 'rejected_key', 'rejected_network'].includes(gateState);

  return (
    <div
      id="auth-gate-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Rosharan Palanaeum — Access Verification"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'radial-gradient(ellipse at top, #1e1508 0%, #0d0b08 50%, #060402 100%)',
        padding: '1rem',
        transition: 'opacity 0.6s ease',
        opacity: gateState === 'success' ? 0.95 : 1,
      }}
    >
      {/* Ambient corner gems */}
      <div style={{ position: 'absolute', top: '12%', left: '8%', opacity: 0.15 }}>
        <RosharanStar size={120} />
      </div>
      <div style={{ position: 'absolute', bottom: '10%', right: '6%', opacity: 0.12 }}>
        <RosharanStar size={100} />
      </div>

      {/* Top decorative bar */}
      <div style={{
        position: 'absolute',
        top: 0, left: 0, right: 0,
        height: '3px',
        background: 'linear-gradient(90deg, transparent, var(--gold-deep), var(--gem-bright), var(--gold-bright), var(--gem-bright), var(--gold-deep), transparent)',
      }} />

      {/* ── Main panel ── */}
      <div style={{
        width: '100%',
        maxWidth: '480px',
        textAlign: 'center',
        animation: 'fade-in-up 0.5s ease both',
      }}>

        {/* Star seal */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.5rem' }}>
          <div style={{
            padding: '1rem',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(42,139,139,0.15) 0%, transparent 70%)',
            animation: gateState === 'loading' ? 'gem-pulse 1s ease-in-out infinite' : 'glow-pulse 3s ease-in-out infinite',
          }}>
            <RosharanStar size={90} />
          </div>
        </div>

        {/* Title */}
        <h1 style={{
          fontFamily: "'Cinzel Decorative', 'Cinzel', serif",
          fontSize: '1.6rem',
          fontWeight: 900,
          letterSpacing: '0.08em',
          background: 'linear-gradient(180deg, var(--gold-shine) 0%, var(--gold-bright) 40%, var(--gold-mid) 100%)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          backgroundClip: 'text',
          marginBottom: '0.35rem',
          lineHeight: 1.2,
        }}>
          Rosharan Palanaeum
        </h1>
        <p style={{
          fontFamily: "'Cinzel', serif",
          fontSize: '0.65rem',
          letterSpacing: '0.25em',
          textTransform: 'uppercase',
          color: 'var(--parchment-mid)',
          opacity: 0.6,
          marginBottom: '2rem',
        }}>
          Sealed Archive — Restricted Access
        </p>

        {/* ─── SUCCESS STATE ─── */}
        {gateState === 'success' && playerInfo && (
          <div style={{
            background: 'linear-gradient(135deg, rgba(13,74,52,0.4) 0%, rgba(13,74,82,0.3) 100%)',
            border: '1px solid var(--gem-mid)',
            borderRadius: '12px',
            padding: '2rem',
            animation: 'fade-in-up 0.4s ease',
          }}>
            <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>✦</div>
            <p style={{
              fontFamily: "'Cinzel', serif",
              fontSize: '0.7rem',
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: 'var(--gem-glow)',
              marginBottom: '0.5rem',
            }}>
              Access Granted
            </p>
            <p style={{
              fontFamily: "'Cinzel', serif",
              fontSize: '1.1rem',
              fontWeight: 700,
              color: 'var(--gold-shine)',
              marginBottom: '0.25rem',
            }}>
              Welcome, {playerInfo.name}
            </p>
            <p style={{ fontSize: '0.85rem', color: 'var(--parchment-mid)', fontStyle: 'italic' }}>
              {playerInfo.position} · {playerInfo.faction}
            </p>
            <p style={{
              fontFamily: "'Cinzel', serif",
              fontSize: '0.65rem',
              color: 'var(--gem-light)',
              marginTop: '1rem',
              letterSpacing: '0.15em',
              opacity: 0.7,
            }}>
              Opening the archives…
            </p>
          </div>
        )}

        {/* ─── ERROR STATES ─── */}
        {isError && (
          <div style={{
            background: 'linear-gradient(135deg, rgba(139,26,26,0.25) 0%, rgba(80,10,10,0.2) 100%)',
            border: '1px solid var(--crimson)',
            borderRadius: '12px',
            padding: '1.5rem',
            marginBottom: '1.5rem',
            animation: 'fade-in-up 0.3s ease',
          }}>
            <div style={{ fontSize: '2rem', marginBottom: '0.75rem' }}>
              {gateState === 'rejected_faction' ? '⚔️' : '🔒'}
            </div>

            {gateState === 'rejected_faction' && (
              <>
                <p style={{ fontFamily: "'Cinzel', serif", fontSize: '0.75rem', letterSpacing: '0.15em', color: '#ff6b6b', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
                  Access Denied
                </p>
                <p style={{ fontSize: '0.9rem', color: 'var(--parchment-mid)', marginBottom: '0.5rem' }}>
                  You are not a member of a Rosharan faction.
                </p>
                <p style={{ fontSize: '0.8rem', color: 'var(--parchment-mid)', opacity: 0.6, fontStyle: 'italic' }}>
                  Current faction: <strong style={{ color: 'var(--parchment-bright)' }}>{errorDetail}</strong>
                </p>
                <p style={{ fontSize: '0.75rem', color: 'var(--parchment-mid)', opacity: 0.5, marginTop: '0.75rem' }}>
                  Only members of Rosharan Alliance, Rosharan Vanguard, or Rosharan Citadel may enter.
                </p>
              </>
            )}

            {gateState === 'rejected_key' && (
              <>
                <p style={{ fontFamily: "'Cinzel', serif", fontSize: '0.75rem', letterSpacing: '0.15em', color: '#ff6b6b', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
                  Invalid Key
                </p>
                <p style={{ fontSize: '0.85rem', color: 'var(--parchment-mid)' }}>{errorDetail}</p>
              </>
            )}

            {gateState === 'rejected_network' && (
              <>
                <p style={{ fontFamily: "'Cinzel', serif", fontSize: '0.75rem', letterSpacing: '0.15em', color: '#ff6b6b', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
                  Connection Failed
                </p>
                <p style={{ fontSize: '0.85rem', color: 'var(--parchment-mid)' }}>{errorDetail}</p>
              </>
            )}

            <button
              id="auth-retry-btn"
              onClick={handleRetry}
              style={{
                marginTop: '1.25rem',
                background: 'transparent',
                border: '1px solid var(--bronze-frame)',
                borderRadius: '6px',
                padding: '0.4rem 1.25rem',
                color: 'var(--parchment-mid)',
                fontFamily: "'Cinzel', serif",
                fontSize: '0.65rem',
                letterSpacing: '0.15em',
                textTransform: 'uppercase',
                cursor: 'pointer',
                transition: 'all 0.2s',
              }}
              onMouseEnter={e => {
                (e.target as HTMLButtonElement).style.borderColor = 'var(--gold-mid)';
                (e.target as HTMLButtonElement).style.color = 'var(--gold-bright)';
              }}
              onMouseLeave={e => {
                (e.target as HTMLButtonElement).style.borderColor = 'var(--bronze-frame)';
                (e.target as HTMLButtonElement).style.color = 'var(--parchment-mid)';
              }}
            >
              Try Again
            </button>
          </div>
        )}

        {/* ─── INPUT STATE ─── */}
        {(gateState === 'idle' || gateState === 'loading') && (
          <div
            className="parchment-panel"
            style={{
              borderRadius: '12px',
              padding: '2rem',
              textAlign: 'left',
            }}
          >
            {/* Instruction */}
            <p style={{
              fontFamily: "'Cinzel', serif",
              fontSize: '0.65rem',
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: 'var(--ink-light)',
              textAlign: 'center',
              marginBottom: '1.25rem',
            }}>
              Present your Torn credentials to enter
            </p>

            {/* Input label */}
            <label
              htmlFor="auth-api-key-input"
              style={{
                display: 'block',
                fontFamily: "'Cinzel', serif",
                fontSize: '0.65rem',
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: 'var(--ink-light)',
                marginBottom: '0.4rem',
              }}
            >
              Torn API Key
            </label>

            {/* Input + eye toggle */}
            <div style={{ position: 'relative', marginBottom: '0.75rem' }}>
              <input
                id="auth-api-key-input"
                ref={inputRef}
                type={showKey ? 'text' : 'password'}
                className="parchment-input"
                placeholder="Paste your 16-character API key…"
                value={apiKeyInput}
                onChange={e => setApiKeyInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={gateState === 'loading'}
                autoComplete="off"
                spellCheck={false}
                style={{
                  width: '100%',
                  padding: '0.6rem 2.5rem 0.6rem 0.75rem',
                  borderRadius: '6px',
                  fontSize: '0.9rem',
                  opacity: gateState === 'loading' ? 0.6 : 1,
                }}
              />
              <button
                type="button"
                onClick={() => setShowKey(v => !v)}
                tabIndex={-1}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                style={{
                  position: 'absolute',
                  right: '0.5rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  opacity: 0.5,
                  padding: '0.25rem',
                }}
              >
                {showKey ? '🙈' : '👁'}
              </button>
            </div>

            {/* Helper text */}
            <p style={{
              fontSize: '0.75rem',
              color: 'var(--ink-light)',
              fontStyle: 'italic',
              marginBottom: '1.25rem',
              lineHeight: 1.5,
            }}>
              Your key is verified against the Torn API and stored only in this browser.
              It never touches any external server.
            </p>

            {/* Submit button */}
            <button
              id="auth-verify-btn"
              onClick={handleVerify}
              disabled={!apiKeyInput.trim() || gateState === 'loading'}
              className="btn-gold"
              style={{
                width: '100%',
                padding: '0.65rem',
                borderRadius: '6px',
                fontSize: '0.75rem',
                cursor: apiKeyInput.trim() ? 'pointer' : 'not-allowed',
                opacity: !apiKeyInput.trim() ? 0.45 : 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
              }}
            >
              {gateState === 'loading' ? (
                <>
                  <span style={{
                    display: 'inline-block',
                    width: '14px',
                    height: '14px',
                    border: '2px solid var(--ink-dark)',
                    borderTopColor: 'transparent',
                    borderRadius: '50%',
                    animation: 'spin 0.7s linear infinite',
                  }} />
                  Consulting the archives…
                </>
              ) : (
                '✦ Verify &amp; Enter'
              )}
            </button>

            {/* Faction list */}
            <div style={{
              marginTop: '1.25rem',
              paddingTop: '1rem',
              borderTop: '1px solid rgba(92,61,30,0.3)',
              textAlign: 'center',
            }}>
              <p style={{ fontSize: '0.68rem', color: 'var(--ink-light)', marginBottom: '0.4rem' }}>
                Recognised Factions
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                {Object.values(FACTION_NAMES).map(name => (
                  <span key={name} style={{
                    fontSize: '0.72rem',
                    color: 'var(--ink-mid)',
                    fontFamily: "'Cinzel', serif",
                    letterSpacing: '0.05em',
                  }}>
                    ◆ {name}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Checking storage spinner */}
        {gateState === 'checking_storage' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
            <div style={{
              width: '32px',
              height: '32px',
              border: '2px solid var(--bronze-frame)',
              borderTopColor: 'var(--gold-bright)',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
            }} />
            <p style={{ fontSize: '0.75rem', color: 'var(--parchment-mid)', fontStyle: 'italic' }}>
              Consulting the archives…
            </p>
          </div>
        )}

      </div>

      {/* Bottom bar */}
      <div style={{
        position: 'absolute',
        bottom: 0, left: 0, right: 0,
        height: '3px',
        background: 'linear-gradient(90deg, transparent, var(--gold-deep), var(--gem-bright), var(--gold-deep), transparent)',
      }} />

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        @keyframes fade-in-up {
          from { opacity: 0; transform: translateY(20px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes glow-pulse {
          0%, 100% { filter: drop-shadow(0 0 8px rgba(201,168,76,0.3)); }
          50%       { filter: drop-shadow(0 0 24px rgba(201,168,76,0.7)); }
        }
        @keyframes gem-pulse {
          0%, 100% { filter: drop-shadow(0 0 6px rgba(79,179,200,0.4)); }
          50%       { filter: drop-shadow(0 0 20px rgba(79,179,200,0.9)); }
        }
      `}</style>
    </div>
  );
}
