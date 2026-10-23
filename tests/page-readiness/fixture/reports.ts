const award = { title: 'Frontline service', description: 'Recognized for coordinated service during the operation.', metric: 'Valid attacks', prestige: 10, icon: 'game-icons:stars-stack' };
const accolades = ['Archive Alpha', 'Archive Bravo', 'Archive Charlie'].map((memberName, i) => ({ memberId: 1000 + i, memberName, assigned: [award, { ...award, title: 'Field support', metric: 'Support actions' }], applicable: [] }));
const report = { warResult: 'victory', accolades: { victory: accolades, defeat: accolades }, provenance: { trust: 'server-generated', generatedAt: 1792713600, coverage: { status: 'complete' }, scoring: { version: 'fixture-1' } } };
export const reportStore = { load: async () => structuredClone(report) };
export const liveSnapshot = async () => { throw new Error('Fixture allows saved synthetic reports only'); };
