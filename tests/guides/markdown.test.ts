import test from 'node:test';
import assert from 'node:assert/strict';
import { renderGuideMarkdown } from '../../src/lib/guide-markdown';

test('guide renderer removes executable markup and retains useful Markdown structure', () => {
  const html = renderGuideMarkdown('## Heading\n\n**Bold** and ~~old~~\n\n<script>window.pwned=1</script><iframe src="https://evil.test"></iframe>\n\n<img src="x" onerror="window.pwned=1"><a href="javascript:alert(1)" onclick="alert(1)">bad</a>\n\n[external](https://example.test) [internal](/guides/a) [protocol](//example.test)');
  assert.match(html, /<h2>Heading<\/h2>/);
  assert.match(html, /<strong>Bold<\/strong>/);
  assert.match(html, /<del>old<\/del>/);
  assert.doesNotMatch(html, /script|iframe|onerror|onclick|javascript:|window.pwned/);
  assert.match(html, /href="https:\/\/example.test" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /href="\/guides\/a"/);
  assert.match(html, /href="\/\/example.test" target="_blank" rel="noopener noreferrer"/);
});

test('browser-normalized backslash URLs receive external-link protections', () => {
  const html = renderGuideMarkdown('<a href="/\\evil.test/path">outside</a>');
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
});
