import { fetchTornApi } from './torn-api';
import { RequestLimitError } from './request-limits';
import { UpstreamError } from './upstream-fetch';
import { canManageReports } from './permissions';
import { isFactionName } from './report-faction';

export interface ImportAuth { id: number; factionId: number }
export type ImportFetcher = (url: string, apiKey?: string) => Promise<Response>;

export class ImportError extends Error {
  constructor(message: string, public readonly status = 502) { super(message); }
}

/** Always resolve the supplied key afresh: no cached association survives replacement or revocation. */
export async function verifyImportCredential(
  apiKey: string,
  auth: ImportAuth,
  fetchApi: ImportFetcher = fetchTornApi,
  readJson: (response: Response) => Promise<any> = response => response.json(),
): Promise<{ userId: number; factionId: number; factionName?: string }> {
  const url = new URL('https://api.torn.com/v2/user');
  url.searchParams.set('selections', 'basic,faction');
  url.searchParams.set('key', apiKey);
  let response: Response;
  try { response = await fetchApi(url.toString(), apiKey); }
  catch (error) {
    if (error instanceof ImportError || error instanceof RequestLimitError || error instanceof UpstreamError) throw error;
    throw new ImportError('Could not verify Torn credential');
  }
  if (response.status === 429) throw new RequestLimitError(retryAfterSeconds(response));
  if (!response.ok) throw new ImportError('Could not verify Torn credential');
  let data: any;
  try { data = await readJson(response); }
  catch (error) {
    if (error instanceof ImportError || error instanceof RequestLimitError || error instanceof UpstreamError) throw error;
    throw new ImportError('Invalid Torn credential identity response');
  }
  if (data?.error?.code === 5) throw new RequestLimitError(retryAfterSeconds(response));
  if (data?.error) throw new ImportError('Invalid Torn credential', 401);
  const userId = data?.profile?.id;
  const factionId = data?.faction?.id;
  if (!Number.isSafeInteger(userId) || userId <= 0 || !Number.isSafeInteger(factionId) || factionId <= 0) {
    throw new ImportError('Invalid Torn credential identity response');
  }
  if (userId !== auth.id || factionId !== auth.factionId) {
    throw new ImportError('Torn credential owner or faction does not match the authenticated session', 403);
  }
  return { userId, factionId, ...(isFactionName(data.faction.name) ? { factionName: data.faction.name } : {}) };
}

/** Torn retry values are seconds; invalid/missing values use its one-minute window. */
export function retryAfterSeconds(response: Response): number {
  const value = response.headers.get('Retry-After');
  return value && /^\d+$/.test(value) ? Math.min(3600, Math.max(1, Number(value))) : 60;
}

/** The durable worker proves command rank with each existing upstream identity
 * proof, including immediately before commit; cached session labels cannot grant it. */
export async function verifyWarImportCredential(apiKey: string, auth: ImportAuth, fetchApi: ImportFetcher = fetchTornApi) {
  let position: unknown;
  const source = await verifyImportCredential(apiKey, auth, fetchApi, async response => {
    const data = await response.json();
    position = data?.faction?.position;
    return data;
  });
  if (!canManageReports({ ...auth, name: 'Import actor', position: typeof position === 'string' ? position : '' }))
    throw new ImportError('Commander rank or above required to import war data', 403);
  return source;
}
