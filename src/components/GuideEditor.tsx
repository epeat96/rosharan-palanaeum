import { useState } from 'react';
import { warControlsUrl } from '../lib/war-controls-state';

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

      const res = await fetch(warControlsUrl(import.meta.env.BASE_URL, '/api/guides'), {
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
        window.location.href = warControlsUrl(import.meta.env.BASE_URL, `/guides/${slug || generateSlug(title)}`);
      }, 1500);

    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card bg-base-100 border border-base-content/10 shadow-xl p-4 sm:p-6 max-w-4xl mx-auto">
      <h3 className="text-xl sm:text-2xl font-bold mb-6 text-center font-['Cinzel',serif] text-primary tracking-wider uppercase">
        Write New Guide
      </h3>
      
      {error && (
        <div className="alert alert-error mb-4">
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="alert alert-success mb-4">
          <span>{success}</span>
        </div>
      )}
      
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div>
          <label htmlFor="guide-title" className="label text-xs font-['Cinzel',serif] uppercase tracking-wider text-base-content/70 py-1">Title</label>
          <input 
            id="guide-title"
            type="text" 
            className="input input-bordered w-full text-base sm:text-sm" 
            value={title}
            onChange={handleTitleChange}
            required
          />
        </div>

        <div>
          <label htmlFor="guide-slug" className="label text-xs font-['Cinzel',serif] uppercase tracking-wider text-base-content/70 py-1">URL Slug</label>
          <input 
            id="guide-slug"
            type="text" 
            className="input input-bordered w-full text-base sm:text-sm" 
            value={slug}
            onChange={e => setSlug(e.target.value)}
            required
            pattern="[a-z0-9-]+"
            title="Only lowercase letters, numbers, and hyphens"
          />
        </div>

        <div>
          <label htmlFor="guide-description" className="label text-xs font-['Cinzel',serif] uppercase tracking-wider text-base-content/70 py-1">Description</label>
          <input 
            id="guide-description"
            type="text" 
            className="input input-bordered w-full text-base sm:text-sm" 
            value={description}
            onChange={e => setDescription(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="guide-tags" className="label text-xs font-['Cinzel',serif] uppercase tracking-wider text-base-content/70 py-1">Tags (comma separated)</label>
          <input 
            id="guide-tags"
            type="text" 
            className="input input-bordered w-full text-base sm:text-sm" 
            value={tags}
            onChange={e => setTags(e.target.value)}
            placeholder="e.g. OC, beginner, war"
          />
        </div>

        <div>
          <label className="label cursor-pointer justify-start gap-3 py-2">
            <input 
              type="checkbox" 
              checked={featured}
              onChange={e => setFeatured(e.target.checked)}
              className="checkbox checkbox-primary checkbox-sm"
            />
            <span className="label-text font-['Cinzel',serif] text-sm">Featured Guide</span>
          </label>
        </div>

        <div>
          <label htmlFor="guide-content" className="label text-xs font-['Cinzel',serif] uppercase tracking-wider text-base-content/70 py-1">Content (Markdown)</label>
          <textarea 
            id="guide-content"
            className="textarea textarea-bordered w-full font-mono text-base sm:text-sm leading-relaxed" 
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
          className="btn btn-primary w-full sm:w-auto self-center font-['Cinzel',serif] uppercase tracking-widest px-8 mt-4 flex items-center gap-2"
        >
          {loading && <span className="loading loading-spinner loading-xs" />}
          {loading ? 'Saving...' : 'Publish Guide'}
        </button>
      </form>
    </div>
  );
}
