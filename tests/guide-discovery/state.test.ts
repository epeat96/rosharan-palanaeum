import assert from 'node:assert/strict';
import test from 'node:test';
import { discoverGuides, guideDiscoveryUrl, parseGuideDiscoveryState, GUIDE_PAGE_SIZE } from '../../src/lib/guide-discovery-state';

const guide = (slug: string, overrides = {}) => ({ slug, title: slug, description: 'Archive entry', content: 'Shared family knowledge', pubDate: 100, featured: false, tags: ['combat'], author: 'Scholar', ...overrides });
const state = (query = '') => parseGuideDiscoveryState(new URLSearchParams(query));

test('normalizes and bounds untrusted query parameters without accepting invalid sorts/pages', () => {
  const parsed = state(`q=${'a'.repeat(250)}&tag=${'b'.repeat(100)}&sort=__proto__&page=-3`);
  assert.equal(parsed.query.length, 200);
  assert.equal(parsed.tag, 'b'.repeat(100));
  assert.equal(parsed.sort, 'featured');
  assert.equal(parsed.page, 1);
  assert.equal(state('q=++wind+++runner++&page=2.5').query, 'wind runner');
  assert.equal(state('page=999999999999999999999').page, 1);
  assert.equal(state('page=2junk').page, 1);
  assert.equal(state('q=one+two+three+four+five+six+seven+eight+nine').query, 'one two three four five six seven eight');
});

test('searches title, description and content case-insensitively with all literal terms', () => {
  const entries = [guide('title', { title: 'WIND tactics' }), guide('description', { description: 'Wind training' }), guide('content', { content: 'Wind **runner** tactics [.*]' }), guide('other')];
  assert.equal(discoverGuides(entries, state('q=wind')).total, 3);
  assert.deepEqual(discoverGuides(entries, state('q=wind+runner')).items.map(g => g.slug), ['content']);
  assert.deepEqual(discoverGuides(entries, state('q=%5B.*%5D')).items.map(g => g.slug), ['content']);
  assert.equal(discoverGuides(entries, state('q=missing')).total, 0);
});

test('combines exact tag filtering with query and retains shared family guides', () => {
  const entries = [guide('one', { tags: ['war', 'family'] }), guide('two', { tags: ['warfare'] }), guide('three', { tags: null })];
  assert.deepEqual(discoverGuides(entries, state('q=family&tag=war')).items.map(g => g.slug), ['one']);
  assert.equal(discoverGuides(entries, state('tag=unknown')).total, 0);
  assert.deepEqual(discoverGuides(entries, state()).tags, ['family', 'war', 'warfare']);
});

test('featured default keeps every guide once and sorts featured by date', () => {
  const entries = [guide('new', { pubDate: 300 }), guide('featured-old', { featured: true }), guide('featured-new', { featured: true, pubDate: 200 })];
  assert.deepEqual(discoverGuides(entries, state()).items.map(g => g.slug), ['featured-new', 'featured-old', 'new']);
  assert.deepEqual(entries.map(g => g.slug), ['new', 'featured-old', 'featured-new']);
});

test('supports explicit newest, oldest and title order with deterministic ties', () => {
  const entries = [guide('z', { title: 'Alpha', pubDate: 200 }), guide('b', { title: 'Beta', pubDate: 100 }), guide('a', { title: 'Alpha', pubDate: 200 })];
  assert.deepEqual(discoverGuides(entries, state('sort=newest')).items.map(g => g.slug), ['a', 'z', 'b']);
  assert.deepEqual(discoverGuides(entries, state('sort=oldest')).items.map(g => g.slug), ['b', 'a', 'z']);
  assert.deepEqual(discoverGuides(entries, state('sort=title')).items.map(g => g.slug), ['a', 'z', 'b']);
});

test('paginates, clamps stale pages after filtering, and distinguishes empty and no matches', () => {
  const entries = Array.from({ length: GUIDE_PAGE_SIZE + 2 }, (_, i) => guide(`guide-${String(i).padStart(2, '0')}`));
  const first = discoverGuides(entries, state());
  assert.equal(first.items.length, GUIDE_PAGE_SIZE);
  assert.equal(first.pageCount, 2);
  assert.equal(discoverGuides(entries, state('page=999')).page, 2);
  assert.equal(discoverGuides(entries, state('page=2')).items.length, 2);
  const noResults = discoverGuides(entries, state('q=missing&page=2'));
  assert.equal(noResults.page, 1);
  assert.equal(noResults.librarySize, entries.length);
  assert.equal(noResults.total, 0);
  assert.equal(discoverGuides([], state()).librarySize, 0);
});

