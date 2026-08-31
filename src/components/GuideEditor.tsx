import { useState } from 'react';

export interface GuideData {
  title?: string;
  slug?: string;
  description?: string;
  tags?: string[];
  featured?: boolean;
  content?: string;
}

export default function GuideEditor({ initialData }: { initialData?: GuideData }) {
  const [title, setTitle] = useState(initialData?.title || '');
  const [slug, setSlug] = useState(initialData?.slug || '');
  const [description, setDescription] = useState(initialData?.description || '');
  const [tags, setTags] = useState(initialData?.tags ? initialData.tags.join(', ') : '');
  const [featured, setFeatured] = useState(initialData?.featured || false);
  const [content, setContent] = useState(initialData?.content || '');
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const generateSlug = (text: string) => {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
  };

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setTitle(e.target.value);
    if (!initialData?.slug && (!slug || slug === generateSlug(title))) {
      setSlug(generateSlug(e.target.value));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const apiKey = localStorage.getItem('rosharan_torn_api_key');
      if (!apiKey) throw new Error('Not authenticated');

      const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
      const res = await fetch(`${base}/api/guides`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Torn-ApiKey': apiKey
        },
        body: JSON.stringify({
          slug: slug || generateSlug(title),
          title,
          description,
          tags: tags.split(',').map(t => t.trim()).filter(t => t),
          featured,
          content
        })
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to save guide');
      }

      setSuccess('Guide saved successfully!');
      setTimeout(() => {
        window.location.href = `${base}/guides/${slug || generateSlug(title)}`;
      }, 1500);

    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="parchment-panel rounded-lg p-6 max-w-4xl mx-auto">
      <h3 className="text-2xl font-bold mb-6 text-center" style={{ fontFamily: "'Cinzel', serif", color: 'var(--ink-dark)' }}>
        Write New Guide
      </h3>
      
      {error && <div className="mb-4 p-3 rounded bg-red-900/20 border border-red-500 text-red-400 text-sm">{error}</div>}
      {success && <div className="mb-4 p-3 rounded bg-green-900/20 border border-green-500 text-green-400 text-sm">{success}</div>}
      
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div>
          <label className="block text-sm mb-1" style={{ fontFamily: "'Cinzel', serif", color: 'var(--ink-mid)' }}>Title</label>
          <input 
            type="text" 
            className="parchment-input w-full p-2 rounded" 
            value={title}
            onChange={handleTitleChange}
            required
          />
        </div>

        <div>
          <label className="block text-sm mb-1" style={{ fontFamily: "'Cinzel', serif", color: 'var(--ink-mid)' }}>URL Slug</label>
          <input 
            type="text" 
            className="parchment-input w-full p-2 rounded" 
            value={slug}
            onChange={e => setSlug(e.target.value)}
            required
            pattern="[a-z0-9-]+"
            title="Only lowercase letters, numbers, and hyphens"
          />
        </div>

        <div>
          <label className="block text-sm mb-1" style={{ fontFamily: "'Cinzel', serif", color: 'var(--ink-mid)' }}>Description</label>
          <input 
            type="text" 
            className="parchment-input w-full p-2 rounded" 
            value={description}
            onChange={e => setDescription(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="block text-sm mb-1" style={{ fontFamily: "'Cinzel', serif", color: 'var(--ink-mid)' }}>Tags (comma separated)</label>
          <input 
            type="text" 
            className="parchment-input w-full p-2 rounded" 
            value={tags}
            onChange={e => setTags(e.target.value)}
            placeholder="e.g. OC, beginner, war"
          />
        </div>

        <div>
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer" style={{ fontFamily: "'Cinzel', serif", color: 'var(--ink-mid)' }}>
            <input 
              type="checkbox" 
              checked={featured}
              onChange={e => setFeatured(e.target.checked)}
              className="form-checkbox h-4 w-4"
              style={{ color: 'var(--gold-mid)', backgroundColor: 'transparent', borderColor: 'var(--bronze-frame)' }}
            />
            Featured Guide
          </label>
        </div>

        <div>
          <label className="block text-sm mb-1" style={{ fontFamily: "'Cinzel', serif", color: 'var(--ink-mid)' }}>Content (Markdown)</label>
          <textarea 
            className="parchment-input w-full p-3 rounded font-mono text-sm" 
            rows={15}
            value={content}
            onChange={e => setContent(e.target.value)}
            required
            placeholder="## Overview&#10;&#10;Write your guide here..."
          />
        </div>

        <button 
          type="submit" 
          disabled={loading}
          className="btn-gold py-3 px-6 rounded font-bold uppercase tracking-widest mt-4 self-center"
          style={{ fontFamily: "'Cinzel', serif" }}
        >
          {loading ? 'Saving...' : 'Publish Guide'}
        </button>
      </form>
    </div>
  );
}
