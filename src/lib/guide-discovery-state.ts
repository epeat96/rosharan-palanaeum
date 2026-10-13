/** Discovery stays server-side: no guide body or search index is sent to the client. */
export const GUIDE_PAGE_SIZE = 12;
export const GUIDE_QUERY_LIMIT = 200;
export const GUIDE_TAG_LIMIT = 80;
const QUERY_TERM_LIMIT = 8;
export const GUIDE_SORTS = ['featured', 'newest', 'oldest', 'title'] as const;
export type GuideSort = typeof GUIDE_SORTS[number];

export interface GuideDiscoveryState {
  query: string;
  tag: string;
  sort: GuideSort;
  page: number;
}

export interface DiscoverableGuide {
  slug: string;
  title: string;
  description: string;
  content: string;
  pubDate: number;
  featured: boolean | null;
  tags: string[] | null;
}

export function parseGuideDiscoveryState(params: URLSearchParams): GuideDiscoveryState {
  const query = (params.get('q') ?? '').slice(0, GUIDE_QUERY_LIMIT).trim().split(/\s+/u).slice(0, QUERY_TERM_LIMIT).join(' ');
  const tag = (params.get('tag') ?? '').slice(0, GUIDE_TAG_LIMIT).trim();
  const rawSort = params.get('sort');
  const sort: GuideSort = GUIDE_SORTS.find(value => value === rawSort) ?? 'featured';
  const rawPage = params.get('page') ?? '1';
  const page = /^\d{1,9}$/.test(rawPage) && Number(rawPage) > 0 ? Number(rawPage) : 1;
  return { query, tag, sort, page };
}

/** At most eight literal substring checks; user input is never compiled as a regex. */
export function discoverGuides<T extends DiscoverableGuide>(guides: readonly T[], state: GuideDiscoveryState) {
  const terms = state.query.toLocaleLowerCase('en-US').split(' ').filter(Boolean);
  const tags = [...new Set(guides.flatMap(guide => guide.tags ?? []).filter(tag => typeof tag === 'string' && tag.trim() === tag && tag.length > 0 && tag.length <= GUIDE_TAG_LIMIT))].sort((a, b) => a.localeCompare(b, 'en'));
  const filtered = guides.filter(guide => {
    if (state.tag && !guide.tags?.includes(state.tag)) return false;
    if (!terms.length) return true;
    const fields = [guide.title, guide.description, guide.content].map(field => field.toLocaleLowerCase('en-US'));
    return terms.every(term => fields.some(field => field.includes(term)));
  });
  const date = (guide: T) => Number.isFinite(Number(guide.pubDate)) ? Number(guide.pubDate) : 0;
  filtered.sort((a, b) => {
    const tie = a.slug.localeCompare(b.slug, 'en');
    if (state.sort === 'title') return a.title.localeCompare(b.title, 'en') || tie;
    if (state.sort === 'oldest') return date(a) - date(b) || tie;
    if (state.sort === 'featured') {
      const featured = Number(Boolean(b.featured)) - Number(Boolean(a.featured));
      if (featured) return featured;
    }
    return date(b) - date(a) || tie;
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / GUIDE_PAGE_SIZE));
  const page = Math.min(state.page, pageCount);
  return {
    items: filtered.slice((page - 1) * GUIDE_PAGE_SIZE, page * GUIDE_PAGE_SIZE),
    total: filtered.length,
    librarySize: guides.length,
    tags,
    page,
    pageCount,
  };
}

export function guideDiscoveryUrl(base: string, state: GuideDiscoveryState, page = state.page): string {
  const path = `${base.replace(/\/+$/, '')}/`;
  const params = new URLSearchParams();
  if (state.query) params.set('q', state.query);
  if (state.tag) params.set('tag', state.tag);
  if (state.sort !== 'featured') params.set('sort', state.sort);
  if (page > 1) params.set('page', String(page));
  return `${path}${params.size ? `?${params}` : ''}`;
}
