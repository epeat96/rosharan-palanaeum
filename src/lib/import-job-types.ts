export type ImportStage = 'attacks' | 'revives';
export type ImportStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export interface ImportOwner { sessionId: string; userId: number; factionId: number }
export interface ImportStageProgress {
  status: ImportStatus | 'pending'; pages: number; rows: number; inserted: number; duplicates: number;
  checkpoint: number | null; updatedAt: number; error: string | null;
}
export interface ImportJob {
  id: string; status: ImportStatus; from: number; to: number; factionId: number;
  createdAt: number; updatedAt: number; cancelRequested: boolean; partial: boolean;
  stages: Record<ImportStage, ImportStageProgress>;
}
export interface ClaimedImportJob extends ImportJob, ImportOwner { leaseToken: string }
export class ImportJobError extends Error {
  constructor(message: string, public readonly status = 409) { super(message); }
}
export function importRange(value: unknown): { from: number; to: number } {
  const body = value as Record<string, unknown> | null;
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      !Number.isSafeInteger(body.from) || !Number.isSafeInteger(body.to) ||
      Number(body.from) <= 0 || Number(body.to) <= Number(body.from) || Number(body.to) - Number(body.from) > 31 * 86400) {
    throw new ImportJobError('Expected positive integer from < to and a range of at most 31 days', 400);
  }
  return { from: Number(body.from), to: Number(body.to) };
}
export function initialStages(from: number, now: number): ImportJob['stages'] {
  const stage = (): ImportStageProgress => ({ status: 'pending', pages: 0, rows: 0, inserted: 0, duplicates: 0, checkpoint: from, updatedAt: now, error: null });
  return { attacks: stage(), revives: stage() };
}
