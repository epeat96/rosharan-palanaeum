// Loaded only by the disposable production-browser process, never app code.
import { readFileSync } from 'node:fs';
const statePath = process.env.INTEGRATION_UPSTREAM_STATE;
if (!statePath?.startsWith('/tmp/audit2-browser-'))
    throw new Error('Missing isolated synthetic upstream state');
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
        return realFetch(input, options);
    const state = JSON.parse(readFileSync(statePath, 'utf8'));
    const identity = state.identities.find(identity => identity.key === url.searchParams.get('key'));
    if (url.origin !== 'https://api.torn.com' || !identity)
        throw new Error('External network disabled for integration browser');
    if (identity.unavailable)
        return Response.json({ error: { code: 5 } }, { status: 503 });
    if (url.pathname === '/v2/user')
        return Response.json({ profile: { id: identity.id, name: identity.name }, faction: { id: identity.factionId, name: 'Synthetic family faction', position: identity.position } });
    if (url.pathname === '/v2/faction/attacks')
        return Response.json({ attacks: [0, 1].map(i => ({ id: 720100 + i, started: 1001 + i, ended: 1002 + i, attacker: { id: 710001, name: 'Integration Archivist', level: 50, faction: { id: 55523, name: 'Synthetic Alliance' } }, defender: { id: 710002, name: 'Integration Vanguard', level: 50, faction: { id: 53765, name: 'Synthetic Vanguard' } }, result: 'Hospitalized', respect_gain: 1, chain: i + 1, modifiers: { war: 2, fair_fight: 2, group: 1, retaliation: 1, overseas: 1, chain: 1 } })), _metadata: { links: { next: null } } });
    if (url.pathname === '/v2/faction/revives')
        return Response.json({ revives: [{ id: 720200, timestamp: 1003, reviver: { id: 710001, name: 'Integration Archivist', skill: 20, faction: { id: 55523, name: 'Synthetic Alliance' } }, target: { id: 710002, name: 'Integration Vanguard', faction: { id: 53765, name: 'Synthetic Vanguard' } }, success_chance: 80, result: 'success' }], _metadata: { links: { next: null } } });
    if (/^\/v2\/faction\/(55523|53765|56416)\/members$/.test(url.pathname))
        return Response.json({ members: state.identities.filter(user => user.factionId === Number(url.pathname.split('/')[3])).map(user => ({
                id: user.id, name: user.name, position: user.position, level: 50, days_in_faction: 30, is_revivable: true, is_on_wall: false, is_in_oc: false,
                status: { state: 'Okay', description: 'Okay' }, last_action: { status: 'Online', relative: 'Now', timestamp: Math.floor(Date.now() / 1000) },
            })) });
    throw new Error('Unexpected synthetic upstream operation');
};
