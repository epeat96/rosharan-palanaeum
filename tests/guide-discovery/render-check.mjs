import assert from 'node:assert/strict';
const origin = process.env.GUIDE_FIXTURE_ORIGIN || 'http://localhost:4513';
const base = (process.env.BASE_PATH || '/').replace(/\/+$/, '') + '/';
const render = async (query = '') => {
  const response = await fetch(`${origin}${base}${query}`);
  assert.equal(response.status, 200);
  return response.text();
};
const cards = html => [...html.matchAll(/aria-label="Read ([^"]*)"/g)].map(match => match[1]);
const first = await render();
assert.equal(cards(first).length, 12);
assert.match(first, /Featured guides/);
assert.match(first, /Showing 1–12 of 27 guides/);
assert.ok(first.indexOf('Read Archive guide 1') < first.indexOf('Read Archive guide 26'));
assert.doesNotMatch(first, /<script>alert\("title"\)<\/script>/);
assert.doesNotMatch(first, />\s*<img src=x onerror=alert\(1\)>/);
assert.match(first, /&lt;script&gt;/);
assert.doesNotMatch(first, /secret-content-only/);
assert.ok(first.includes(`href="${base}guides/guide-0/edit"`));
const content = await render('?q=secret-content-only');
assert.equal(cards(content).length, 1);
assert.match(content, /Showing 1–1 of 1 guide/);
assert.doesNotMatch(content, /Training and supplies/);
const tagged = await render('?tag=war&sort=oldest');
assert.equal(cards(tagged).length, 12);
assert.match(tagged, /Showing 1–12 of 13 guides/);
assert.match(tagged, /name="tag"[^]*value="war" selected/);
assert.ok(tagged.includes(`href="${base}?tag=war&amp;sort=oldest&amp;page=2"`));
const last = await render('?tag=war&sort=oldest&page=2');
assert.equal(cards(last).length, 1);
assert.match(last, /Showing 13–13 of 13 guides/);
const none = await render('?q=does-not-exist&tag=family&page=99');
assert.equal(cards(none).length, 0);
assert.match(none, /No guides match these filters/);
assert.match(none, /Search “does-not-exist”/);
assert.match(none, /Tag “family”/);
assert.match(none, /Reset library/);
const empty = await render('?fixture-empty');
assert.match(empty, /The Archives Await Your Wisdom/);
assert.equal(cards(empty).length, 0);
console.log('Rendered fixture: 6 scenarios passed (paging, ordering, content search, tag selection, no-results, empty state, escaping/edit links).');

const boundary = await render('?fixture-boundary');
assert.equal(cards(boundary).length, 3);
assert.ok(boundary.includes('x'.repeat(81)), 'long stored tag stays visible');
assert.match(boundary, /filter unavailable/i);
assert.match(boundary, /value=" war "/);
assert.match(boundary, /value=" "[^>]*>Whitespace tag/);
assert.match(boundary, /&lt;img src=x onerror=alert\(1\)&gt;/);
assert.doesNotMatch(boundary, />\s*<img src=x/);
assert.ok(boundary.includes('tag=+war+'), 'card URL retains whitespace');
for (const tag of ['x'.repeat(80) + 'different', 'x'.repeat(81)]) {
  const unavailable = await render('?' + new URLSearchParams({ 'fixture-boundary': '', tag }));
  assert.equal(cards(unavailable).length, 0);
  assert.ok(unavailable.includes(`value="${tag}" selected`));
  assert.match(unavailable, /filter unavailable/i);
  assert.match(unavailable, /Reset library/);
}
const spaced = await render('?fixture-boundary&tag=+war+');
assert.deepEqual(cards(spaced), ['Legacy metadata']);
assert.match(spaced, /value=" war " selected/);
const supported = await render('?fixture-boundary&tag=' + 'x'.repeat(80));
assert.deepEqual(cards(supported), ['Boundary tag']);
console.log('Rendered tag boundary/legacy scenarios passed at ' + base);

for (const sort of ['newest', 'oldest']) {
  const dates = await render(`?fixture-dates&sort=${sort}`);
  assert.deepEqual(cards(dates), ['Historical date', 'Invalid date', 'NaN date']);
  assert.equal([...dates.matchAll(/Date unavailable/g)].length, 2);
  assert.match(dates, /datetime="1969-12-31T23:59:59.900Z"/);
}
console.log('Rendered invalid-date sorting/display scenarios passed.');