test('URLs preserve discovery state, safely encode values, and respect base paths', () => {
  const selection = state('q=wind+%26+runner&tag=war%2Ffamily&sort=title&page=2');
  const url = guideDiscoveryUrl('/archive/', selection, 3);
  const parsed = new URL(url, 'https://example.test');
  assert.equal(parsed.pathname, '/archive/');
  assert.equal(parsed.searchParams.get('q'), 'wind & runner');
  assert.equal(parsed.searchParams.get('tag'), 'war/family');
  assert.equal(parsed.searchParams.get('sort'), 'title');
  assert.equal(parsed.searchParams.get('page'), '3');
  assert.equal(guideDiscoveryUrl('/', state()), '/');
  assert.equal(guideDiscoveryUrl('/archive', state()), '/archive/');
});

// These regressions catch truncation/trim aliasing and hidden legacy metadata.
test('oversized filters never alias a supported prefix or silently become all tags', () => {
  const prefix = 'x'.repeat(80);
  const entries = [guide('boundary', { tags: [prefix] }), guide('legacy', { tags: [prefix + 'different'] })];
  for (const tag of [prefix + 'different', 'x'.repeat(81)]) {
    const selection = parseGuideDiscoveryState(new URLSearchParams({ tag }));
    assert.equal(selection.tag, tag);
    assert.equal(discoverGuides(entries, selection).total, 0);
    assert.equal(new URL(guideDiscoveryUrl('/', selection), 'https://example.test').searchParams.get('tag'), tag);
  }
  assert.deepEqual(discoverGuides(entries, state(`tag=${prefix}`)).items.map(g => g.slug), ['boundary']);
});

test('tag boundaries and whitespace identities survive matching, metadata and URL round trips', () => {
  const tags = ['x'.repeat(79), 'x'.repeat(80), 'x'.repeat(81), 'war', ' war ', ' ', ''];
  const entries = tags.map((tag, i) => guide(`tag-${i}`, { tags: [tag] }));
  assert.deepEqual(new Set(discoverGuides(entries, state()).tags), new Set(tags));
  for (const [tag, expected] of [[tags[0], 'tag-0'], [tags[1], 'tag-1'], ['war', 'tag-3'], [' war ', 'tag-4'], [' ', 'tag-5']]) {
    const selection = parseGuideDiscoveryState(new URLSearchParams({ tag }));
    assert.deepEqual(discoverGuides(entries, selection).items.map(g => g.slug), [expected]);
    const roundTrip = new URL(guideDiscoveryUrl('/archive/', selection), 'https://example.test');
    assert.equal(roundTrip.searchParams.get('tag'), tag);
  }
  assert.equal(discoverGuides([guide('plain', { tags: ['war'] })], state('tag=+war+')).total, 0);
});

// A locale-only slug tie preserves database input order and shifts page boundaries.
test('collation-equivalent slugs have exact deterministic ties across input permutations and pages', () => {
  const entries = [guide('é', { title: 'Same' }), guide('e\u0301', { title: 'Same' })];
  for (const sort of ['featured', 'newest', 'oldest', 'title']) {
    for (const input of [entries, [...entries].reverse()]) {
      assert.deepEqual(discoverGuides(input, state(`sort=${sort}`)).items.map(g => g.slug), ['e\u0301', 'é']);
    }
    const pageEntries = [...Array.from({ length: 11 }, (_, i) => guide(`a${i}`, { title: 'Same' })), ...entries];
    for (const input of [pageEntries, [...pageEntries].reverse()]) {
      assert.equal(discoverGuides(input, state(`sort=${sort}&page=2`)).items[0].slug, 'é');
    }
  }
});

// Epoch fallback and finite out-of-Date-range numbers must not dominate date sorts.
test('invalid Date values sort last in both directions and within featured groups', () => {
  const entries = [guide('range', { pubDate: 1e100 }), guide('nan', { pubDate: NaN }), guide('infinity', { pubDate: Infinity }), guide('old', { pubDate: -100 }), guide('new', { pubDate: 100 })];
  assert.deepEqual(discoverGuides(entries, state('sort=newest')).items.map(g => g.slug), ['new', 'old', 'infinity', 'nan', 'range']);
  assert.deepEqual(discoverGuides(entries, state('sort=oldest')).items.map(g => g.slug), ['old', 'new', 'infinity', 'nan', 'range']);
  const featured = entries.map(g => ({ ...g, featured: true }));
  assert.deepEqual(discoverGuides([...featured, guide('ordinary', { pubDate: 200 })], state()).items.map(g => g.slug), ['new', 'old', 'infinity', 'nan', 'range', 'ordinary']);
});
