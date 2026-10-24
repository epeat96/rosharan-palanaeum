import test from 'node:test';
import assert from 'node:assert/strict';
import { createGuideDraft, readGuideDraft, pruneGuideDrafts, guideDraftKey } from '../../src/lib/guide-drafts';

const owner = { id: 123, factionId: 55523 };
const fields = { title: 'Unfinished', slug: 'original', description: 'Summary', content: '## Draft', tags: ['war'], featured: false };
const guideId = 'e168a609-c7ec-46ae-a7e4-f600717622b4';
const now = 1000000000;

test('draft round trip preserves original identity/revision but strips arbitrary credentials', () => {
  const unsafeState = { ...fields, apiKey: 'do-not-store', token: 'secret' };
  const draft = createGuideDraft(owner, 'original', 4, unsafeState, guideId, now);
  assert.doesNotMatch(JSON.stringify(draft), /apiKey|token|secret|do-not-store/);
  assert.deepEqual(readGuideDraft(JSON.stringify(draft), owner, 'original', now + 1000), {
    version: 1, owner, originalSlug: 'original', expectedRevision: 4, guideId, fields, savedAt: now,
  });
});

test('recovery rejects other users, guide identities, future dates, expired and malformed payloads', () => {
  const raw = JSON.stringify(createGuideDraft(owner, 'original', 4, fields, guideId, now));
  assert.equal(readGuideDraft(raw, { ...owner, id: 456 }, 'original', now), null);
  assert.equal(readGuideDraft(raw, { ...owner, factionId: 53765 }, 'original', now), null);
  assert.equal(readGuideDraft(raw, owner, 'other', now), null);
  assert.equal(readGuideDraft(raw, owner, 'original', now + 24 * 60 * 60 * 1000), null);
  assert.equal(readGuideDraft(raw, owner, 'original', now - 1), null);
  for (const bad of ['{', 'null', '{}', raw.replace('"expectedRevision":4', '"expectedRevision":"4"')]) {
    assert.equal(readGuideDraft(bad, owner, 'original', now), null);
  }
});

test('namespace isolates user, guide and app base; pruning clears shared-device leftovers without touching other storage', () => {
  const entries = new Map<string, string>();
  const storage = { get length() { return entries.size; }, key: (i: number) => [...entries.keys()][i] ?? null,
    getItem: (key: string) => entries.get(key) ?? null, removeItem: (key: string) => { entries.delete(key); } };
  const own = guideDraftKey('/palanaeum/', owner, 'original');
  const other = guideDraftKey('/palanaeum/', { ...owner, id: 456 }, 'original');
  assert.notEqual(own, guideDraftKey('/', owner, 'original'));
  assert.notEqual(own, guideDraftKey('/palanaeum/', owner, null));
  entries.set(own, JSON.stringify(createGuideDraft(owner, 'original', 4, fields, guideId, now)));
  entries.set(other, JSON.stringify(createGuideDraft({ ...owner, id: 456 }, 'original', 4, fields, guideId, now)));
  entries.set('unrelated', 'keep');
  pruneGuideDrafts(storage, '/palanaeum/', owner, now);
  assert.equal(entries.has(other), false);
  assert.equal(entries.has(own), true);
  pruneGuideDrafts(storage, '/palanaeum/', owner, now + 24 * 60 * 60 * 1000);
  assert.equal(entries.has(own), false);
  assert.equal(entries.get('unrelated'), 'keep');
});

test('recovered edit drafts retain incarnation while legacy drafts remain readable without acquiring identity', () => {
  const draft = createGuideDraft(owner, 'original', 1, fields, guideId, now);
  assert.equal(readGuideDraft(JSON.stringify(draft), owner, 'original', now)?.guideId, guideId);
  const { guideId: omitted, ...legacy } = draft;
  const recoveredLegacy = readGuideDraft(JSON.stringify(legacy), owner, 'original', now);
  assert.equal(recoveredLegacy?.guideId, null);
  assert.deepEqual(recoveredLegacy?.fields, fields);
  assert.equal(readGuideDraft(JSON.stringify({ ...draft, guideId: null }), owner, 'original', now)?.guideId, null);
  assert.equal(readGuideDraft(JSON.stringify({ ...draft, guideId: 'bad' }), owner, 'original', now), null);
  const fresh = createGuideDraft(owner, null, null, { ...fields, slug: 'new' }, null, now);
  assert.equal(readGuideDraft(JSON.stringify(fresh), owner, null, now)?.guideId, null);
  const { guideId: absent, ...legacyCreate } = fresh;
  assert.deepEqual(readGuideDraft(JSON.stringify(legacyCreate), owner, null, now), fresh);
});
