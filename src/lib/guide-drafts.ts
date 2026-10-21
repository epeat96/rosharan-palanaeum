export interface GuideFields {
  title: string;
  slug: string;
  description: string;
  content: string;
  tags: string[];
  featured: boolean;
}
export interface DraftOwner { id: number; factionId: number }
export interface GuideDraft {
  version: 1;
  owner: DraftOwner;
  originalSlug: string | null;
  expectedRevision: number | null;
  fields: GuideFields;
  savedAt: number;
}
const PREFIX = 'rosharan-guide-draft:v1:';
const LIFETIME_MS = 24 * 60 * 60 * 1000;

export function sameGuideFields(a: GuideFields, b: GuideFields): boolean {
  return a.title === b.title && a.slug === b.slug && a.description === b.description
    && a.content === b.content && a.featured === b.featured
    && a.tags.length === b.tags.length && a.tags.every((tag, i) => tag === b.tags[i]);
}

// Deliberately construct the complete payload instead of serializing caller state.
export function createGuideDraft(owner: DraftOwner, originalSlug: string | null, expectedRevision: number | null,
  fields: GuideFields, savedAt = Date.now()): GuideDraft {
  return { version: 1, owner: { id: owner.id, factionId: owner.factionId }, originalSlug, expectedRevision, savedAt,
    fields: { title: fields.title, slug: fields.slug, description: fields.description, content: fields.content,
      tags: [...fields.tags], featured: fields.featured } };
}

function validFields(fields: unknown): fields is GuideFields {
  if (!fields || typeof fields !== 'object') return false;
  const f = fields as GuideFields;
  return typeof f.title === 'string' && f.title.length <= 300
    && typeof f.slug === 'string' && f.slug.length <= 200
    && typeof f.description === 'string' && f.description.length <= 2000
    && typeof f.content === 'string' && f.content.length <= 1000000
    && Array.isArray(f.tags) && f.tags.length <= 30 && f.tags.every(t => typeof t === 'string' && t.length <= 100)
    && typeof f.featured === 'boolean';
}
export function readGuideDraft(raw: string | null, owner: DraftOwner, originalSlug: string | null,
  now = Date.now()): GuideDraft | null {
  if (!raw || raw.length > 1100000) return null;
  try {
    const d = JSON.parse(raw) as GuideDraft;
    if (!d || d.version !== 1 || d.owner?.id !== owner.id || d.owner?.factionId !== owner.factionId
      || d.originalSlug !== originalSlug || !Number.isSafeInteger(d.savedAt) || d.savedAt > now || now - d.savedAt >= LIFETIME_MS
      || (originalSlug === null ? d.expectedRevision !== null : !Number.isSafeInteger(d.expectedRevision) || d.expectedRevision! < 1)
      || !validFields(d.fields) || (originalSlug !== null && d.fields.slug !== originalSlug)) return null;
    return createGuideDraft(owner, originalSlug, d.expectedRevision, d.fields, d.savedAt);
  } catch { return null; }
}
function basePrefix(base: string) { return `${PREFIX}${encodeURIComponent(base.replace(/\/+$/, '') || '/')}:`; }
export function guideDraftKey(base: string, owner: DraftOwner, originalSlug: string | null) {
  return `${basePrefix(base)}${owner.id}:${owner.factionId}:${originalSlug === null ? 'new' : `edit:${originalSlug}`}`;
}
type DraftStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'removeItem'>;
export function pruneGuideDrafts(storage: DraftStorage, base: string, owner: DraftOwner | null, now = Date.now()) {
  const prefix = basePrefix(base);
  for (let i = storage.length - 1; i >= 0; i--) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const ownPrefix = owner && `${prefix}${owner.id}:${owner.factionId}:`;
    if (!ownPrefix || !key.startsWith(ownPrefix)) { storage.removeItem(key); continue; }
    const identity = key.slice(ownPrefix.length);
    const slug = identity === 'new' ? null : identity.startsWith('edit:') ? identity.slice(5) : '';
    if (!readGuideDraft(storage.getItem(key), owner!, slug, now)) storage.removeItem(key);
  }
}
