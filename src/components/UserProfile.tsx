import { useState, useEffect } from 'react';

const LS_VERIFIED   = 'rosharan_auth_verified';
const LS_API_KEY    = 'rosharan_torn_api_key';
const LS_PLAYER     = 'rosharan_player_name';
const LS_PLAYER_ID  = 'rosharan_player_id';
const LS_FACTION    = 'rosharan_faction_name';
const LS_POSITION   = 'rosharan_faction_position';

export default function UserProfile() {
  const [playerName, setPlayerName] = useState<string | null>(null);

  useEffect(() => {
    const checkAuth = () => {
      try {
        if (localStorage.getItem(LS_VERIFIED) === 'true') {
          setPlayerName(localStorage.getItem(LS_PLAYER));
        } else {
          setPlayerName(null);
        }
      } catch {
        // ignore
      }
    };

    checkAuth();
    window.addEventListener('rosharan_auth_success', checkAuth);
    return () => window.removeEventListener('rosharan_auth_success', checkAuth);
  }, []);

  const handleLogout = async () => {
    try {
      const apiKey = localStorage.getItem(LS_API_KEY);
      if (apiKey) {
        const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
        await fetch(`${base}/api/auth/logout`, {
          method: 'POST',
          headers: { 'X-Torn-ApiKey': apiKey }
        });
      }

      localStorage.removeItem(LS_VERIFIED);
      localStorage.removeItem(LS_API_KEY);
      localStorage.removeItem(LS_PLAYER);
      localStorage.removeItem(LS_PLAYER_ID);
      localStorage.removeItem(LS_FACTION);
      localStorage.removeItem(LS_POSITION);
      localStorage.removeItem('rosharan_faction_id');
      localStorage.removeItem('rosharan_can_edit_guides');
    } catch {}
    // Reload the page so AuthGate reappears
    window.location.reload();
  };

  if (!playerName) return null;

  return (
    <div className="absolute top-4 right-4 md:top-6 md:right-8 flex items-center gap-4 text-sm z-50 animate-fade-in-up">
      <div className="text-right hidden sm:block">
        <p className="font-bold" style={{ color: 'var(--parchment-bright)' }}>{playerName}</p>
        <p style={{ fontFamily: "'Cinzel', serif", color: 'var(--gold-bright)', fontSize: '0.65rem', letterSpacing: '0.15em', textTransform: 'uppercase', opacity: 0.8 }}>
          Archivist
        </p>
      </div>
      <button 
        onClick={handleLogout}
        className="px-3 py-1.5 rounded transition-colors"
        style={{
          background: 'rgba(92,61,30,0.15)',
          border: '1px solid var(--bronze-frame)',
          color: 'var(--parchment-mid)',
          fontFamily: "'Cinzel', serif",
          fontSize: '0.7rem',
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
        }}
        onMouseEnter={e => {
          (e.target as HTMLButtonElement).style.borderColor = 'var(--gold-mid)';
          (e.target as HTMLButtonElement).style.color = 'var(--gold-bright)';
        }}
        onMouseLeave={e => {
          (e.target as HTMLButtonElement).style.borderColor = 'var(--bronze-frame)';
          (e.target as HTMLButtonElement).style.color = 'var(--parchment-mid)';
        }}
        title="Logout and clear API Key"
      >
        Leave
      </button>
    </div>
  );
}
