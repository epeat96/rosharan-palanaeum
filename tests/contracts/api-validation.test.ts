import assert from 'node:assert/strict';
import { test } from 'node:test';
async function contract() {
  const module = await import('../../src/lib/api-validation').catch(() => null);
  assert.ok(module, 'reusable API schemas must exist');
  return module;
}
const guide = { slug: 'battle-guide', title: 'Battle guide', description: 'A useful guide', content: '# Example' };

test('guide fields default optional metadata and discard untrusted server fields', async () => {
  const { parseGuideFields } = await contract();
  assert.deepEqual(parseGuideFields({ ...guide, author: 'forged', pubDate: -1 }), { ...guide, tags: [], featured: false });
});

test('guides reject malformed types, reserved/unsafe slugs, text and tags', async () => {
  const { parseGuideFields, ValidationError } = await contract();
  for (const patch of [
    { slug: 'new' }, { slug: '../escape' }, { slug: 'UPPER' }, { slug: 'a'.repeat(201) },
    { title: '' }, { title: ' ' }, { title: 123 }, { title: 'a'.repeat(301) },
    { description: null }, { description: 'a'.repeat(2001) },
    { tags: {} }, { tags: ['okay', 7] }, { tags: [''] }, { tags: ['a'.repeat(101)] },
    { tags: Array(31).fill('tag') }, { featured: 'true' }, { content: false }, { content: ' ' },
    { content: 'é'.repeat(524289) }, { title: 'bad\u0000title' },
  ]) {
    assert.throws(() => parseGuideFields({ ...guide, ...patch }), (error: unknown) => {
      assert.ok(error instanceof ValidationError);
      assert.equal(error.status, 400);
      assert.match(error.message, /slug|title|description|tags|featured|content/);
      return true;
    });
  }
  for (const bad of [null, [], true, 'guide']) assert.throws(() => parseGuideFields(bad), ValidationError);
});

test('permission writes require positive safe numeric ID and a real boolean', async () => {
  const { parsePermissionMutation, ValidationError } = await contract();
  assert.deepEqual(parsePermissionMutation({ userId: 22, can_edit_guides: false, name: 'forged' }), { userId: 22, can_edit_guides: false });
  for (const userId of [0, -1, 1.1, '22', null, Number.MAX_SAFE_INTEGER + 1, Infinity]) {
    assert.throws(() => parsePermissionMutation({ userId, can_edit_guides: true }), ValidationError);
  }
  for (const value of ['false', 0, null]) assert.throws(() => parsePermissionMutation({ userId: 22, can_edit_guides: value }), ValidationError);
});

test('ranges reject coercions, reversed/excessive and non-finite timestamps', async () => {
  const { parseTimeRange, ValidationError } = await contract();
  assert.deepEqual(parseTimeRange({ from: 1, to: 2678401 }), { from: 1, to: 2678401 });
  for (const pair of [[1, 2678402], [2, 1], [1, 1], [0, 2], [1.1, 2], ['1', 2], [1, Infinity], [1, Number.MAX_SAFE_INTEGER + 1]]) {
    assert.throws(() => parseTimeRange({ from: pair[0], to: pair[1] }), ValidationError);
  }
});

test('report identifiers and outcomes reject invalid persisted inputs', async () => {
  const { parseReportName, parseWarResult, ValidationError } = await contract();
  assert.equal(parseReportName('  October battle  '), 'October battle');
  for (const name of ['', ' ', '../escape', 'a/b', 'bad\u0000name', 'a'.repeat(201), {}, 5]) assert.throws(() => parseReportName(name), ValidationError);
  for (const value of ['unknown', 'victory', 'defeat']) assert.equal(parseWarResult(value), value);
  for (const value of ['Victory', true, null, {}]) assert.throws(() => parseWarResult(value), ValidationError);
});
