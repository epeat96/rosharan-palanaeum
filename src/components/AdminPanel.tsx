import { useState, useEffect, useSyncExternalStore } from 'react';
import { FactionRosterStatus, useFactionRoster } from '../lib/roster-view-state';
import { PermissionStore, readPermissions, writePermission } from '../lib/roster-permissions';
import { notifySessionChanged } from '../lib/client-session';

interface Member {
  id: number;
  name: string;
  level: number;
  days_in_faction: number;
  position: string;
  faction_id: number;
  faction_name: string;
}

export default function AdminPanel() {
  const { store: roster, factions, members, loading } = useFactionRoster<Member>((member, faction) => ({
    ...member, faction_name: faction.name, faction_id: faction.id,
  }));
  const [permissions] = useState(() => new PermissionStore(
    () => readPermissions(import.meta.env.BASE_URL, null),
    (member, checked) => writePermission(member, checked, import.meta.env.BASE_URL, null),
  ));
  const permissionState = useSyncExternalStore(permissions.subscribe, permissions.getSnapshot, permissions.getSnapshot);
  useEffect(() => { void permissions.reload(); }, [permissions]);
  const updating = Object.values(permissionState.pending).some(Boolean);
  const disabled = (member: Member) => {
    const state = permissions.getSnapshot();
    return roster.getSnapshot().some(f => f.loading) || !state.ready || state.reading || !!state.pending[member.id] || !!state.uncertain[member.id];
  };
  const updatePermission = (member: Member, checked: boolean) => {
    if (disabled(member)) return;
    void permissions.update(member, checked).then(started => {
      const state = permissions.getSnapshot();
      if (started && !state.uncertain[member.id] && state.values[member.id] === checked) {
        void notifySessionChanged('permissions');
      }
    });
  };
  const feedback = (member: Member) => (
    <div className="mt-1 text-xs" role="status">
      {permissionState.pending[member.id] ? <span className="text-base-content/70">Saving and confirming permission…</span>
        : permissionState.feedback[member.id] && <span className={permissionState.feedback[member.id].kind === 'error' ? 'text-warning' : 'text-success'}>{permissionState.feedback[member.id].message}</span>}
    </div>
  );
  const refreshRoster = (ids?: number[]) => {
    const state = permissions.getSnapshot();
    if (Object.values(state.pending).some(Boolean) || state.reading) return;
    void roster.refresh(ids);
  };

  const groupedMembers = members.reduce<Record<string, Member[]>>((acc, m) => {
    acc[m.faction_name] = acc[m.faction_name] || [];
    acc[m.faction_name].push(m);
    return acc;
  }, {});

  return (
    <div className="theme-panel p-4 sm:p-6 max-w-4xl mx-auto">
      <h3 className="text-xl font-bold mb-6 text-center font-['Cinzel',serif] text-primary tracking-wider uppercase">
        Faction Member Permissions
      </h3>
      
      <div className="theme-actions flex flex-wrap gap-2 items-center mb-4">
        <span className="text-sm text-base-content/70">{members.length} known members</span>
        <button type="button" className="btn btn-sm btn-primary" disabled={loading || updating || permissionState.reading} onClick={() => refreshRoster()}>Refresh rosters</button>
        <button type="button" className="btn btn-sm btn-outline" disabled={updating || permissionState.reading} onClick={() => { void permissions.reload(); }}>{permissionState.reading ? 'Checking permissions…' : 'Recheck permissions'}</button>
      </div>
      <FactionRosterStatus factions={factions} retry={refreshRoster} disabled={updating || permissionState.reading} />
      {permissionState.error && <p role="alert" className="theme-status alert alert-error mb-4">{permissionState.error} Last known permissions are shown; recheck permissions before editing.</p>}
      {!permissionState.ready && !permissionState.error && <p role="status" className="text-sm text-base-content/70 mb-4">Loading permissions before editing…</p>}
      {loading && members.length === 0 && <p role="status" className="text-center font-cinzel text-sm py-8">Loading archives…</p>}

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
                      {member.name} <span className="text-xs text-base-content/70 font-mono">[{member.id}]</span>
                    </td>
                    <td className="text-base-content/70">{member.position}</td>
                    <td className="text-base-content/70">{member.days_in_faction}</td>
                    <td className="text-center">
                      <input 
                        type="checkbox" 
                        className="checkbox checkbox-primary checkbox-sm cursor-pointer"
                        checked={permissionState.values[member.id] ?? false}
                        disabled={disabled(member)}
                        onChange={(e) => { updatePermission(member, e.target.checked); }}
                        aria-label={`Allow ${member.name} to edit guides`}
                      />
                      {feedback(member)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden flex flex-col gap-2.5">
            {factionMembers.map(member => (
              <div key={member.id} className="theme-panel-raised p-3.5">
                <div className="flex flex-wrap justify-between items-start gap-2 min-w-0 mb-1">
                  <span className="font-bold text-sm min-w-0 [overflow-wrap:anywhere]">
                    {member.name} <span className="text-xs text-base-content/70 font-mono font-normal">[{member.id}]</span>
                  </span>
                  <span className="badge badge-sm badge-neutral">{member.position}</span>
                </div>
                <div className="text-xs text-base-content/70 mb-2">
                  {member.days_in_faction} days in faction
                </div>
                <div className="form-control border-t border-base-content/10 pt-2 mt-1">
                  <label className="label cursor-pointer py-2.5 min-h-[44px] justify-between">
                    <span className="label-text font-['Cinzel',serif] text-xs text-primary">Edit Guides &amp; Info</span>
                    <input 
                      type="checkbox" 
                      className="checkbox checkbox-primary checkbox-sm"
                      checked={permissionState.values[member.id] ?? false}
                      disabled={disabled(member)}
                      onChange={(e) => { updatePermission(member, e.target.checked); }}
                      aria-label={`Allow ${member.name} to edit guides`}
                    />
                  </label>
                  {feedback(member)}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
