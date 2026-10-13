import assert from 'node:assert/strict';
import test from 'node:test';
import { discoverGuides, guideDiscoveryUrl, parseGuideDiscoveryState, GUIDE_PAGE_SIZE } from '../../src/lib/guide-discovery-state';

const guide = (slug: string, overrides = {}) => ({ slug, title: slug, description: 'Archive entry', content: 'Shared family knowledge', pubDate: 100, featured: false, tags: ['combat'], author: 'Scholar', ...overrides });
const state = (query = '') => parseGuideDiscoveryState(new URLSearchParams(query));

test('normalizes and bounds untrusted query parameters without accepting invalid sorts/pages', () => {
  const parsed = state(`q=${'a'.repeat(250)}&tag=${'b'.repeat(100)}&sort=__proto__&page=-3`);
  assert.equal(parsed.query.length, 200);
  assert.equal(parsed.tag.length, 80);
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
