import { usePageReady } from '../lib/use-page-ready';
import { useEffect, useRef, useState } from 'react';
import { warControlsUrl } from '../lib/war-controls-state';
import { createGuideDraft, guideDraftKey, pruneGuideDrafts, readGuideDraft, sameGuideFields,
  type DraftOwner, type GuideDraft, type GuideFields } from '../lib/guide-drafts';
import '../styles/guide-content.css';

export interface GuideData extends Partial<GuideFields> { revision?: number; id?: string }
export default function GuideEditor({ initialData, owner }: { initialData?: GuideData; owner: DraftOwner }) {
  const originalSlug = initialData?.slug ?? null;
  const editing = originalSlug !== null;
  const baseline: GuideFields = { title: initialData?.title ?? '', slug: originalSlug ?? '',
    description: initialData?.description ?? '', tags: initialData?.tags ?? [], featured: initialData?.featured ?? false,
    content: initialData?.content ?? '' };
  const [fields, setFields] = useState(baseline);
  const [tagsText, setTagsText] = useState(baseline.tags.join(', '));
  const [guideId, setGuideId] = useState(initialData?.id ?? null);
  const [expectedRevision, setExpectedRevision] = useState(initialData?.revision ?? null);
  const [recovery, setRecovery] = useState<GuideDraft | null>(null);
  const [identity, setIdentity] = useState<'checking' | 'ready' | 'expired' | 'changed' | 'denied' | 'unavailable'>('checking');
  const [draftChecked, setDraftChecked] = useState(false);
  usePageReady('editor', identity !== 'checking');
  const [storageError, setStorageError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [success, setSuccess] = useState('');
  const [saveUncertainty, setSaveUncertainty] = useState('');
  const base = import.meta.env.BASE_URL;
  const key = guideDraftKey(base, owner, originalSlug);
  const data = { ...fields, tags: tagsText.split(',').map(t => t.trim()).filter(Boolean) };
  const dirty = !sameGuideFields(data, baseline);
  const current = useRef({ data, dirty, expectedRevision, guideId });
  current.current = { data, dirty, expectedRevision, guideId };
  const saved = useRef(false);
  const lastEditedAt = useRef(Date.now());
  const switched = useRef(false);
  const mounted = useRef(true);
  const identityGeneration = useRef(0);
  const operationGeneration = useRef(0);
  const previewGeneration = useRef(0);
  const draftCheckedRef = useRef(false);
  const recoveryPending = useRef(false);
  const pendingMutation = useRef<{ kind: 'save' | 'delete' } | null>(null);

  const identityCurrent = (generation: number) => mounted.current && !switched.current && generation === identityGeneration.current;
  const operationCurrent = (identity: number, operation: number) => identityCurrent(identity) && operation === operationGeneration.current;
  const invalidateOperations = () => {
    operationGeneration.current++; previewGeneration.current++;
    setLoading(false); setDeleting(false); setPreviewing(false);
    if (pendingMutation.current) {
      // Ignoring a response cannot undo a mutation that reached the server.
      setSaveUncertainty(pendingMutation.current.kind === 'delete'
        ? 'Your guide may have been deleted. Check the guide library before trying again.'
        : 'Your guide may have been saved. Check the published guide before trying again.');
      if (pendingMutation.current.kind !== 'delete') pendingMutation.current = null;
    }
  };

  const reset = () => {
    // Discard invalidates captured form work, while a current identity check
    // may still unlock the clean form. Logout/switch remain terminal below.
    invalidateOperations(); recoveryPending.current = false;
    setFields(baseline); setTagsText(baseline.tags.join(', ')); setExpectedRevision(initialData?.revision ?? null); setGuideId(initialData?.id ?? null);
    setPreview(null); setRecovery(null); setError('');
  };
  const persist = () => {
    // A clean initial form must not erase a draft still offered for recovery.
    if (!draftCheckedRef.current || recoveryPending.current || saved.current || switched.current) return;
    try {
      if (current.current.dirty) localStorage.setItem(key, JSON.stringify(createGuideDraft(owner, originalSlug,
        current.current.expectedRevision, current.current.data, current.current.guideId, lastEditedAt.current)));
      else localStorage.removeItem(key);
      setStorageError('');
    } catch { setStorageError('Cannot save your draft in this browser. Keep this page open or copy your work before leaving.'); }
  };
  const clearStored = (all = false) => {
    try { if (all) pruneGuideDrafts(localStorage, base, null); else localStorage.removeItem(key); }
    catch { setStorageError('Could not clear browser drafts. Clear site storage before leaving a shared device.'); }
  };
  const verify = async () => {
    if (switched.current) return false;
    const generation = ++identityGeneration.current;
    invalidateOperations(); setIdentity('checking');
    try {
      const response = await fetch(warControlsUrl(base, '/api/users/me'), { credentials: 'same-origin', cache: 'no-store' });
      if (!identityCurrent(generation)) return false;
      if (response.status === 401) { setIdentity('expired'); return false; }
      if (!response.ok) { setIdentity('unavailable'); return false; }
      const user = await response.json();
      if (!identityCurrent(generation)) return false;
      if (user.id !== owner.id || user.factionId !== owner.factionId) {
        switched.current = true; clearStored(true); reset(); setIdentity('changed'); return false;
      }
      if (user.can_edit_guides !== true) { setIdentity('denied'); return false; }
      // Any current verifier can finish initialization if the mount verifier
      // was superseded by a focus/session event while its request was pending.
      if (!draftCheckedRef.current) {
        try {
          pruneGuideDrafts(localStorage, base, owner);
          const draft = readGuideDraft(localStorage.getItem(key), owner, originalSlug);
          recoveryPending.current = !!draft; setRecovery(draft);
        } catch { setStorageError('Cannot save your draft in this browser. Keep this page open or copy your work before leaving.'); }
        draftCheckedRef.current = true; setDraftChecked(true);
      }
      setIdentity('ready'); return true;
    } catch { if (identityCurrent(generation)) setIdentity('unavailable'); return false; }
  };
  useEffect(() => {
    mounted.current = true;
    void verify();
    const unload = (event: BeforeUnloadEvent) => {
      if (!current.current.dirty || saved.current || switched.current) return;
      persist(); event.preventDefault(); event.returnValue = '';
    };
    const focus = () => { void verify(); };
    const changed = (event: Event) => {
      const reason = (event as CustomEvent<{ reason?: string }>).detail?.reason;
      if (reason === 'logout') {
        switched.current = true; clearStored(true); reset(); setIdentity('expired');
      } else { void verify(); }
    };
    // The channel carries a reason only; every identity/capability is reverified.
    let channel: BroadcastChannel | null = null;
    try { channel = new BroadcastChannel('rosharan_session_changed'); } catch { /* Storage/focus events remain available. */ }
    const storage = (event: StorageEvent) => {
      if (event.key === 'rosharan_session_changed' && event.newValue) changed(new CustomEvent('rosharan_session_changed', { detail: { reason: event.newValue.split(':')[0] } }));
    };
    if (channel) channel.onmessage = event => changed(new CustomEvent('rosharan_session_changed', { detail: event.data }));
    window.addEventListener('storage', storage);
    window.addEventListener('beforeunload', unload);
    window.addEventListener('focus', focus);
    window.addEventListener('rosharan_session_changed', changed);
    return () => { mounted.current = false; identityGeneration.current++; operationGeneration.current++; previewGeneration.current++;
      channel?.close(); window.removeEventListener('storage', storage); window.removeEventListener('beforeunload', unload);
      window.removeEventListener('focus', focus); window.removeEventListener('rosharan_session_changed', changed); };
  }, []);
  useEffect(() => { if (draftChecked && !recovery) persist(); }, [fields, tagsText, expectedRevision, guideId, draftChecked, recovery]);
  const change = (patch: Partial<GuideFields>) => {
    lastEditedAt.current = Date.now(); previewGeneration.current++; setPreviewing(false); setPreview(null); setError(''); setFields(f => ({ ...f, ...patch }));
  };
  const generateSlug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
  const discard = () => {
    if (!window.confirm('Discard this unfinished draft and all unsaved changes? This cannot be undone.')) return;
    clearStored(); reset();
  };
  const showPreview = async () => {
    const verification = verify();
    const identity = identityGeneration.current, operation = operationGeneration.current;
    const generation = ++previewGeneration.current;
    const currentPreview = () => operationCurrent(identity, operation) && generation === previewGeneration.current;
    setError(''); setPreviewing(true);
    try {
      if (!await verification || !currentPreview()) return;
      const response = await fetch(warControlsUrl(base, '/api/guides/preview'), { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: data.content }) });
      if (!currentPreview()) return;
      const result = await response.json();
      if (!currentPreview()) return;
      if (!response.ok) { if (response.status === 401) setIdentity('expired'); throw new Error(result.error || 'Preview unavailable. Your draft is kept.'); }
      if (typeof result.html === 'string') setPreview(result.html);
    } catch (err) { if (currentPreview()) setError(err instanceof Error ? err.message : 'Preview unavailable. Your draft is kept.'); }
    finally { if (currentPreview()) setPreviewing(false); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); persist();
    const verification = verify();
    const identity = identityGeneration.current, operation = operationGeneration.current;
    const currentSubmit = () => operationCurrent(identity, operation);
    const mutation = { kind: 'save' as const };
    setError(''); setLoading(true);
    try {
      if (!await verification || !currentSubmit()) return;
      pendingMutation.current = mutation;
      const response = await fetch(warControlsUrl(base, '/api/guides'), {
        method: editing ? 'PATCH' : 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, ...(editing ? { originalSlug, expectedRevision, guideId } : {}) }),
      });
      if (!currentSubmit()) return;
      const result = await response.json();
      if (!currentSubmit()) return;
      pendingMutation.current = null;
      if (!response.ok) {
        if (response.status === 401) setIdentity('expired');
        throw new Error(result.error || 'Save failed. Your draft is kept.');
      }
      saved.current = true; clearStored(); setSuccess(editing ? 'Guide changes saved.' : 'Guide published.');
      window.location.assign(warControlsUrl(base, `/guides/${encodeURIComponent(result.slug)}`));
    } catch (err) {
      if (!currentSubmit()) return;
      if (pendingMutation.current === mutation) {
        pendingMutation.current = null;
        setSaveUncertainty('Your guide may have been saved. Check the published guide before trying again.');
      }
      setError(err instanceof Error ? err.message : 'Save failed. Your draft is kept.');
    }
    finally { if (currentSubmit()) setLoading(false); }
  };
  const remove = async () => {
    if (!editing || identity !== 'ready' || loading || recovery
      || !window.confirm('Delete this guide for everyone? This cannot be undone. Any unsaved changes will be lost.')) return;
    const previousDelete = pendingMutation.current?.kind === 'delete' ? pendingMutation.current : null;
    const verification = verify();
    const verifiedIdentity = identityGeneration.current, operation = operationGeneration.current;
    const currentDelete = () => operationCurrent(verifiedIdentity, operation);
    const mutation = { kind: 'delete' as const };
    setError(''); setLoading(true); setDeleting(true);
    try {
      if (!await verification || !currentDelete()) return;
      pendingMutation.current = mutation;
      const response = await fetch(warControlsUrl(base, '/api/guides'), {
        method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ originalSlug, expectedRevision, guideId }),
      });
      if (!currentDelete()) return;
      const result = await response.json();
      if (!currentDelete()) return;
      if (!response.ok) {
        // These JSON errors are emitted before DELETE or after its atomic
        // predicate matched nothing. Server/gateway failures cannot prove that
        // the database did not commit, even when their JSON is well formed.
        if ([400, 401, 403, 404, 408, 409, 413, 499].includes(response.status)
          && result?.deletionRejected === true && typeof result.error === 'string') {
          // Rejection proves only this attempt did not mutate. Preserve an
          // earlier unknown delete unless the target is confirmed gone.
          pendingMutation.current = response.status === 404 ? null : previousDelete;
          if (!pendingMutation.current) setSaveUncertainty('');
        }
        if (response.status === 401) setIdentity('expired');
        if (response.status === 403) setIdentity('denied');
        throw new Error(result?.error || 'Cannot delete this guide. Please try again.');
      }
      if (result.success !== true) throw new Error('Deletion was not confirmed. Check the guide library before trying again.');
      pendingMutation.current = null;
      setSaveUncertainty(''); saved.current = true; clearStored();
      window.location.assign(warControlsUrl(base, '/'));
    } catch (err) {
      if (!currentDelete()) return;
      if (pendingMutation.current === mutation) {
        setSaveUncertainty('Your guide may have been deleted. Check the guide library before trying again.');
      }
      setError(err instanceof Error ? err.message : 'Cannot delete this guide. Please try again.');
    } finally { if (currentDelete()) { setLoading(false); setDeleting(false); } }
  };
  const locked = identity !== 'ready' || !draftChecked || !!recovery || loading;
  return (
    <div className="theme-panel card bg-base-100 border border-base-content/10 p-4 sm:p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-6 text-primary">{editing ? 'Edit Guide' : 'Create Guide'}</h1>
      <p className="text-sm mb-4">Your draft stays in this browser for 24 hours after your last edit.
        On a shared device, clear browser drafts before leaving. Signing out with this editor open clears drafts. An expired sign-in keeps them.</p>
      {identity === 'checking' && <p role="status">Checking sign-in…</p>}
      {identity === 'expired' && <p role="alert">Sign in again with the same account to recover your draft.{' '}
        <a className="link" href={warControlsUrl(base, `/login?reauth=1&returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`)}>Sign in to continue</a></p>}
      {identity === 'changed' && <p role="alert">A different account is signed in. Browser drafts were cleared. Reload to continue as that account.</p>}
      {identity === 'denied' && <p role="alert">You no longer have permission to edit guides. Your draft is kept in case you get access again.</p>}
      {identity === 'unavailable' && <p role="alert">Cannot check your sign-in. Your draft is kept. <button className="btn min-h-11" onClick={() => window.location.reload()}>Check sign-in again</button></p>}
      {storageError && <p role="alert">{storageError}</p>}
      {saveUncertainty && <p role="alert">{saveUncertainty}</p>}
      {error && <p role="alert" className="theme-status alert alert-error my-4">{error}{editing && <a className="link" href={warControlsUrl(base, `/guides/${originalSlug}/edit`)}>Open latest editor</a>}</p>}
      {success && <p role="status">{success}</p>}
      {recovery && <section aria-label="Draft recovery" className="my-4">
        <p>Unfinished draft from {new Date(recovery.savedAt).toLocaleString()}. Recover it or discard it before editing.
          {editing && (recovery.expectedRevision !== initialData?.revision || recovery.guideId !== initialData?.id) && ' The published guide has changed. Check the latest guide before saving your draft.'}</p>
        <div className="theme-actions flex flex-wrap gap-3 my-3">
          <button className="btn min-h-11" onClick={() => { recoveryPending.current = false; lastEditedAt.current = recovery.savedAt; setFields(recovery.fields); setTagsText(recovery.fields.tags.join(', ')); setExpectedRevision(recovery.expectedRevision); setGuideId(recovery.guideId); setRecovery(null); }}>Recover draft</button>
          <button className="btn min-h-11" onClick={discard}>Discard draft</button>
        </div>
      </section>}
      <form onSubmit={submit}>
        <fieldset disabled={locked} className="flex flex-col gap-5">
          <div><label htmlFor="guide-title" className="label">Title</label>
            <input id="guide-title" className="input input-bordered w-full text-base" required maxLength={300} value={fields.title}
              onChange={e => change({ title: e.target.value, ...(!editing && (!fields.slug || fields.slug === generateSlug(fields.title)) ? { slug: generateSlug(e.target.value) } : {}) })} /></div>
          <div><label htmlFor="guide-slug" className="label">Guide address</label>
            <input id="guide-slug" className="input input-bordered w-full text-base" required readOnly={editing} maxLength={200} pattern="[a-z0-9]+(-[a-z0-9]+)*"
              aria-describedby={editing ? 'slug-policy' : undefined} value={fields.slug} onChange={e => change({ slug: e.target.value })} />
            {editing && <p id="slug-policy" className="text-sm">This address stays the same when you change the title.</p>}</div>
          <div><label htmlFor="guide-description" className="label">Description</label>
            <input id="guide-description" className="input input-bordered w-full text-base" required maxLength={2000} value={fields.description} onChange={e => change({ description: e.target.value })} /></div>
          <div><label htmlFor="guide-tags" className="label">Tags (use commas between tags)</label>
            <input id="guide-tags" className="input input-bordered w-full text-base" value={tagsText} onChange={e => { lastEditedAt.current = Date.now(); setTagsText(e.target.value); setError(''); }} /></div>
          <label className="label cursor-pointer justify-start gap-3 min-h-11"><input type="checkbox" className="checkbox" checked={fields.featured} onChange={e => change({ featured: e.target.checked })} /><span>Featured Guide</span></label>
          <div><label htmlFor="guide-content" className="label">Content (Markdown)</label>
            <textarea id="guide-content" className="textarea textarea-bordered w-full font-mono text-base" rows={15} required maxLength={1000000} value={fields.content} onChange={e => change({ content: e.target.value })} /></div>
          <div className="theme-actions flex flex-wrap gap-3">
            <button type="button" className="btn min-h-11" disabled={previewing} onClick={showPreview}>{previewing ? 'Preparing preview…' : 'Preview'}</button>
            <button type="submit" className="btn btn-primary min-h-11">{loading && !deleting ? 'Saving…' : editing ? 'Save Changes' : 'Publish Guide'}</button>
            <button type="button" className="btn min-h-11" disabled={!dirty} onClick={discard}>Discard changes</button>
            {editing && <button type="button" className="btn btn-outline btn-error min-h-11" data-delete-guide onClick={remove}>{deleting ? 'Deleting…' : 'Delete guide'}</button>}
          </div>
        </fieldset>
      </form>
      {preview !== null && <section role="region" aria-label="Guide preview" className="mt-6"><h2 className="text-xl font-bold">Preview</h2><div className="prose-guide" dangerouslySetInnerHTML={{ __html: preview }} /></section>}
      <button type="button" className="btn min-h-11 mt-5" onClick={() => {
        if (window.confirm('Clear all guide drafts from this browser and discard current unsaved changes?')) { clearStored(true); reset(); }
      }}>Clear browser drafts</button>
      {dirty && <p role="status" className="text-sm mt-3">Unsaved changes. {storageError ? 'Cannot save a draft in this browser.' : 'Draft saved automatically in this browser.'}</p>}
    </div>
  );
}
