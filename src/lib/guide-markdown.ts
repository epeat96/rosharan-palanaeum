import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

// Server-only: preview and publication use this exact policy.
export function renderGuideMarkdown(markdown: string): string {
  const rawHtml = marked.parse(markdown, { async: false });
  return sanitizeHtml(rawHtml, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img', 'del', 's']),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      'a': ['href', 'name', 'target', 'rel'],
      'img': ['src', 'alt', 'title', 'width', 'height'],
      'code': ['class'],     // for syntax highlighting classes
      'pre': ['class'],
    },
    // Force external links to be safe.
    // A URL is internal only if it starts with a single '/' (not '//') or '#'.
    // Protocol-relative URLs like '//evil.example' must be treated as external.
    transformTags: {
      'a': (tagName: string, attribs: Record<string, string>) => {
        const href = attribs.href ?? '';
        const isInternal = /^\/(?![\/\\])/.test(href) || href.startsWith('#');
        return {
          tagName,
          attribs: {
            ...attribs,
            ...(!isInternal && href ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
          },
        };
      },
    },
  });
}
