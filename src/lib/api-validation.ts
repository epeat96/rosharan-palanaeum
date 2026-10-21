/** Pure shared request schemas: no database, session or report-service imports. */
export class ValidationError extends Error {
  readonly status = 400;
  constructor(field: string, expectation: string) {
    super(`Invalid ${field}: ${expectation}.`);
    this.name = 'ValidationError';
  }
}
export const SMALL_MUTATION_MAX_BYTES = 16_384;
// PayoutPanel sends up to 1000 full draft rows (report contract), including
// redundant 200-UTF-16-unit names. JSON escapes can take 6 bytes per unit
// (UTF-8 BMP takes at most 3); reserve 256 bytes per row for keys, safe IDs,
// amounts, finite shares and flags, plus 2048 for the 200-unit report name
// and envelope. Keep this payout-only bound separate from small mutations.
export const PAYOUT_MUTATION_MAX_BYTES = 1000 * (200 * 6 + 256) + 2048;
export const GUIDE_WRITE_MAX_BYTES = 1_100_000;
export const REPORT_REQUEST_MAX_BYTES = 2_097_152;
export const MAX_RANGE_SECONDS = 31 * 86400;

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ValidationError('body', 'expected a JSON object');
  return value as Record<string, unknown>;
}
export function positiveId(value: unknown, field = 'id'): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) throw new ValidationError(field, 'expected a positive safe integer');
  return value;
}
function text(value: unknown, field: string, max: number, multiline = false): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max
    || (multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(value)) {
    throw new ValidationError(field, `expected nonempty text of at most ${max} characters`);
  }
  return value;
}
export function parsePermissionMutation(value: unknown): { userId: number; can_edit_guides: boolean } {
  const body = record(value);
  const userId = positiveId(body.userId, 'userId');
  if (typeof body.can_edit_guides !== 'boolean') throw new ValidationError('can_edit_guides', 'expected a boolean');
  return { userId, can_edit_guides: body.can_edit_guides };
}
export interface GuideFields {
  slug: string; title: string; description: string; content: string; tags: string[]; featured: boolean;
}
export function parseGuideFields(value: unknown): GuideFields {
  const body = record(value);
  const slug = text(body.slug, 'slug', 200);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || ['new', 'edit', 'preview'].includes(slug)) {
    throw new ValidationError('slug', 'use lowercase letters, numbers and single hyphens; reserved names are unavailable');
  }
  const title = text(body.title, 'title', 300);
  const description = text(body.description, 'description', 2000, true);
  const content = text(body.content, 'content', 1_048_576, true);
  if (new TextEncoder().encode(content).byteLength > 1_048_576) throw new ValidationError('content', 'maximum size is 1 MiB of UTF-8');
  const tags = body.tags === undefined ? [] : body.tags;
  if (!Array.isArray(tags) || tags.length > 30) throw new ValidationError('tags', 'expected at most 30 text tags');
  const parsedTags = tags.map(tag => text(tag, 'tags', 100).trim());
  const featured = body.featured === undefined ? false : body.featured;
  if (typeof featured !== 'boolean') throw new ValidationError('featured', 'expected a boolean');
  return { slug, title, description, content, tags: parsedTags, featured };
}
export function parseTimeRange(value: unknown): { from: number; to: number } {
  const body = record(value);
  const from = positiveId(body.from, 'from');
  const to = positiveId(body.to, 'to');
  if (to <= from || to - from > MAX_RANGE_SECONDS) throw new ValidationError('range', 'expected from < to and at most 31 days');
  return { from, to };
}
export function parseReportName(value: unknown): string {
  const name = text(value, 'name', 200).trim();
  if (/[\\/]/.test(name) || name === '.' || name === '..') throw new ValidationError('name', 'path separators and relative paths are unavailable');
  return name;
}
export type WarResult = 'unknown' | 'victory' | 'defeat';
export function parseWarResult(value: unknown): WarResult {
  if (value !== 'unknown' && value !== 'victory' && value !== 'defeat') throw new ValidationError('warResult', 'expected unknown, victory or defeat');
  return value;
}
