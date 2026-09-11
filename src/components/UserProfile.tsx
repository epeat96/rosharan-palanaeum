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
    <div className="flex items-center gap-3 text-sm">
      <div className="text-right hidden sm:block">
        <p className="font-bold text-base-content">{playerName}</p>
        <p className="text-[0.65rem] tracking-widest uppercase opacity-80 font-['Cinzel',serif] text-primary">
          Archivist
        </p>
      </div>
      <button
        onClick={handleLogout}
        className="btn btn-ghost btn-sm font-['Cinzel',serif] text-xs tracking-wider uppercase"
        title="Logout and clear API Key"
      >
        Leave
      </button>
    </div>
  );
}
