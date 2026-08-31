import { useState, useEffect } from 'react';

interface Member {
  id: number;
  name: string;
  level: number;
  days_in_faction: number;
  position: string;
  faction_id: number;
  faction_name: string;
  can_edit_guides: boolean;
}

const FACTIONS = [
  { id: 55523, name: 'Rosharan Alliance' },
  { id: 53765, name: 'Rosharan Vanguard' },
  { id: 56416, name: 'Rosharan Citadel'  },
];

export default function AdminPanel() {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchMembers();
  }, []);

  const fetchMembers = async () => {
    try {
      const key = localStorage.getItem('rosharan_torn_api_key');
      if (!key) throw new Error('No API key found. Please complete authentication.');

      const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
      
      // 1. Fetch members from all 3 factions concurrently via client API
      const results = await Promise.allSettled(
        FACTIONS.map(f =>
          fetch(`${base}/api/torn/faction/${f.id}/members`, {
            headers: { 'X-Torn-ApiKey': key },
            credentials: 'same-origin'
          })
            .then(r => r.json())
            .then(data => ({ faction: f, data }))
        )
      );

      const allMembers: Member[] = [];
      const errors: string[] = [];

      for (const result of results) {
        if (result.status === 'rejected') {
          errors.push('Network error fetching a faction.');
          continue;
        }
        const { faction, data } = result.value;
        if (data.error) {
          errors.push(`${faction.name}: ${data.error.error}`);
          continue;
        }
        
        const mapped = (data.members ?? []).map((m: any) => ({
          ...m,
          faction_name: faction.name,
          faction_id: faction.id,
          can_edit_guides: false // default, updated below
        }));
        allMembers.push(...mapped);
      }

      if (allMembers.length === 0 && errors.length > 0) {
        throw new Error(errors.join(' | '));
      }

      // 2. Fetch permissions from our DB
      const res = await fetch(`${base}/api/admin/users`, {
        headers: { 'X-Torn-ApiKey': key }
      });

      if (!res.ok) {
        if (res.status === 401) throw new Error('Unauthorized: Only Leaders and Co-leaders can access this page.');
        throw new Error('Failed to fetch permissions');
      }

      const permissionsData = await res.json();
      const permissionsMap = new Map<number, boolean>(permissionsData.map((p: any) => [p.id, p.can_edit_guides]));

      // 3. Merge
      const merged = allMembers.map(m => ({
        ...m,
        can_edit_guides: permissionsMap.get(m.id) || false
      }));

      setMembers(merged);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const togglePermission = async (member: Member, checked: boolean) => {
    // Optimistic update
    setMembers(prev => prev.map(m => m.id === member.id ? { ...m, can_edit_guides: checked } : m));

    try {
      const apiKey = localStorage.getItem('rosharan_torn_api_key');
      const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
      const res = await fetch(`${base}/api/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Torn-ApiKey': apiKey || ''
        },
        body: JSON.stringify({
          userId: member.id,
          name: member.name,
          faction_id: member.faction_id,
          can_edit_guides: checked
        })
      });

      if (!res.ok) {
        throw new Error('Failed to update permission');
      }
    } catch (err: any) {
      alert(err.message);
      // Revert on failure
      setMembers(prev => prev.map(m => m.id === member.id ? { ...m, can_edit_guides: !checked } : m));
    }
  };

  if (loading) return <div className="text-center py-8" style={{ color: 'var(--parchment-mid)' }}>Loading archives...</div>;
  if (error) return <div className="text-center py-8 text-red-500 font-bold">{error}</div>;

  const groupedMembers = members.reduce<Record<string, Member[]>>((acc, m) => {
    acc[m.faction_name] = acc[m.faction_name] || [];
    acc[m.faction_name].push(m);
    return acc;
  }, {});

  return (
    <div className="parchment-panel rounded-lg p-6 max-w-4xl mx-auto">
      <h3 className="text-xl font-bold mb-6 text-center" style={{ fontFamily: "'Cinzel', serif", color: 'var(--ink-dark)' }}>
        Faction Member Permissions
      </h3>
      
      {Object.entries(groupedMembers).map(([factionName, factionMembers]) => (
        <div key={factionName} className="mb-8">
          <h4 className="text-lg font-bold mb-4" style={{ fontFamily: "'Cinzel', serif", color: 'var(--gold-bright)' }}>
            {factionName}
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left" style={{ borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--bronze-frame)', color: 'var(--ink-mid)' }}>
                  <th className="p-3 font-semibold" style={{ fontFamily: "'Cinzel', serif" }}>Name</th>
                  <th className="p-3 font-semibold" style={{ fontFamily: "'Cinzel', serif" }}>Position</th>
                  <th className="p-3 font-semibold" style={{ fontFamily: "'Cinzel', serif" }}>Days</th>
                  <th className="p-3 font-semibold text-center" style={{ fontFamily: "'Cinzel', serif" }}>Edit Guides &amp; Info</th>
                </tr>
              </thead>
              <tbody>
                {factionMembers.map(member => (
                  <tr key={member.id} style={{ borderBottom: '1px solid rgba(92,61,30,0.2)' }}>
                    <td className="p-3" style={{ color: 'var(--ink-dark)' }}>
                      {member.name} <span className="text-xs opacity-60">[{member.id}]</span>
                    </td>
                    <td className="p-3" style={{ color: 'var(--ink-mid)' }}>{member.position}</td>
                    <td className="p-3" style={{ color: 'var(--ink-mid)' }}>{member.days_in_faction}</td>
                    <td className="p-3 text-center">
                      <label className="inline-flex items-center cursor-pointer">
                        <input 
                          type="checkbox" 
                          className="form-checkbox h-5 w-5 rounded focus:ring-0 cursor-pointer"
                          style={{ color: 'var(--gold-mid)', backgroundColor: 'transparent', borderColor: 'var(--bronze-frame)' }}
                          checked={member.can_edit_guides}
                          onChange={(e) => togglePermission(member, e.target.checked)}
                        />
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
