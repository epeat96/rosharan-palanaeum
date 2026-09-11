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
        stroke="var(--color-primary, #c9a84c)"
        strokeWidth="1.5"
        opacity="0.9"
      />
      {/* Inner circle */}
      <circle cx="40" cy="40" r="14" fill="none" stroke="var(--color-accent, #b8860b)" strokeWidth="1" opacity="0.6" />
      {/* Gem center */}
      <circle cx="40" cy="40" r="8" fill="var(--color-secondary, #2a8b8b)" opacity="0.9" />
      <circle cx="40" cy="40" r="5" fill="var(--color-info, #4fb3c8)" opacity="0.8" />
      <circle cx="40" cy="40" r="2.5" fill="var(--color-primary, #e8c97a)" opacity="0.9" />
      {/* Corner gems */}
      {[
        [40, 9], [71, 40], [40, 71], [9, 40],
      ].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="2.5" fill="var(--color-secondary, #2a8b8b)" opacity="0.7" />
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
      className="fixed inset-0 z-[9999] overflow-y-auto min-h-full bg-base-200 p-4 flex items-center justify-center transition-opacity duration-500"
    >
      {/* Ambient corner gems */}
      <div className="absolute top-[10%] left-[8%] opacity-10 pointer-events-none hidden sm:block">
        <RosharanStar size={120} />
      </div>
      <div className="absolute bottom-[10%] right-[6%] opacity-10 pointer-events-none hidden sm:block">
        <RosharanStar size={100} />
      </div>

      {/* Top decorative bar */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-primary to-transparent" />

      {/* ── Main panel ── */}
      <div className="w-full max-w-md text-center">
        {/* Star seal */}
        <div className="flex justify-center mb-6">
          <div className={`p-4 rounded-full bg-primary/10 ${gateState === 'loading' ? 'animate-pulse' : ''}`}>
            <RosharanStar size={90} />
          </div>
        </div>

        {/* Title */}
        <h1 className="header-title text-2xl md:text-3xl font-black tracking-wider uppercase mb-1">
          Rosharan Palanaeum
        </h1>
        <p className="font-['Cinzel',serif] text-xs tracking-widest uppercase text-base-content/60 mb-6">
          Sealed Archive — Restricted Access
        </p>

        {/* ─── SUCCESS STATE ─── */}
        {gateState === 'success' && playerInfo && (
          <div className="card bg-success/15 border border-success/40 p-6 sm:p-8 shadow-xl text-center">
            <div className="text-3xl mb-2 text-success">✦</div>
            <p className="font-['Cinzel',serif] text-xs tracking-widest uppercase text-success font-bold mb-2">Access Granted</p>
            <p className="font-['Cinzel',serif] text-lg font-bold text-primary mb-1">Welcome, {playerInfo.name}</p>
            <p className="text-sm text-base-content/70 italic">{playerInfo.position} · {playerInfo.faction}</p>
            <p className="font-['Cinzel',serif] text-xs text-primary/70 mt-4 tracking-widest">Opening the archives…</p>
          </div>
        )}

        {/* ─── ERROR STATES ─── */}
        {isError && (
          <div role="alert" className="card bg-error/15 border border-error/40 p-6 shadow-xl text-center mb-6">
            <div className="text-3xl mb-2">{gateState === 'rejected_faction' ? '⚔️' : '🔒'}</div>
            <p className="font-['Cinzel',serif] text-xs tracking-widest uppercase text-error font-bold mb-2">
              {gateState === 'rejected_faction' ? 'Access Denied' : gateState === 'rejected_key' ? 'Invalid Key' : 'Connection Failed'}
            </p>
            {gateState === 'rejected_faction' && (
              <>
                <p className="text-sm text-base-content/90 mb-2">
                  You are not a member of a Rosharan faction.
                </p>
                <p className="text-xs text-base-content/60 italic">
                  Current faction: <strong className="text-base-content">{errorDetail}</strong>
                </p>
                <p className="text-xs text-base-content/50 mt-3">
                  Only members of Rosharan Alliance, Rosharan Vanguard, or Rosharan Citadel may enter.
                </p>
              </>
            )}

            {gateState === 'rejected_key' && (
              <p className="text-sm text-base-content/90">{errorDetail}</p>
            )}

            {gateState === 'rejected_network' && (
              <p className="text-sm text-base-content/90">{errorDetail}</p>
            )}

            <button
              id="auth-retry-btn"
              onClick={handleRetry}
              className="btn btn-ghost btn-sm mt-4 font-['Cinzel',serif] tracking-wider uppercase"
            >
              Try Again
            </button>
          </div>
        )}

        {/* ─── INPUT STATE ─── */}
        {(gateState === 'idle' || gateState === 'loading') && (
          <div className="card bg-base-100 border border-base-content/10 shadow-2xl p-6 sm:p-8 text-left">
            <p className="font-['Cinzel',serif] text-xs tracking-widest uppercase text-base-content/60 text-center mb-4">
              Present your Torn credentials to enter
            </p>
            <form onSubmit={(e) => { e.preventDefault(); handleVerify(); }}>
              <label htmlFor="auth-api-key-input" className="label text-xs font-['Cinzel',serif] uppercase tracking-wider text-base-content/70 py-1">
                Torn API Key
              </label>
              <div className="relative mb-3">
                <input
                  id="auth-api-key-input"
                  ref={inputRef}
                  type={showKey ? 'text' : 'password'}
                  className="input input-bordered w-full pr-10 text-sm font-mono"
                  placeholder="Paste your 16-character API key…"
                  value={apiKeyInput}
                  onChange={e => setApiKeyInput(e.target.value)}
                  disabled={gateState === 'loading'}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  onClick={() => setShowKey(v => !v)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 btn btn-ghost btn-sm btn-circle text-base"
                >
                  {showKey ? '🙈' : '👁'}
                </button>
              </div>
              <p className="text-xs text-base-content/60 italic mb-4 leading-relaxed">
                Your key is verified against the Torn API and stored only in this browser.
                It never touches any external server.
              </p>
              <button
                id="auth-verify-btn"
                type="submit"
                disabled={!apiKeyInput.trim() || gateState === 'loading'}
                className="btn btn-primary w-full font-['Cinzel',serif] uppercase tracking-wider"
              >
                {gateState === 'loading' ? (
                  <>
                    <span className="loading loading-spinner loading-sm"></span>
                    Consulting the archives…
                  </>
                ) : (
                  '✦ Verify & Enter'
                )}
              </button>
            </form>
            {/* Recognized factions list */}
            <div className="mt-4 pt-4 border-t border-base-content/10 text-center">
              <p className="text-[0.7rem] text-base-content/50 uppercase font-['Cinzel',serif] tracking-wider mb-2">
                Recognised Factions
              </p>
              <div className="flex flex-col gap-1">
                {Object.values(FACTION_NAMES).map(name => (
                  <span key={name} className="text-xs font-['Cinzel',serif] text-base-content/80">
                    ◆ {name}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ─── CHECKING STORAGE STATE ─── */}
        {gateState === 'checking_storage' && (
          <div className="flex flex-col items-center gap-3">
            <span className="loading loading-spinner loading-lg text-primary"></span>
            <p className="font-['Cinzel',serif] text-xs tracking-widest text-base-content/60 italic">
              Consulting the archives…
            </p>
          </div>
        )}
      </div>

      {/* Bottom bar */}
      <div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-primary to-transparent" />
    </div>
  );
}
