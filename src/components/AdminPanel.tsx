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

  if (loading) return (
    <div className="flex flex-col items-center py-12 gap-3">
      <span className="loading loading-spinner loading-lg text-primary"></span>
      <p className="font-['Cinzel',serif] text-xs text-base-content/60 tracking-widest uppercase">
        Loading archives...
      </p>
    </div>
  );

  if (error) return (
    <div className="alert alert-error max-w-lg mx-auto my-8">
      <span>{error}</span>
    </div>
  );

  const groupedMembers = members.reduce<Record<string, Member[]>>((acc, m) => {
    acc[m.faction_name] = acc[m.faction_name] || [];
    acc[m.faction_name].push(m);
    return acc;
  }, {});

  return (
    <div className="card bg-base-100 border border-base-content/10 shadow-xl p-4 sm:p-6 max-w-4xl mx-auto">
      <h3 className="text-xl font-bold mb-6 text-center font-['Cinzel',serif] text-primary tracking-wider uppercase">
        Faction Member Permissions
      </h3>
      
      {Object.entries(groupedMembers).map(([factionName, factionMembers]) => (
        <div key={factionName} className="mb-8 last:mb-0">
          <h4 className="text-base sm:text-lg font-bold mb-3 font-['Cinzel',serif] text-secondary tracking-wide border-b border-base-content/10 pb-1">
            {factionName}
          </h4>
          <div className="hidden md:block overflow-x-auto">
            <table className="table table-sm table-zebra w-full">
              <thead>
                <tr className="font-['Cinzel',serif] text-primary">
                  <th>Name</th>
                  <th>Position</th>
                  <th>Days</th>
                  <th className="text-center">Edit Guides &amp; Info</th>
                </tr>
              </thead>
              <tbody>
                {factionMembers.map(member => (
                  <tr key={member.id} className="hover">
                    <td className="font-medium">
                      {member.name} <span className="text-xs opacity-50 font-mono">[{member.id}]</span>
                    </td>
                    <td className="text-base-content/70">{member.position}</td>
                    <td className="text-base-content/70">{member.days_in_faction}</td>
                    <td className="text-center">
                      <input 
                        type="checkbox" 
                        className="checkbox checkbox-primary checkbox-sm cursor-pointer"
                        checked={member.can_edit_guides}
                        onChange={(e) => togglePermission(member, e.target.checked)}
                        aria-label={`Allow ${member.name} to edit guides`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden flex flex-col gap-2.5">
            {factionMembers.map(member => (
              <div key={member.id} className="card bg-base-200 border border-base-content/10 p-3.5 shadow-sm">
                <div className="flex justify-between items-start mb-1">
                  <span className="font-bold text-sm">
                    {member.name} <span className="text-xs opacity-50 font-mono font-normal">[{member.id}]</span>
                  </span>
                  <span className="badge badge-sm badge-neutral">{member.position}</span>
                </div>
                <div className="text-xs text-base-content/60 mb-2">
                  {member.days_in_faction} days in faction
                </div>
                <div className="form-control border-t border-base-content/10 pt-2 mt-1">
                  <label className="label cursor-pointer py-2.5 min-h-[44px] justify-between">
                    <span className="label-text font-['Cinzel',serif] text-xs text-primary">Edit Guides &amp; Info</span>
                    <input 
                      type="checkbox" 
                      className="checkbox checkbox-primary checkbox-sm"
                      checked={member.can_edit_guides}
                      onChange={(e) => togglePermission(member, e.target.checked)}
                      aria-label={`Allow ${member.name} to edit guides`}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
